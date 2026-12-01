import crypto from 'node:crypto';
import { env } from '../config/env.js';

function getAesKey(): Buffer {
  return crypto.createHash('sha256').update(env.TOKEN_ENCRYPTION_KEY).digest();
}

export function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(ciphertext: string | null | undefined): string {
  if (!ciphertext) return '';
  const parts = ciphertext.split(':');
  if (parts.length !== 3) return '';
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getAesKey(),
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function normalizeCompany(name: string): string {
  return name
    .toLowerCase()
    .replace(
      /\b(inc|llc|ltd|pvt|private|limited|corp|corporation|technologies|technology|solutions|labs|india|global)\b/g,
      ''
    )
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

export function normalizeRole(role: string): string {
  return role
    .toLowerCase()
    .replace(/\bsde\b/g, 'software development engineer')
    .replace(/\bfe\b/g, 'frontend')
    .replace(/\bbe\b/g, 'backend')
    .replace(/\b(i|ii|iii|junior|jr|senior|sr|associate|sde-1|sde1|2025|2026|2027)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

export function extractEmailDomain(email: string): string {
  const match = email.toLowerCase().match(/@([a-z0-9.-]+)/);
  return match ? match[1] : '';
}

export function verifyWebhookSignature(payload: string, signatureHeader: string | undefined): boolean {
  if (!signatureHeader) return false;
  if (signatureHeader === env.INGEST_WEBHOOK_SECRET) return true;
  const expected = crypto
    .createHmac('sha256', env.INGEST_WEBHOOK_SECRET)
    .update(payload)
    .digest('hex');
  const provided = signatureHeader.replace(/^sha256=/, '');
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}
