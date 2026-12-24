import { Role } from '@maintainly/contracts/enums';

export function landingPath(role: Role): string {
  if (role === Role.MANAGER || role === Role.ADMIN) {
    return '/dashboard';
  }
  return '/work-orders';
}
