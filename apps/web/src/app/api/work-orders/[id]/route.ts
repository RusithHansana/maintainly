import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyToApi(`/work-orders/${encodeURIComponent(id)}`);
}
