import { apiRequest } from './api';

export type Tokens = { accessToken: string; refreshToken: string };

const inflight = new Map<string, Promise<Tokens | null>>();
const GRACE_MS = 15_000;

async function callApiRefresh(refreshToken: string): Promise<Tokens | null> {
  const res = await apiRequest('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  });

  if (!res.ok) {
    return null;
  }

  const data = (await res.json()) as Partial<Tokens>;
  if (!data.accessToken || !data.refreshToken) {
    return null;
  }

  return { accessToken: data.accessToken, refreshToken: data.refreshToken };
}

export function refreshOnce(oldRefresh: string): Promise<Tokens | null> {
  const existing = inflight.get(oldRefresh);
  if (existing) {
    return existing;
  }

  const promise = callApiRefresh(oldRefresh);
  inflight.set(oldRefresh, promise);
  // Retain briefly so concurrent requests carrying the old cookie reuse the rotated pair.
  setTimeout(() => inflight.delete(oldRefresh), GRACE_MS);
  return promise;
}
