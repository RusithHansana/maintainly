import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function GET() {
  return proxyToApi('/categories');
}

export async function POST(req: Request) {
  const body = await req.text();
  return proxyToApi('/categories', { method: 'POST', body });
}
