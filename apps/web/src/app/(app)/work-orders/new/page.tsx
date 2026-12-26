import { Role } from '@maintainly/contracts/enums';
import { ForbiddenNotice } from '@/components/shell/forbidden-notice';
import { NewWorkOrderForm } from '@/components/work-orders/new-work-order-form';
import { getSessionUser } from '@/lib/bff/get-session-user';

export const instant = false;

export default async function NewWorkOrderPage() {
  const user = await getSessionUser('/work-orders/new');
  if (user.role === Role.TECHNICIAN) {
    return <ForbiddenNotice backHref="/work-orders" />;
  }
  return <NewWorkOrderForm />;
}
