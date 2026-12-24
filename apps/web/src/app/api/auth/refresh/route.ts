import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, accessCookie, refreshCookie } from '@/lib/bff/cookies';
import { refreshOnce } from '@/lib/bff/session';

export async function POST() {
  const jar = await cookies();
  const refresh = jar.get(REFRESH_COOKIE)?.value;

  if (!refresh) {
    const res = NextResponse.json({ message: 'Session expired' }, { status: 401 });
    res.cookies.delete(ACCESS_COOKIE);
    res.cookies.delete(REFRESH_COOKIE);
    return res;
  }

  const rotated = await refreshOnce(refresh);
  if (!rotated) {
    const res = NextResponse.json({ message: 'Session expired' }, { status: 401 });
    res.cookies.delete(ACCESS_COOKIE);
    res.cookies.delete(REFRESH_COOKIE);
    return res;
  }

  const res = new NextResponse(null, { status: 204 });
  res.cookies.set(accessCookie(rotated.accessToken));
  res.cookies.set(refreshCookie(rotated.refreshToken));
  return res;
}
