import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = await req.text();
  return proxyToApi(`/work-orders/${encodeURIComponent(id)}/complete`, {
    method: 'POST',
    body,
  });
}
