import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string; itemId: string }> },
) {
  const { id, itemId } = await context.params;
  const body = await req.text();
  return proxyToApi(
    `/work-orders/${encodeURIComponent(id)}/checklist/${encodeURIComponent(itemId)}`,
    {
      method: 'PATCH',
      body,
    },
  );
}
