import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.text();
  return proxyToApi(`/users/${id}`, { method: 'PATCH', body });
}
