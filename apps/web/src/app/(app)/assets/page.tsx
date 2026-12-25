import { Role } from '@maintainly/contracts/enums';
import { AssetsWorkspace } from '@/components/assets/assets-workspace';
import { ForbiddenNotice } from '@/components/shell/forbidden-notice';
import { getSessionUser } from '@/lib/bff/get-session-user';

export const instant = false;

export default async function AssetsPage() {
  const user = await getSessionUser('/assets');
  if (user.role !== Role.ADMIN && user.role !== Role.MANAGER) {
    return <ForbiddenNotice backHref="/work-orders" />;
  }

  return <AssetsWorkspace canEdit={user.role === Role.ADMIN} />;
}
