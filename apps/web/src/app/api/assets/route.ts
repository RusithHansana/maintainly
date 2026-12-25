import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const search = url.searchParams.toString();
  return proxyToApi(search ? `/assets?${search}` : '/assets');
}

export async function POST(req: Request) {
  const body = await req.text();
  return proxyToApi('/assets', { method: 'POST', body });
}
