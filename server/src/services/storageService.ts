import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env, SERVER_ROOT } from '../config/env.js';

const LOCAL_UPLOAD_ROOT = path.join(SERVER_ROOT, 'uploads', 'resumes');

let supabaseAdmin: SupabaseClient | null = null;

function getSupabaseAdmin(): SupabaseClient | null {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  if (!supabaseAdmin) {
    supabaseAdmin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return supabaseAdmin;
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'resume.pdf';
}

export async function saveResumeFile(
  userId: string,
  originalName: string,
  mimeType: string,
  buffer: Buffer
): Promise<{ storagePath: string; provider: 'supabase' | 'local' }> {
  const safeName = `${Date.now()}_${sanitizeFilename(originalName)}`;
  const objectKey = `${userId}/${safeName}`;
  const client = getSupabaseAdmin();

  if (client) {
    const { error } = await client.storage
      .from(env.SUPABASE_RESUME_BUCKET)
      .upload(objectKey, buffer, {
        contentType: mimeType,
        upsert: true,
      });
    if (error) {
      throw new Error(`Supabase Storage upload failed: ${error.message}`);
    }
    return { storagePath: `supabase://${env.SUPABASE_RESUME_BUCKET}/${objectKey}`, provider: 'supabase' };
  }

  const userDir = path.join(LOCAL_UPLOAD_ROOT, userId);
  await fs.mkdir(userDir, { recursive: true });
  const targetPath = path.join(userDir, safeName);
  await fs.writeFile(targetPath, buffer);
  return { storagePath: `local://${objectKey}`, provider: 'local' };
}

export async function readResumeFile(
  userId: string,
  storagePath: string
): Promise<Buffer> {
  if (storagePath.startsWith('supabase://')) {
    const client = getSupabaseAdmin();
    if (!client) {
      throw new Error('Supabase credentials not configured to read stored resume');
    }
    const stripped = storagePath.replace('supabase://', '');
    const slashIdx = stripped.indexOf('/');
    const bucket = stripped.slice(0, slashIdx);
    const key = stripped.slice(slashIdx + 1);
    if (!key.startsWith(`${userId}/`)) {
      throw new Error('Forbidden: resume belongs to another tenant');
    }
    const { data, error } = await client.storage.from(bucket).download(key);
    if (error || !data) {
      throw new Error(`Failed to download resume from Supabase: ${error?.message || 'missing'}`);
    }
    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  if (storagePath.startsWith('local://')) {
    const rel = storagePath.replace('local://', '');
    if (!rel.startsWith(`${userId}/`)) {
      throw new Error('Forbidden: resume belongs to another tenant');
    }
    const resolved = path.resolve(LOCAL_UPLOAD_ROOT, rel);
    const expectedPrefix = path.resolve(LOCAL_UPLOAD_ROOT, userId) + path.sep;
    if (!resolved.startsWith(expectedPrefix)) {
      throw new Error('Invalid storage path');
    }
    return fs.readFile(resolved);
  }

  throw new Error('Unsupported resume storage path');
}
