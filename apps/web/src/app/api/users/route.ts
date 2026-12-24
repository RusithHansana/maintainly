import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function GET() {
  return proxyToApi('/users');
}

export async function POST(req: Request) {
  const body = await req.text();
  return proxyToApi('/users', { method: 'POST', body });
}
