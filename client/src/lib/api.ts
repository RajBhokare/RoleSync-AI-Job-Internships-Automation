const TOKEN_STORAGE_KEY = 'rolesync_jwt';
const LEGACY_TOKEN_STORAGE_KEY = 'applypulse_jwt';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem(LEGACY_TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
}

export function clearAuthToken(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let json: unknown = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { error: text || `Request failed (${res.status})` };
  }

  if (!res.ok) {
    const fallbackMsg =
      res.status >= 500 && !text
        ? `Backend API unavailable (HTTP ${res.status}). Ensure the RoleSync API server is running on port 4000.`
        : `HTTP ${res.status} error`;
    const errMsg = (json as { error?: string })?.error || fallbackMsg;
    throw new Error(errMsg);
  }
  return json as T;
}

export function formatFreshness(isoDate: string): { label: string; isJustPosted: boolean } {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60_000));
  if (mins <= 2) return { label: 'Just Posted', isJustPosted: true };
  if (mins < 60) return { label: `${mins}m ago`, isJustPosted: mins <= 10 };
  const hours = Math.floor(mins / 60);
  if (hours < 24) return { label: `${hours}h ago`, isJustPosted: false };
  const days = Math.floor(hours / 24);
  return { label: `${days}d ago`, isJustPosted: false };
}

export function getResumeDownloadUrl(): string {
  const token = getAuthToken();
  return `/api/profile/resume/download${token ? `?token=${encodeURIComponent(token)}` : ''}`;
}
