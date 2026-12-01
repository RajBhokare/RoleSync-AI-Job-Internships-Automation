import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { classifyCareerEmail } from '../services/emailClassifierService.js';
import {
  buildGmailOAuthUrl,
  exchangeGmailOAuthCode,
  type GmailTokenRow,
  processAndSyncIncomingEmails,
  syncUserGmail,
} from '../services/gmailSyncService.js';
import type { FilteredEmail } from '../types/domain.js';
import { encryptSecret } from '../utils/crypto.js';

const router = Router();

router.get('/status', requireAuth, async (req, res) => {
  try {
    const { rows } = await db.query<GmailTokenRow>(
      `SELECT id, user_id, gmail_address, connection_mode, scope, last_sync_at,
              total_scanned_count, total_filtered_noise_count, is_connected
       FROM public.gmail_tokens WHERE user_id = $1`,
      [req.user!.id]
    );

    res.json({
      connection: rows[0] || null,
      oauthConfigured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    });
  } catch (err) {
    console.error('Gmail status error:', err);
    res.status(500).json({ error: 'Failed to fetch Gmail status' });
  }
});

router.get('/oauth/url', requireAuth, (req, res) => {
  const state = jwt.sign({ uid: req.user!.id, purpose: 'gmail_oauth' }, env.JWT_SECRET, {
    expiresIn: '15m',
  });
  const url = buildGmailOAuthUrl(state);
  res.json({
    configured: Boolean(url),
    url,
    scope: 'https://www.googleapis.com/auth/gmail.readonly',
  });
});

router.get('/oauth/callback', async (req, res) => {
  try {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    if (!code || !state) {
      res.redirect(`${env.CLIENT_URL}/?tab=inbox&gmailError=missing_params`);
      return;
    }

    const decoded = jwt.verify(state, env.JWT_SECRET) as { uid: string; purpose: string };
    if (decoded.purpose !== 'gmail_oauth') {
      res.redirect(`${env.CLIENT_URL}/?tab=inbox&gmailError=invalid_state`);
      return;
    }

    const tokens = await exchangeGmailOAuthCode(code);
    const expiry = new Date(Date.now() + tokens.expiresIn * 1000).toISOString();

    await db.query(
      `INSERT INTO public.gmail_tokens (
        user_id, gmail_address, connection_mode, access_token_enc, refresh_token_enc,
        scope, token_expiry, is_connected
      ) VALUES ($1, $2, 'oauth', $3, $4, 'https://www.googleapis.com/auth/gmail.readonly', $5, TRUE)
      ON CONFLICT (user_id) DO UPDATE SET
        gmail_address = EXCLUDED.gmail_address,
        connection_mode = 'oauth',
        access_token_enc = EXCLUDED.access_token_enc,
        refresh_token_enc = COALESCE(NULLIF(EXCLUDED.refresh_token_enc, ''), public.gmail_tokens.refresh_token_enc),
        token_expiry = EXCLUDED.token_expiry,
        is_connected = TRUE`,
      [
        decoded.uid,
        tokens.email,
        encryptSecret(tokens.accessToken),
        encryptSecret(tokens.refreshToken),
        expiry,
      ]
    );

    await syncUserGmail(decoded.uid).catch((e) => console.error('Initial Gmail sync err:', e));
    res.redirect(`${env.CLIENT_URL}/?tab=inbox&gmail=connected`);
  } catch (err) {
    console.error('Gmail OAuth callback error:', err);
    res.redirect(`${env.CLIENT_URL}/?tab=inbox&gmailError=oauth_failed`);
  }
});

router.post('/connect-sandbox', requireAuth, async (req, res) => {
  try {
    const gmailAddress =
      typeof req.body?.gmailAddress === 'string' && req.body.gmailAddress.includes('@')
        ? req.body.gmailAddress.trim()
        : req.user!.email;

    await db.query(
      `INSERT INTO public.gmail_tokens (
        user_id, gmail_address, connection_mode, scope, is_connected
      ) VALUES ($1, $2, 'sandbox', 'https://www.googleapis.com/auth/gmail.readonly', TRUE)
      ON CONFLICT (user_id) DO UPDATE SET
        gmail_address = EXCLUDED.gmail_address,
        connection_mode = 'sandbox',
        is_connected = TRUE`,
      [req.user!.id, gmailAddress]
    );

    const syncReport = await syncUserGmail(req.user!.id);
    const connRes = await db.query(
      `SELECT id, user_id, gmail_address, connection_mode, scope, last_sync_at,
              total_scanned_count, total_filtered_noise_count, is_connected
       FROM public.gmail_tokens WHERE user_id = $1`,
      [req.user!.id]
    );

    res.json({
      connection: connRes.rows[0],
      syncReport,
    });
  } catch (err) {
    console.error('Connect sandbox Gmail error:', err);
    res.status(500).json({ error: 'Failed to connect Career Gmail Sync' });
  }
});

router.post('/sync', requireAuth, async (req, res) => {
  try {
    const syncReport = await syncUserGmail(req.user!.id);
    res.json({ syncReport });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to sync Gmail',
    });
  }
});

