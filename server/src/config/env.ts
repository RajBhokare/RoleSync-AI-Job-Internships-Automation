import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const SERVER_ROOT = path.resolve(__dirname, '../..');
export const WORKSPACE_ROOT = path.resolve(SERVER_ROOT, '..');

// Load .env from workspace root first, then server directory if present
const rootEnvPath = path.join(WORKSPACE_ROOT, '.env');
const serverEnvPath = path.join(SERVER_ROOT, '.env');
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
} else if (fs.existsSync(serverEnvPath)) {
  dotenv.config({ path: serverEnvPath });
} else {
  dotenv.config();
}

export const env = {
  PORT: Number(process.env.PORT || 4000),
  NODE_ENV: process.env.NODE_ENV || 'development',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  SERVER_URL: process.env.SERVER_URL || 'http://localhost:4000',

  DATABASE_URL: (process.env.DATABASE_URL || '').trim(),
  PGLITE_DATA_DIR: process.env.PGLITE_DATA_DIR || path.join(SERVER_ROOT, 'data', 'pgdata'),

  SUPABASE_URL: (process.env.SUPABASE_URL || '').trim(),
  SUPABASE_ANON_KEY: (process.env.SUPABASE_ANON_KEY || '').trim(),
  SUPABASE_SERVICE_ROLE_KEY: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  SUPABASE_RESUME_BUCKET: process.env.SUPABASE_RESUME_BUCKET || 'resumes',

  JWT_SECRET: process.env.JWT_SECRET || 'applypulse-dev-jwt-secret-change-in-production-2026',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  TOKEN_ENCRYPTION_KEY: process.env.TOKEN_ENCRYPTION_KEY || 'applypulse-dev-token-encryption-key-32b',

  GOOGLE_CLIENT_ID: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  GOOGLE_CLIENT_SECRET: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  GOOGLE_AUTH_REDIRECT_URI:
    process.env.GOOGLE_AUTH_REDIRECT_URI || 'http://localhost:4000/api/auth/google/callback',
  GOOGLE_GMAIL_REDIRECT_URI:
    process.env.GOOGLE_GMAIL_REDIRECT_URI || 'http://localhost:4000/api/gmail/oauth/callback',

  GEMINI_API_KEY: (process.env.GEMINI_API_KEY || '').trim(),
  OPENAI_API_KEY: (process.env.OPENAI_API_KEY || '').trim(),
  AI_MODEL: process.env.AI_MODEL || 'gpt-4o-mini',

  ENABLE_CRON_WORKERS: process.env.ENABLE_CRON_WORKERS !== 'false',
  JOB_POLL_CRON: process.env.JOB_POLL_CRON || '*/5 * * * *',
  GMAIL_SYNC_CRON: process.env.GMAIL_SYNC_CRON || '*/3 * * * *',
  INGEST_WEBHOOK_SECRET: process.env.INGEST_WEBHOOK_SECRET || 'applypulse-webhook-dev-secret',
};
