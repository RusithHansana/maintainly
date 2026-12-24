import type { Role } from '@maintainly/contracts/enums';

export interface AuthenticatedUser {
  userId: string;
  role: Role;
}
