import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function GET() {
  return proxyToApi('/sla/calendar');
}

export async function PUT(req: Request) {
  const body = await req.text();
  return proxyToApi('/sla/calendar', {
    method: 'PUT',
    body,
  });
}
