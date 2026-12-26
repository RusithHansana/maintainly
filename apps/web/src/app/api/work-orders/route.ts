import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const search = url.searchParams.toString();
  return proxyToApi(search ? `/work-orders?${search}` : '/work-orders');
}

export async function POST(req: Request) {
  const body = await req.text();
  return proxyToApi('/work-orders', { method: 'POST', body });
}
