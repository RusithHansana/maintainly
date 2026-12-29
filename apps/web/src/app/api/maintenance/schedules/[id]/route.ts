import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyToApi(`/maintenance/schedules/${encodeURIComponent(id)}`);
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = await req.text();
  return proxyToApi(`/maintenance/schedules/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyToApi(`/maintenance/schedules/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
