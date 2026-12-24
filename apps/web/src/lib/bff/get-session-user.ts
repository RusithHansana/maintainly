import type { UserDto } from '@maintainly/contracts';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { apiRequest } from './api';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './cookies';

export async function getSessionUser(nextPath = '/'): Promise<UserDto> {
  const jar = await cookies();
  const access = jar.get(ACCESS_COOKIE)?.value;
  const refresh = jar.get(REFRESH_COOKIE)?.value;

  if (!access) {
    if (refresh) {
      redirect(`/api/auth/continue?next=${encodeURIComponent(nextPath)}`);
    }
    redirect('/login');
  }

  const res = await apiRequest('/auth/me', { token: access });
  if (res.status === 401) {
    if (refresh) {
      redirect(`/api/auth/continue?next=${encodeURIComponent(nextPath)}`);
    }
    redirect('/login?expired=1');
  }

  if (!res.ok) {
    redirect('/login?expired=1');
  }

  return (await res.json()) as UserDto;
}
