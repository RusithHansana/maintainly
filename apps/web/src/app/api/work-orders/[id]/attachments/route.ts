import { proxyMultipartToApi } from '@/lib/bff/proxy-binary-to-api';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const formData = await req.formData();
  return proxyMultipartToApi(
    `/work-orders/${encodeURIComponent(id)}/attachments`,
    formData,
  );
}
