import { WorkOrderDetail } from '@/components/work-orders/work-order-detail';
import { getSessionUser } from '@/lib/bff/get-session-user';

export const instant = false;

export default async function WorkOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getSessionUser(`/work-orders/${encodeURIComponent(id)}`);
  return <WorkOrderDetail workOrderId={id} userId={user.id} role={user.role} />;
}
