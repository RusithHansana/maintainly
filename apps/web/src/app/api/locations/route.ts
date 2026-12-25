import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function POST(req: Request) {
  const body = await req.text();
  return proxyToApi('/locations', { method: 'POST', body });
}
