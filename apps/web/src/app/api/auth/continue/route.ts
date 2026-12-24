import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, accessCookie, refreshCookie } from '@/lib/bff/cookies';
import { refreshOnce } from '@/lib/bff/session';

function safeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return '/';
  }
  return raw;
}

export async function GET(req: NextRequest) {
  const nextPath = safeNextPath(req.nextUrl.searchParams.get('next'));
  const jar = await cookies();
  const refresh = jar.get(REFRESH_COOKIE)?.value;

  if (!refresh) {
    const res = NextResponse.redirect(new URL('/login?expired=1', req.url));
    res.cookies.delete(ACCESS_COOKIE);
    res.cookies.delete(REFRESH_COOKIE);
    return res;
  }

  const rotated = await refreshOnce(refresh);
  if (!rotated) {
    const res = NextResponse.redirect(new URL('/login?expired=1', req.url));
    res.cookies.delete(ACCESS_COOKIE);
    res.cookies.delete(REFRESH_COOKIE);
    return res;
  }

  const res = NextResponse.redirect(new URL(nextPath, req.url));
  res.cookies.set(accessCookie(rotated.accessToken));
  res.cookies.set(refreshCookie(rotated.refreshToken));
  return res;
}
