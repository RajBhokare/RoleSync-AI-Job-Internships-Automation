import type { PlatformSlug } from '../../types/domain.js';

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'ref',
  'trk',
  'trkinfo',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'source',
  'referralcode',
]);

const CLOSED_LISTING_MARKERS = [
  'application closed',
  'applications are closed',
  'no longer accepting',
  'opportunity has expired',
  'page not found',
  'job is no longer available',
  'this internship has expired',
  'this job is expired',
  'posting has expired',
];

const BLOCKED_HOST_PATTERNS = [/example\.com$/i, /^localhost$/i, /^127\.0\.0\.1$/i];

export function normalizeApplyUrl(rawUrl: string, platform: PlatformSlug): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (candidate.startsWith('/')) {
    if (platform === 'unstop') {
      candidate = `https://unstop.com${candidate}`;
    } else if (platform === 'internshala') {
      candidate = `https://internshala.com${candidate}`;
    } else {
      return null;
    }
  } else if (platform === 'unstop' && !/^https?:\/\//i.test(candidate)) {
    candidate = `https://unstop.com/${candidate.replace(/^\/+/, '')}`;
  } else if (platform === 'internshala' && !/^https?:\/\//i.test(candidate)) {
    candidate = `https://internshala.com/${candidate.replace(/^\/+/, '')}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (BLOCKED_HOST_PATTERNS.some((rx) => rx.test(parsed.hostname))) return null;
  if (/\bmock\b/i.test(parsed.href)) return null;

  // Strip tracking query parameters safely
  const keysToDelete: string[] = [];
  for (const key of parsed.searchParams.keys()) {
    if (TRACKING_PARAMS.has(key.toLowerCase())) {
      keysToDelete.push(key);
    }
  }
  for (const key of keysToDelete) {
    parsed.searchParams.delete(key);
  }

  return parsed.toString();
}

export interface VerifiedUrlResult {
  verifiedUrl: string;
  verifiedAt: string;
}

export async function verifyAndNormalizeApplyUrl(
  rawUrl: string,
  platform: PlatformSlug,
  fetchFn: typeof fetch = fetch
): Promise<VerifiedUrlResult | null> {
  const normalized = normalizeApplyUrl(rawUrl, platform);
  if (!normalized) return null;

  try {
    const res = await fetchFn(normalized, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (res.status >= 400) {
      return null;
    }

    const finalUrl = normalizeApplyUrl(res.url || normalized, platform);
    if (!finalUrl) return null;

    // Read up to ~32KB of response body to detect closed-listing markers cleanly
    let bodySample = '';
    if (res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let bytesRead = 0;
      while (bytesRead < 32_768) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        bodySample += decoder.decode(value, { stream: true });
        bytesRead += value.byteLength;
      }
      await reader.cancel().catch(() => {});
    } else {
      bodySample = (await res.text()).slice(0, 32_768);
    }

    const lowerBody = bodySample.toLowerCase();
    if (CLOSED_LISTING_MARKERS.some((marker) => lowerBody.includes(marker))) {
      return null;
    }

    return {
      verifiedUrl: finalUrl,
      verifiedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}
