export function getApiBaseUrl(): string {
  return process.env.API_BASE_URL ?? 'http://127.0.0.1:3001';
}

export async function apiRequest(
  path: string,
  init: { method?: string; token?: string; body?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  if (init.token) {
    headers.authorization = `Bearer ${init.token}`;
  }

  return fetch(`${getApiBaseUrl()}${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body,
    cache: 'no-store',
  });
}
