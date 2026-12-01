import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import {
  authenticateWithPassword,
  buildGoogleSignInUrl,
  createUserWithProfile,
  exchangeGoogleAuthCode,
  signAppToken,
  upsertGoogleUser,
} from '../services/authService.js';
import { DEMO_USER_EMAIL, ensureDemoUserSeeded } from '../db/seed.js';
import type { UserProfile } from '../types/domain.js';

const router = Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  fullName: z.string().min(2, 'Full name is required').max(100),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post('/register', async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
      return;
    }

    const existing = await db.query(
      `SELECT id FROM public.users WHERE LOWER(email) = LOWER($1)`,
      [parsed.data.email]
    );
    if (existing.rows[0]) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const user = await createUserWithProfile({
      email: parsed.data.email,
      password: parsed.data.password,
      fullName: parsed.data.fullName,
      authProvider: 'email',
      onboardingCompleted: false,
    });

    const token = signAppToken(user);
    res.status(201).json({ token, user });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Failed to create account' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required' });
      return;
    }

    const user = await authenticateWithPassword(parsed.data.email, parsed.data.password);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const token = signAppToken(user);
    res.json({ token, user });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

router.get('/google', (_req, res) => {
  const url = buildGoogleSignInUrl('applypulse_auth');
  if (!url) {
    res.json({
      configured: false,
      message: 'Google OAuth credentials are not configured in .env; use /api/auth/google/sandbox for local testing.',
    });
    return;
  }
  res.json({ configured: true, url });
});

router.get('/google/callback', async (req, res) => {
  try {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!code) {
      res.redirect(`${env.CLIENT_URL}/?authError=missing_google_code`);
      return;
    }
    const profile = await exchangeGoogleAuthCode(code);
    const user = await upsertGoogleUser(profile);
    const token = signAppToken(user);
    res.redirect(`${env.CLIENT_URL}/?token=${encodeURIComponent(token)}`);
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    res.redirect(`${env.CLIENT_URL}/?authError=google_oauth_failed`);
  }
});

router.post('/google/sandbox', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().email().optional(),
      fullName: z.string().min(2).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    const email = parsed.success && parsed.data.email
      ? parsed.data.email
      : 'priya.nair@gmail.com';
    const fullName = parsed.success && parsed.data.fullName
      ? parsed.data.fullName
      : 'Priya Nair';

    const user = await upsertGoogleUser({
      email,
      fullName,
      googleId: `sandbox-google-${email.toLowerCase()}`,
      avatarUrl: null,
    });
    const token = signAppToken(user);
    res.json({ token, user, mode: 'sandbox' });
  } catch (err) {
    console.error('Google sandbox auth error:', err);
    res.status(500).json({ error: 'Sandbox Google sign-in failed' });
  }
});

router.post('/demo', async (_req, res) => {
  try {
    const demoUser = await ensureDemoUserSeeded();
    const token = signAppToken(demoUser);
    res.json({ token, user: demoUser, demoEmail: DEMO_USER_EMAIL });
  } catch (err) {
    console.error('Demo login error:', err);
    res.status(500).json({ error: 'Failed to launch demo workspace' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const user = req.user!;
    const profileRes = await db.query<UserProfile>(
      `SELECT * FROM public.user_profiles WHERE user_id = $1`,
      [user.id]
    );
    const gmailRes = await db.query<{
      gmail_address: string;
      connection_mode: string;
      is_connected: boolean;
      last_sync_at: string | null;
      total_scanned_count: number;
      total_filtered_noise_count: number;
    }>(
      `SELECT gmail_address, connection_mode, is_connected, last_sync_at, total_scanned_count, total_filtered_noise_count
       FROM public.gmail_tokens WHERE user_id = $1`,
      [user.id]
    );

    res.json({
      user,
      profile: profileRes.rows[0] || null,
      gmail: gmailRes.rows[0] || null,
      features: {
        googleOAuthConfigured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
        supabaseConfigured: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY),
        aiParserConfigured: Boolean(env.OPENAI_API_KEY || env.GEMINI_API_KEY),
      },
    });
  } catch (err) {
    console.error('Auth me error:', err);
    res.status(500).json({ error: 'Failed to load user session' });
  }
});

export default router;
