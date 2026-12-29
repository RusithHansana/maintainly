import { WorkOrdersQueue } from '@/components/work-orders/work-orders-queue';
import { getSessionUser } from '@/lib/bff/get-session-user';

export const instant = false;

export default async function WorkOrdersPage() {
  const user = await getSessionUser('/work-orders');
  return <WorkOrdersQueue role={user.role} />;
}