router.post('/simulate', requireAuth, async (req, res) => {
  try {
    const schema = z.object({
      senderName: z.string().min(1),
      senderEmail: z.string().email(),
      subject: z.string().min(1),
      bodyText: z.string().min(1),
      persistIfCareer: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid email payload' });
      return;
    }

    const d = parsed.data;
    const rawEmail = {
      gmailMessageId: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      threadId: `th-sim-${Date.now()}`,
      senderName: d.senderName,
      senderEmail: d.senderEmail,
      subject: d.subject,
      snippet: d.bodyText.slice(0, 140),
      bodyText: d.bodyText,
      receivedAt: new Date().toISOString(),
    };

    if (!d.persistIfCareer) {
      const companiesRes = await db.query<{ company_name: string }>(
        `SELECT DISTINCT company_name FROM public.job_listings`
      );
      const preview = await classifyCareerEmail(
        rawEmail,
        companiesRes.rows.map((c) => c.company_name)
      );
      res.json({ previewOnly: true, classification: preview });
      return;
    }

    const syncReport = await processAndSyncIncomingEmails(req.user!.id, [rawEmail]);
    res.json({ previewOnly: false, syncReport });
  } catch (err) {
    console.error('Simulate email error:', err);
    res.status(500).json({ error: 'Failed to classify incoming email' });
  }
});

router.get('/emails', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.id;
    const category = typeof req.query.category === 'string' ? req.query.category : 'All';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const { rows } = await db.query<
      FilteredEmail & {
        app_status: string | null;
        app_company: string | null;
        app_role: string | null;
        app_platform: string | null;
      }
    >(
      `SELECT
        fe.*,
        a.status AS app_status,
        j.company_name AS app_company,
        j.title AS app_role,
        CASE j.primary_platform
          WHEN 'linkedin' THEN 'LinkedIn'
          WHEN 'internshala' THEN 'Internshala'
          WHEN 'unstop' THEN 'Unstop'
          WHEN 'indeed' THEN 'Indeed'
          WHEN 'glassdoor' THEN 'Glassdoor'
          WHEN 'remotive' THEN 'Remotive'
          WHEN 'arbeitnow' THEN 'Arbeitnow'
          WHEN 'himalayas' THEN 'Himalayas'
          ELSE j.primary_platform
        END AS app_platform
       FROM public.filtered_emails fe
       LEFT JOIN public.applications a ON a.id = fe.linked_application_id
       LEFT JOIN public.job_listings j ON j.id = a.job_id
       WHERE fe.user_id = $1
       ORDER BY fe.received_at DESC`,
      [userId]
    );

    let filtered = rows;
    if (category !== 'All') {
      filtered = filtered.filter((e) => e.category === category);
    }
    if (search) {
      filtered = filtered.filter(
        (e) =>
          e.subject.toLowerCase().includes(search) ||
          e.sender_name.toLowerCase().includes(search) ||
          e.sender_email.toLowerCase().includes(search) ||
          e.detected_company.toLowerCase().includes(search)
      );
    }

    res.json({ emails: filtered });
  } catch (err) {
    console.error('Get filtered emails error:', err);
    res.status(500).json({ error: 'Failed to load Career Inbox' });
  }
});

router.get('/urgent-deadlines', requireAuth, async (req, res) => {
  try {
    const { rows } = await db.query<
      FilteredEmail & {
        app_company: string | null;
        app_role: string | null;
      }
    >(
      `SELECT fe.*, j.company_name AS app_company, j.title AS app_role
       FROM public.filtered_emails fe
       LEFT JOIN public.applications a ON a.id = fe.linked_application_id
       LEFT JOIN public.job_listings j ON j.id = a.job_id
       WHERE fe.user_id = $1
         AND fe.extracted_deadline IS NOT NULL
         AND fe.extracted_deadline > NOW()
         AND fe.extracted_deadline <= NOW() + INTERVAL '72 hours'
       ORDER BY fe.extracted_deadline ASC
       LIMIT 5`,
      [req.user!.id]
    );
    res.json({ deadlines: rows });
  } catch (err) {
    console.error('Urgent deadlines error:', err);
    res.status(500).json({ error: 'Failed to fetch urgent deadlines' });
  }
});

router.patch('/emails/:id/read', requireAuth, async (req, res) => {
  try {
    const isRead = typeof req.body?.is_read === 'boolean' ? req.body.is_read : true;
    const { rows } = await db.query<FilteredEmail>(
      `UPDATE public.filtered_emails
       SET is_read = $1
       WHERE id = $2 AND user_id = $3
       RETURNING *`,
      [isRead, req.params.id, req.user!.id]
    );
    if (!rows[0]) {
      res.status(404).json({ error: 'Email not found' });
      return;
    }
    res.json({ email: rows[0] });
  } catch (err) {
    console.error('Mark email read error:', err);
    res.status(500).json({ error: 'Failed to update read status' });
  }
});

router.delete('/disconnect', requireAuth, async (req, res) => {
  try {
    const purgeEmails = req.query.purgeEmails === 'true';
    const userId = req.user!.id;

    await db.query(`DELETE FROM public.gmail_tokens WHERE user_id = $1`, [userId]);
    if (purgeEmails) {
      await db.query(`DELETE FROM public.filtered_emails WHERE user_id = $1`, [userId]);
    }
    res.json({ disconnected: true, purgedEmails: purgeEmails });
  } catch (err) {
    console.error('Gmail disconnect error:', err);
    res.status(500).json({ error: 'Failed to disconnect Gmail' });
  }
});

export default router;
