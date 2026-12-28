import { Role } from '@maintainly/contracts/enums';
import { ForbiddenNotice } from '@/components/shell/forbidden-notice';
import { SchedulesWorkspace } from '@/components/schedules/schedules-workspace';
import { getSessionUser } from '@/lib/bff/get-session-user';

export default async function AdminSchedulesPage() {
  const user = await getSessionUser('/admin/schedules');
  if (user.role !== Role.ADMIN && user.role !== Role.MANAGER) {
    return <ForbiddenNotice />;
  }
  return <SchedulesWorkspace role={user.role} />;
}
