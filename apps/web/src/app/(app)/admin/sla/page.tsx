import { Role } from '@maintainly/contracts/enums';
import { ForbiddenNotice } from '@/components/shell/forbidden-notice';
import { SlaSettingsView } from '@/components/sla/sla-settings-view';
import { getSessionUser } from '@/lib/bff/get-session-user';

export default async function AdminSlaPage() {
  const user = await getSessionUser('/admin/sla');
  if (user.role !== Role.ADMIN && user.role !== Role.MANAGER) {
    return <ForbiddenNotice />;
  }
  return <SlaSettingsView role={user.role} />;
}
