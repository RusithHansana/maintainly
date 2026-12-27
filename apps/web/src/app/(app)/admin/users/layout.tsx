import { Role } from '@maintainly/contracts/enums';
import type { ReactNode } from 'react';
import { ForbiddenNotice } from '@/components/shell/forbidden-notice';
import { getSessionUser } from '@/lib/bff/get-session-user';

export default async function AdminUsersLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser('/admin/users');
  if (user.role !== Role.ADMIN) {
    return <ForbiddenNotice />;
  }
  return <>{children}</>;
}
