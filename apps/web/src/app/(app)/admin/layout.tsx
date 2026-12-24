import { Role } from '@maintainly/contracts/enums';
import type { ReactNode } from 'react';
import { ForbiddenNotice } from '@/components/shell/forbidden-notice';
import { getSessionUser } from '@/lib/bff/get-session-user';

export const instant = false;

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser('/admin/users');
  if (user.role !== Role.ADMIN) {
    return <ForbiddenNotice />;
  }
  return <>{children}</>;
}
