import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function PUT(
  req: Request,
  context: { params: Promise<{ priority: string }> },
) {
  const { priority } = await context.params;
  const body = await req.text();
  return proxyToApi(`/sla/policies/${encodeURIComponent(priority)}`, {
    method: 'PUT',
    body,
  });
}
