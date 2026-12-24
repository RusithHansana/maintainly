import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/app-shell';
import { getSessionUser } from '@/lib/bff/get-session-user';

export const instant = false;

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser('/work-orders');
  return <AppShell user={user}>{children}</AppShell>;
}
