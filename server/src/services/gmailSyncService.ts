import { env } from '../config/env.js';
import { db } from '../db/client.js';
import type { Application, ApplicationStatus, FilteredEmail } from '../types/domain.js';
import { decryptSecret, encryptSecret, extractEmailDomain, normalizeCompany } from '../utils/crypto.js';
import { classifyCareerEmail, type RawEmailInput } from './emailClassifierService.js';

export interface GmailTokenRow {
  id: string;
  user_id: string;
  gmail_address: string;
  connection_mode: 'oauth' | 'sandbox';
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  scope: string;
  token_expiry: string | null;
  last_sync_at: string | null;
  total_scanned_count: number;
  total_filtered_noise_count: number;
  is_connected: boolean;
}

const STATUS_RANK: Record<ApplicationStatus, number> = {
  Dismissed: 0,
  'Discovered / Queued': 1,
  Submitted: 2,
  'Shortlisted / OA': 3,
  'Approved / Offer': 4,
  Rejected: 4,
};

function shouldTransitionStatus(current: ApplicationStatus, incoming: ApplicationStatus): boolean {
  if (incoming === 'Rejected' && current !== 'Approved / Offer') return true;
  if (incoming === 'Approved / Offer') return true;
  return STATUS_RANK[incoming] > STATUS_RANK[current];
}

export function buildGmailOAuthUrl(state: string): string | null {
  if (!env.GOOGLE_CLIENT_ID) return null;
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.GOOGLE_GMAIL_REDIRECT_URI,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/userinfo.email',
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGmailOAuthCode(code: string): Promise<{
  email: string;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}> {
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: env.GOOGLE_GMAIL_REDIRECT_URI,
      grant_type: 'authorization_code',
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`Gmail OAuth token exchange failed (${tokenRes.status})`);
  }
  const tokens = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };
  const infoRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  const info = (await infoRes.json()) as { email: string };
  return {
    email: info.email,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token || '',
    expiresIn: tokens.expires_in || 3600,
  };
}

async function refreshGmailAccessToken(row: GmailTokenRow): Promise<string | null> {
  const refresh = decryptSecret(row.refresh_token_enc);
  if (!refresh || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return decryptSecret(row.access_token_enc) || null;
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: refresh,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) return decryptSecret(row.access_token_enc) || null;
  const data = (await res.json()) as { access_token: string; expires_in?: number };
  const expiry = new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString();
  await db.query(
    `UPDATE public.gmail_tokens SET access_token_enc = $1, token_expiry = $2 WHERE user_id = $3`,
    [encryptSecret(data.access_token), expiry, row.user_id]
  );
  return data.access_token;
}

function decodeBase64Url(str: string): string {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded, 'base64').toString('utf8');
}

function parseGmailPayloadBody(payload: Record<string, unknown> | undefined): string {
  if (!payload) return '';
  const body = payload.body as { data?: string } | undefined;
  if (body?.data) return decodeBase64Url(body.data);
  const parts = payload.parts as Array<Record<string, unknown>> | undefined;
  if (!parts) return '';
  for (const part of parts) {
    if (part.mimeType === 'text/plain' && (part.body as { data?: string })?.data) {
      return decodeBase64Url((part.body as { data: string }).data);
    }
  }
  for (const part of parts) {
    const nested = parseGmailPayloadBody(part);
    if (nested) return nested;
  }
  return '';
}

