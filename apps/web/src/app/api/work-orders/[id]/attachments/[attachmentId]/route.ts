import { proxyBinaryDownloadFromApi } from '@/lib/bff/proxy-binary-to-api';
import { proxyToApi } from '@/lib/bff/proxy-to-api';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string; attachmentId: string }> },
) {
  const { id, attachmentId } = await context.params;
  return proxyBinaryDownloadFromApi(
    `/work-orders/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`,
  );
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string; attachmentId: string }> },
) {
  const { id, attachmentId } = await context.params;
  return proxyToApi(
    `/work-orders/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`,
    { method: 'DELETE' },
  );
}
