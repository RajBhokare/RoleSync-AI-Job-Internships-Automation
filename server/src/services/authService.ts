import { createClient } from '@supabase/supabase-js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
import type { User } from '../types/domain.js';
import { ensureDefaultQaVaultForUser } from './qaVaultService.js';

export interface JwtPayload {
  sub: string;
  email: string;
  provider: string;
}

export function signAppToken(user: Pick<User, 'id' | 'email' | 'auth_provider'>): string {
  const payload: JwtPayload = {
    sub: user.id,
    email: user.email,
    provider: user.auth_provider,
  };
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAppToken(token: string): JwtPayload {
  return jwt.verify(token, env.JWT_SECRET) as JwtPayload;
}

export async function verifySupabaseOrAppToken(token: string): Promise<User | null> {
  try {
    const payload = verifyAppToken(token);
    const { rows } = await db.query<User>(
      `SELECT id, email, full_name, avatar_url, auth_provider, onboarding_completed, created_at, updated_at
       FROM public.users WHERE id = $1`,
      [payload.sub]
    );
    if (rows[0]) return rows[0];
  } catch {
    // Fall through to optional Supabase token verification
  }

  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY) {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY);
    const { data, error } = await supabase.auth.getUser(token);
    const supaUser = data.user;
    const supaEmail = supaUser?.email;
    if (!error && supaUser && supaEmail) {
      const existing = await db.query<User>(
        `SELECT id, email, full_name, avatar_url, auth_provider, onboarding_completed, created_at, updated_at
         FROM public.users WHERE supabase_uid = $1 OR LOWER(email) = LOWER($2)`,
        [supaUser.id, supaEmail]
      );
      if (existing.rows[0]) return existing.rows[0];

      const fullName =
        (supaUser.user_metadata?.full_name as string) ||
        supaEmail.split('@')[0];
      const created = await createUserWithProfile({
        email: supaEmail,
        fullName,
        authProvider: 'supabase',
        supabaseUid: supaUser.id,
        avatarUrl: (supaUser.user_metadata?.avatar_url as string) || null,
      });
      return created;
    }
  }

  return null;
}

export async function createUserWithProfile(params: {
  email: string;
  password?: string;
  fullName: string;
  authProvider: 'email' | 'google' | 'supabase';
  googleId?: string;
  supabaseUid?: string;
  avatarUrl?: string | null;
  onboardingCompleted?: boolean;
}): Promise<User> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const passwordHash = params.password ? await bcrypt.hash(params.password, 10) : null;

  const { rows } = await db.query<User>(
    `INSERT INTO public.users (
      email, password_hash, full_name, avatar_url, auth_provider, google_id, supabase_uid, onboarding_completed
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING id, email, full_name, avatar_url, auth_provider, onboarding_completed, created_at, updated_at`,
    [
      normalizedEmail,
      passwordHash,
      params.fullName.trim(),
      params.avatarUrl ?? null,
      params.authProvider,
      params.googleId ?? null,
      params.supabaseUid ?? null,
      params.onboardingCompleted ?? false,
    ]
  );

  const user = rows[0];
  if (!user) {
    throw new Error('Failed to create user account record');
  }

  await db.query(
    `INSERT INTO public.user_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
    [user.id]
  );

  await ensureDefaultQaVaultForUser(user.id);

  return user;
}

export async function authenticateWithPassword(
  email: string,
  password: string
): Promise<User | null> {
  const { rows } = await db.query<User & { password_hash: string | null }>(
    `SELECT id, email, password_hash, full_name, avatar_url, auth_provider, onboarding_completed, created_at, updated_at
     FROM public.users WHERE LOWER(email) = LOWER($1)`,
    [email.trim()]
  );

  const user = rows[0];
  if (!user || !user.password_hash) return null;

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) return null;

  const { password_hash: _ignored, ...safeUser } = user;
  return safeUser;
}

export async function upsertGoogleUser(params: {
  email: string;
  fullName: string;
  googleId: string;
  avatarUrl?: string | null;
}): Promise<User> {
  const existing = await db.query<User>(
    `SELECT id, email, full_name, avatar_url, auth_provider, onboarding_completed, created_at, updated_at
     FROM public.users WHERE google_id = $1 OR LOWER(email) = LOWER($2)`,
    [params.googleId, params.email.trim()]
  );

  if (existing.rows[0]) {
    const { rows } = await db.query<User>(
      `UPDATE public.users
       SET google_id = COALESCE(google_id, $1),
           avatar_url = COALESCE($2, avatar_url)
       WHERE id = $3
       RETURNING id, email, full_name, avatar_url, auth_provider, onboarding_completed, created_at, updated_at`,
      [params.googleId, params.avatarUrl ?? null, existing.rows[0].id]
    );
    return rows[0];
  }

  return createUserWithProfile({
    email: params.email,
    fullName: params.fullName,
    authProvider: 'google',
    googleId: params.googleId,
    avatarUrl: params.avatarUrl ?? null,
  });
}

export function buildGoogleSignInUrl(state: string): string | null {
  if (!env.GOOGLE_CLIENT_ID) return null;
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.GOOGLE_AUTH_REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleAuthCode(code: string): Promise<{
  email: string;
  fullName: string;
  googleId: string;
  avatarUrl?: string;
}> {
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: env.GOOGLE_AUTH_REDIRECT_URI,
      grant_type: 'authorization_code',
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`Google token exchange failed (${tokenRes.status})`);
  }
  const tokens = (await tokenRes.json()) as { access_token: string };
  const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  if (!profileRes.ok) {
    throw new Error(`Google userinfo fetch failed (${profileRes.status})`);
  }
  const profile = (await profileRes.json()) as {
    id: string;
    email: string;
    name?: string;
    picture?: string;
  };
  return {
    email: profile.email,
    fullName: profile.name || profile.email.split('@')[0],
    googleId: profile.id,
    avatarUrl: profile.picture,
  };
}
