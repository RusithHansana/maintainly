import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function GET() {
  return proxyToApi('/asset-types');
}

export async function POST(req: Request) {
  const body = await req.text();
  return proxyToApi('/asset-types', { method: 'POST', body });
}