async function fetchRealGmailMessages(tokenRow: GmailTokenRow): Promise<RawEmailInput[]> {
  const expiryMs = tokenRow.token_expiry ? new Date(tokenRow.token_expiry).getTime() : 0;
  let accessToken = decryptSecret(tokenRow.access_token_enc);
  if (!accessToken || Date.now() > expiryMs - 60_000) {
    const refreshed = await refreshGmailAccessToken(tokenRow);
    if (refreshed) accessToken = refreshed;
  }
  if (!accessToken) return [];

  const stage1Query =
    '-category:promotions -category:social -category:forums newer_than:14d (application OR interview OR assessment OR "coding test" OR shortlist OR offer OR internship OR unstop OR internshala OR hackerrank OR codility OR greenhouse OR lever OR workday OR "thank you for applying")';
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=25&q=${encodeURIComponent(stage1Query)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!listRes.ok) {
    throw new Error(`Gmail API list failed (${listRes.status})`);
  }
  const listData = (await listRes.json()) as { messages?: Array<{ id: string }> };
  const ids = (listData.messages || []).slice(0, 20);
  const results: RawEmailInput[] = [];

  for (const msg of ids) {
    const msgRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}?format=full`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!msgRes.ok) continue;
    const detail = (await msgRes.json()) as {
      id: string;
      threadId?: string;
      snippet?: string;
      internalDate?: string;
      payload?: {
        headers?: Array<{ name: string; value: string }>;
        body?: { data?: string };
        parts?: Array<Record<string, unknown>>;
      };
    };

    const headersMap: Record<string, string> = {};
    for (const h of detail.payload?.headers || []) {
      headersMap[h.name.toLowerCase()] = h.value;
    }

    const fromRaw = headersMap['from'] || 'unknown@unknown.com';
    const fromMatch = fromRaw.match(/^(?:"?([^"<]+)"?\s*)?<?([^>]+@[^>]+)>?$/);
    const senderName = (fromMatch?.[1] || fromRaw).trim();
    const senderEmail = (fromMatch?.[2] || fromRaw).trim();

    results.push({
      gmailMessageId: detail.id,
      threadId: detail.threadId,
      senderName,
      senderEmail,
      subject: headersMap['subject'] || '(No Subject)',
      snippet: detail.snippet || '',
      bodyText: parseGmailPayloadBody(detail.payload) || detail.snippet || '',
      receivedAt: detail.internalDate
        ? new Date(Number(detail.internalDate)).toISOString()
        : new Date().toISOString(),
      headers: headersMap,
    });
  }
  return results;
}

export function buildSandboxMixedInbox(userCompanies: string[]): RawEmailInput[] {
  const now = Date.now();
  const ago = (mins: number) => new Date(now - mins * 60_000).toISOString();

  const primaryCompany = userCompanies[0] || 'Razorpay';
  const secondaryCompany = userCompanies[1] || 'Postman';
  const thirdCompany = userCompanies[2] || 'Zepto';
  const fourthCompany = userCompanies[3] || 'CRED';

  return [
    // Career emails (6)
    {
      gmailMessageId: 'sandbox-career-oa-1',
      threadId: 'th-oa-1',
      senderName: `${primaryCompany} University Recruiting`,
      senderEmail: `talent@${normalizeCompany(primaryCompany) || 'razorpay'}.com`,
      subject: `${primaryCompany} Online Assessment Invitation — Software Engineering Intern`,
      snippet: `Congratulations! You have been shortlisted for the ${primaryCompany} HackerRank Coding Test.`,
      bodyText: `Hi Candidate,\n\nThank you for applying to ${primaryCompany} for the Software Engineering Intern role. We are excited to invite you to the Online Assessment (OA) on HackerRank. Please complete the 90-minute coding assessment within 48 hours at https://www.hackerrank.com/challenges .\n\nBest,\n${primaryCompany} Talent Team`,
      receivedAt: ago(14),
    },
    {
      gmailMessageId: 'sandbox-career-interview-2',
      threadId: 'th-int-2',
      senderName: `${secondaryCompany} Recruiting`,
      senderEmail: `careers@no-reply.ashbyhq.com`,
      subject: `Interview Invitation: ${secondaryCompany} Backend Platform Intern`,
      snippet: `We would love to invite you to schedule your technical interview round with our engineering lead.`,
      bodyText: `Hello,\n\nOur engineering team reviewed your GitHub and application for Backend Platform Intern at ${secondaryCompany}. Please pick a slot within 36 hours on Calendly (https://calendly.com) for your 45-minute technical interview invitation (Next Round).\n\nRegards,\n${secondaryCompany} Recruiting`,
      receivedAt: ago(38),
    },
    {
      gmailMessageId: 'sandbox-career-offer-3',
      threadId: 'th-off-3',
      senderName: `${thirdCompany} People Ops`,
      senderEmail: `offers@${normalizeCompany(thirdCompany) || 'zeptonow'}.com`,
      subject: `Offer Letter: ${thirdCompany} Frontend Engineering Intern`,
      snippet: `Congratulations! We are pleased to offer you the Frontend Engineering Intern position.`,
      bodyText: `Dear Candidate,\n\nCongratulations, you have been selected! We are pleased to offer you the role of Frontend Engineering Intern at ${thirdCompany}. Please find your formal Offer Letter attached with stipend details and joining date.\n\nWelcome aboard!\n${thirdCompany} People Team`,
      receivedAt: ago(95),
    },
    {
      gmailMessageId: 'sandbox-career-reject-4',
      threadId: 'th-rej-4',
      senderName: `${fourthCompany} Talent`,
      senderEmail: `noreply@greenhouse.io`,
      subject: `Update on your application to ${fourthCompany}`,
      snippet: `Unfortunately, we are not moving forward with your application at this time.`,
      bodyText: `Hi,\n\nThank you for interviewing with ${fourthCompany}. Unfortunately, we are not moving forward with your candidacy for the Backend Developer Intern position as we had to prioritize other candidates for this cohort.\n\nBest wishes,\n${fourthCompany} Talent`,
      receivedAt: ago(140),
    },
    {
      gmailMessageId: 'sandbox-career-receipt-5',
      threadId: 'th-rec-5',
      senderName: 'Atlassian Careers',
      senderEmail: 'noreply@myworkday.com',
      subject: 'Thank you for applying to Atlassian — Associate Full Stack Engineer',
      snippet: 'We received your application and our recruiting team is reviewing your profile.',
      bodyText: 'Thank you for applying for Associate Full Stack Engineer at Atlassian. Your application has been received and is currently under review.',
      receivedAt: ago(210),
    },
    {
      gmailMessageId: 'sandbox-career-oa-6',
      threadId: 'th-oa-6',
      senderName: 'Stripe Campus Recruiting',
      senderEmail: 'university@stripe.com',
      subject: 'Stripe Technical Coding Challenge Link (Codility)',
      snippet: 'Complete your Stripe SWE Intern online assessment before Sunday.',
      bodyText: 'Hello! Following your application to Stripe for Software Engineer Intern (Payments), please complete the Codility coding challenge using your personalized assessment link.',
      receivedAt: ago(280),
    },
    // Strictly excluded noise emails (8)
    {
      gmailMessageId: 'sandbox-noise-otp-1',
      senderName: 'Google Security',
      senderEmail: 'no-reply@accounts.google.com',
      subject: 'Your verification code is 492817',
      snippet: 'Use this one-time password (OTP) to verify your sign-in.',
      bodyText: 'Your Google verification code is 492817. Do not share this OTP with anyone.',
      receivedAt: ago(5),
    },
    {
      gmailMessageId: 'sandbox-noise-promo-2',
      senderName: 'Flipkart Big Billion',
      senderEmail: 'offers@flipkart.com',
      subject: 'Flash Sale: Flat 65% OFF on Mechanical Keyboards & Monitors!',
      snippet: 'Limited-time deal ends tonight. Shop now with promo code TECH65.',
      bodyText: 'Mega Sale! Flat 65% off electronics. Click here to shop now. Unsubscribe anytime.',
      receivedAt: ago(19),
      headers: { 'list-unsubscribe': '<mailto:unsub@flipkart.com>' },
    },
    {
      gmailMessageId: 'sandbox-noise-social-3',
      senderName: 'LinkedIn Notifications',
      senderEmail: 'notifications-noreply@linkedin.com',
      subject: 'Aarav Mehta and 12 others liked your post',
      snippet: 'See who reacted to your post on React server components.',
      bodyText: 'Aarav Mehta and 12 others liked your post. 4 new connection requests waiting.',
      receivedAt: ago(44),
    },
    {
      gmailMessageId: 'sandbox-noise-digest-4',
      senderName: 'Substack Weekly',
      senderEmail: 'digest@substack.com',
      subject: 'Weekly Newsletter: Top AI Systems Papers',
      snippet: 'Top stories for you this week across engineering blogs.',
      bodyText: 'Weekly newsletter digest. Unsubscribe from this mailing list.',
      receivedAt: ago(72),
      headers: { 'list-unsubscribe': '<mailto:unsub@substack.com>' },
    },
    {
      gmailMessageId: 'sandbox-noise-bank-5',
      senderName: 'HDFC Bank Alerts',
      senderEmail: 'alerts@hdfcbank.com',
      subject: 'UPI Transaction Alert: Rs. 240.00 debited',
      snippet: 'Your account XX4910 has a UPI transaction.',
      bodyText: 'Dear Customer, Rs 240.00 debited via UPI transaction to Swiggy.',
      receivedAt: ago(115),
    },
    {
      gmailMessageId: 'sandbox-noise-jobalert-6',
      senderName: 'Indeed Job Alert',
      senderEmail: 'alert@indeed.com',
      subject: '30+ new jobs match your alert for Software Developer',
      snippet: 'Jobs you may be interested in near Bengaluru.',
      bodyText: 'Jobs you may be interested in. Weekly job alert digest. Unsubscribe.',
      receivedAt: ago(165),
      headers: { 'list-unsubscribe': '<mailto:unsub@indeed.com>' },
    },
    {
      gmailMessageId: 'sandbox-noise-amazon-7',
      senderName: 'Amazon.in',
      senderEmail: 'ship-confirm@amazon.in',
      subject: 'Order #402-9918273 shipped: USB-C Hub',
      snippet: 'Your order has shipped and will arrive tomorrow.',
      bodyText: 'Order #402-9918273 shipped. Track your package on Amazon.',
      receivedAt: ago(230),
    },
    {
      gmailMessageId: 'sandbox-noise-spotify-8',
      senderName: 'Spotify',
      senderEmail: 'no-reply@spotify.com',
      subject: 'Your Discover Weekly playlist is ready',
      snippet: 'Fresh coding focus tracks curated for you.',
      bodyText: 'Listen to your Discover Weekly playlist on Spotify.',
      receivedAt: ago(310),
    },
  ];
}

