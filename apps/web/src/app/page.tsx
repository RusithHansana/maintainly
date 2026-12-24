import { redirect } from 'next/navigation';
import { landingPath } from '@/lib/auth/landing';
import { getSessionUser } from '@/lib/bff/get-session-user';

export const instant = false;

export default async function HomePage() {
  const user = await getSessionUser('/');
  redirect(landingPath(user.role));
}
