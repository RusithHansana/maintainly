import type { Role } from '@maintainly/contracts/enums';

export interface AccessTokenClaims {
  sub: string;
  role: Role;
}

export abstract class TokenService {
  abstract signAccessToken(claims: AccessTokenClaims): Promise<string>;
  abstract generateRefreshToken(): string;
  abstract hashRefreshToken(raw: string): string;
  abstract refreshTokenTtlDays(): number;
}