export async function processAndSyncIncomingEmails(
  userId: string,
  incomingEmails: RawEmailInput[]
): Promise<{
  scannedCount: number;
  keptCareerEmails: FilteredEmail[];
  excludedNoiseCount: number;
  applicationsUpdated: number;
  excludedSamples: Array<{ subject: string; sender: string; reason: string }>;
}> {
  const appsRes = await db.query<Application & { company_name: string; title: string }>(
    `SELECT a.*, j.company_name, j.title
     FROM public.applications a
     JOIN public.job_listings j ON j.id = a.job_id
     WHERE a.user_id = $1`,
    [userId]
  );

  const catalogRes = await db.query<{ company_name: string }>(
    `SELECT DISTINCT company_name FROM public.job_listings`
  );
  const knownCompanies = Array.from(
    new Set([
      ...appsRes.rows.map((r) => r.company_name),
      ...catalogRes.rows.map((r) => r.company_name),
    ])
  );

  const keptCareerEmails: FilteredEmail[] = [];
  const excludedSamples: Array<{ subject: string; sender: string; reason: string }> = [];
  let excludedNoiseCount = 0;
  let applicationsUpdated = 0;

  for (const raw of incomingEmails) {
    const classification = await classifyCareerEmail(raw, knownCompanies);

    if (!classification.isCareerEmail || !classification.category) {
      excludedNoiseCount += 1;
      excludedSamples.push({
        subject: raw.subject,
        sender: raw.senderEmail,
        reason: classification.reason,
      });
      continue;
    }

    const detectedCompanyNorm = normalizeCompany(classification.detectedCompany);
    const matchedApp = appsRes.rows.find((app) => {
      if (!detectedCompanyNorm) return false;
      return (
        app.company_normalized === detectedCompanyNorm ||
        app.company_normalized.includes(detectedCompanyNorm) ||
        detectedCompanyNorm.includes(app.company_normalized)
      );
    });

    let statusApplied: string | null = null;
    if (matchedApp && classification.targetAppStatus) {
      const shouldIncrementRound = classification.category === 'INTERVIEW_INVITE';
      if (
        shouldTransitionStatus(matchedApp.status, classification.targetAppStatus) ||
        (shouldIncrementRound && matchedApp.status === 'Shortlisted / OA')
      ) {
        const nextStatus = shouldTransitionStatus(matchedApp.status, classification.targetAppStatus)
          ? classification.targetAppStatus
          : matchedApp.status;
        await db.query(
          `UPDATE public.applications
           SET status = $1,
               interview_round = CASE WHEN $2 THEN GREATEST(COALESCE(interview_round, 0) + 1, 1) ELSE COALESCE(interview_round, 0) END,
               last_status_change_at = NOW()
           WHERE id = $3 AND user_id = $4`,
          [nextStatus, shouldIncrementRound, matchedApp.id, userId]
        );
        matchedApp.status = nextStatus;
        statusApplied = nextStatus;
        applicationsUpdated += 1;

        await db.query(
          `INSERT INTO public.application_logs (user_id, application_id, job_id, event_type, message, metadata)
           VALUES ($1, $2, $3, 'status_synced_from_email', $4, $5::jsonb)`,
          [
            userId,
            matchedApp.id,
            matchedApp.job_id,
            `Auto-updated ${matchedApp.company_name} (${matchedApp.title}) to "${nextStatus}" from email: "${raw.subject}".`,
            JSON.stringify({ category: classification.category, sender: raw.senderEmail }),
          ]
        );
      }
    }

    const { rows } = await db.query<FilteredEmail>(
      `INSERT INTO public.filtered_emails (
        user_id, gmail_message_id, thread_id, sender_name, sender_email, sender_domain,
        subject, snippet, body_text, category, confidence, classification_reason,
        detected_company, detected_role, linked_application_id, status_applied_to_app,
        extracted_deadline, deadline_label, action_link, is_read, received_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, $12,
        $13, $14, $15, $16,
        $17, $18, $19, FALSE, $20
      )
      ON CONFLICT (user_id, gmail_message_id) DO UPDATE SET
        linked_application_id = COALESCE(public.filtered_emails.linked_application_id, EXCLUDED.linked_application_id),
        status_applied_to_app = COALESCE(public.filtered_emails.status_applied_to_app, EXCLUDED.status_applied_to_app),
        extracted_deadline = COALESCE(public.filtered_emails.extracted_deadline, EXCLUDED.extracted_deadline),
        deadline_label = COALESCE(public.filtered_emails.deadline_label, EXCLUDED.deadline_label),
        action_link = COALESCE(public.filtered_emails.action_link, EXCLUDED.action_link)
      RETURNING *`,
      [
        userId,
        raw.gmailMessageId,
        raw.threadId || null,
        raw.senderName,
        raw.senderEmail,
        extractEmailDomain(raw.senderEmail),
        raw.subject,
        raw.snippet,
        raw.bodyText,
        classification.category,
        classification.confidence,
        classification.reason,
        classification.detectedCompany,
        classification.detectedRole || matchedApp?.title || '',
        matchedApp?.id || null,
        statusApplied,
        classification.extractedDeadline ?? null,
        classification.deadlineLabel ?? null,
        classification.actionLink ?? null,
        raw.receivedAt,
      ]
    );
    if (rows[0]) keptCareerEmails.push(rows[0]);
  }

  await db.query(
    `UPDATE public.gmail_tokens
     SET last_sync_at = NOW(),
         total_scanned_count = total_scanned_count + $1,
         total_filtered_noise_count = total_filtered_noise_count + $2
     WHERE user_id = $3`,
    [incomingEmails.length, excludedNoiseCount, userId]
  );

  return {
    scannedCount: incomingEmails.length,
    keptCareerEmails,
    excludedNoiseCount,
    applicationsUpdated,
    excludedSamples: excludedSamples.slice(0, 8),
  };
}

export async function syncUserGmail(userId: string) {
  const tokenRes = await db.query<GmailTokenRow>(
    `SELECT * FROM public.gmail_tokens WHERE user_id = $1 AND is_connected = TRUE`,
    [userId]
  );
  const tokenRow = tokenRes.rows[0];
  if (!tokenRow) {
    throw new Error('Gmail is not connected for this account');
  }

  let rawMessages: RawEmailInput[] = [];
  if (tokenRow.connection_mode === 'oauth' && env.GOOGLE_CLIENT_ID) {
    rawMessages = await fetchRealGmailMessages(tokenRow);
  } else {
    const userAppsRes = await db.query<{ company_name: string }>(
      `SELECT DISTINCT j.company_name
       FROM public.applications a
       JOIN public.job_listings j ON j.id = a.job_id
       WHERE a.user_id = $1
       ORDER BY j.company_name
       LIMIT 6`,
      [userId]
    );
    rawMessages = buildSandboxMixedInbox(userAppsRes.rows.map((r) => r.company_name));
  }

  return processAndSyncIncomingEmails(userId, rawMessages);
}
