import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getApiBaseUrl } from './api';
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

function attachRotatedCookies(res: NextResponse, rotated: Tokens | null) {
  if (rotated) {
    res.cookies.set(accessCookie(rotated.accessToken));
    res.cookies.set(refreshCookie(rotated.refreshToken));
  }
  return res;
}

async function fetchWithRefresh(
  call: (token: string) => Promise<Response>,
): Promise<{ upstream: Response; rotated: Tokens | null } | NextResponse> {
  const jar = await cookies();
  const access = jar.get(ACCESS_COOKIE)?.value;
  const refresh = jar.get(REFRESH_COOKIE)?.value;
  let rotated: Tokens | null = null;

  let upstream = access ? await call(access) : null;

  if (!upstream || upstream.status === 401) {
    if (!refresh) return sessionExpired();
    rotated = await refreshOnce(refresh);
    if (!rotated) return sessionExpired();
    upstream = await call(rotated.accessToken);
    if (upstream.status === 401) return sessionExpired();
  }

  return { upstream, rotated };
}

export async function proxyMultipartToApi(
  path: string,
  formData: FormData,
): Promise<NextResponse> {
  const result = await fetchWithRefresh((token) =>
    fetch(`${getApiBaseUrl()}${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
      },
      body: formData,
      cache: 'no-store',
    }),
  );

  if (result instanceof NextResponse) {
    return result;
  }

  const { upstream, rotated } = result;
  const res = new NextResponse(upstream.status === 204 ? null : upstream.body, {
    status: upstream.status,
    headers:
      upstream.status === 204
        ? undefined
        : {
            'content-type':
              upstream.headers.get('content-type') ?? 'application/json',
          },
  });

  return attachRotatedCookies(res, rotated);
}

export async function proxyBinaryDownloadFromApi(
  path: string,
): Promise<NextResponse> {
  const result = await fetchWithRefresh((token) =>
    fetch(`${getApiBaseUrl()}${path}`, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    }),
  );

  if (result instanceof NextResponse) {
    return result;
  }

  const { upstream, rotated } = result;
  if (!upstream.ok) {
    const errorRes = new NextResponse(upstream.body, {
      status: upstream.status,
      headers: {
        'content-type':
          upstream.headers.get('content-type') ?? 'application/json',
      },
    });
    return attachRotatedCookies(errorRes, rotated);
  }

  const headers = new Headers();
  headers.set(
    'content-type',
    upstream.headers.get('content-type') ?? 'application/octet-stream',
  );
  headers.set(
    'cache-control',
    upstream.headers.get('cache-control') ?? 'private, max-age=300',
  );

  const res = new NextResponse(upstream.body, {
    status: upstream.status,
    headers,
  });

  return attachRotatedCookies(res, rotated);
}
