import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { apiRequest } from './api';
import { ACCESS_COOKIE, REFRESH_COOKIE, accessCookie, refreshCookie } from './cookies';
import { refreshOnce, type Tokens } from './session';

function sessionExpired() {
  const res = NextResponse.json(
    { message: 'Session expired' },
    { status: 401, headers: { 'x-session-expired': '1' } },
  );
  res.cookies.delete(ACCESS_COOKIE);
  res.cookies.delete(REFRESH_COOKIE);
  return res;
}

export async function proxyToApi(
  path: string,
  init: { method?: string; body?: string } = {},
): Promise<NextResponse> {
  const jar = await cookies();
  const access = jar.get(ACCESS_COOKIE)?.value;
  const refresh = jar.get(REFRESH_COOKIE)?.value;
  let rotated: Tokens | null = null;

  const call = (token: string) => apiRequest(path, { ...init, token });
  let upstream = access ? await call(access) : null;

  if (!upstream || upstream.status === 401) {
    if (!refresh) return sessionExpired();
    rotated = await refreshOnce(refresh);
    if (!rotated) return sessionExpired();
    upstream = await call(rotated.accessToken);
    if (upstream.status === 401) return sessionExpired();
  }

  const res = new NextResponse(upstream.status === 204 ? null : upstream.body, {
    status: upstream.status,
    headers: upstream.status === 204 ? undefined : { 'content-type': 'application/json' },
  });

  if (rotated) {
    res.cookies.set(accessCookie(rotated.accessToken));
    res.cookies.set(refreshCookie(rotated.refreshToken));
  }

  return res;
}
