import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Env } from '../../../shared/infrastructure/env';
import { TokenService, type AccessTokenClaims } from '../application/ports/token-service';

@Injectable()
export class JwtTokenService extends TokenService {
  private readonly ttlDays: number;

  constructor(
    private readonly jwt: JwtService,
    config: ConfigService<Env, true>,
  ) {
    super();
    this.ttlDays = config.get('REFRESH_TTL_DAYS', { infer: true });
  }

  signAccessToken(claims: AccessTokenClaims): Promise<string> {
    return this.jwt.signAsync(claims);
  }

  generateRefreshToken(): string {
    return randomBytes(32).toString('base64url');
  }

  hashRefreshToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  refreshTokenTtlDays(): number {
    return this.ttlDays;
  }
}
