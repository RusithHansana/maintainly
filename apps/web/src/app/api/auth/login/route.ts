import { loginRequestSchema, type UserDto } from '@maintainly/contracts';
import { NextResponse } from 'next/server';
import { apiRequest } from '@/lib/bff/api';
import { accessCookie, refreshCookie } from '@/lib/bff/cookies';

interface LoginResponse {
  user: UserDto;
  accessToken: string;
  refreshToken: string;
}

export async function POST(req: Request) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ message: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = loginRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Enter a valid email and password.' }, { status: 400 });
  }

  const upstream = await apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify(parsed.data),
  });

  if (!upstream.ok) {
    return NextResponse.json(
      { message: 'Incorrect email or password. Please try again.' },
      { status: 401 },
    );
  }

  const data = (await upstream.json()) as LoginResponse;
  const res = NextResponse.json({ user: data.user }, { status: 200 });
  res.cookies.set(accessCookie(data.accessToken));
  res.cookies.set(refreshCookie(data.refreshToken));
  return res;
}
