import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { apiRequest } from '@/lib/bff/api';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '@/lib/bff/cookies';

export async function POST() {
  const jar = await cookies();
  const refresh = jar.get(REFRESH_COOKIE)?.value;

  if (refresh) {
    try {
      await apiRequest('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: refresh }),
      });
    } catch {
      // Clear local cookies even if upstream revocation fails.
    }
  }

  const res = new NextResponse(null, { status: 204 });
  res.cookies.delete(ACCESS_COOKIE);
  res.cookies.delete(REFRESH_COOKIE);
  return res;
}
