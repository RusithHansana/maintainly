export const ACCESS_COOKIE = 'maintainly_access';
export const REFRESH_COOKIE = 'maintainly_refresh';

const base = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  secure: process.env.NODE_ENV === 'production',
};

export const accessCookie = (value: string) => ({
  name: ACCESS_COOKIE,
  value,
  ...base,
  maxAge: 15 * 60,
});

export const refreshCookie = (value: string) => ({
  name: REFRESH_COOKIE,
  value,
  ...base,
  maxAge: 7 * 24 * 60 * 60,
});
