import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Clock } from '../../../../shared/domain/clock.port';
import { InvalidSessionError } from '../../domain/errors';
import { RefreshToken } from '../../domain/refresh-token';
import { decideRefresh } from '../../domain/session-policy';
import { RefreshTokenRepository } from '../ports/refresh-token.repository';
import { TokenService } from '../ports/token-service';
import { UnitOfWork } from '../ports/unit-of-work';
import { UserRepository } from '../ports/user.repository';
import type { AuthSessionResult } from './login.use-case';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class RefreshSessionUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly tokens: RefreshTokenRepository,
    private readonly tokenService: TokenService,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(input: { refreshToken: string }): Promise<AuthSessionResult> {
    const tokenHash = this.tokenService.hashRefreshToken(input.refreshToken);
    const token = await this.tokens.findByHash(tokenHash);
    if (!token) {
      throw new InvalidSessionError();
    }

    const user = await this.users.findById(token.userId);
    const now = this.clock.now();

    switch (decideRefresh(token, user, now)) {
      case 'reuse_detected':
        // Commit revocation outside the unit of work so throwing doesn't roll it back.
        await this.tokens.revokeAllForUser(token.userId, now);
        throw new InvalidSessionError();
      case 'expired':
      case 'user_inactive':
        throw new InvalidSessionError();
      case 'rotate':
        return this.uow.run(async () => {
          const activeUser = user!;
          token.revoke(now);
          await this.tokens.save(token);

          const rawNextRefresh = this.tokenService.generateRefreshToken();
          const nextRefresh = new RefreshToken({
            id: randomUUID(),
            userId: activeUser.id,
            tokenHash: this.tokenService.hashRefreshToken(rawNextRefresh),
            expiresAt: new Date(
              now.getTime() + this.tokenService.refreshTokenTtlDays() * MS_PER_DAY,
            ),
            revokedAt: null,
          });
          await this.tokens.save(nextRefresh);

          const accessToken = await this.tokenService.signAccessToken({
            sub: activeUser.id,
            role: activeUser.role,
          });

          return {
            user: activeUser.toPublic(),
            accessToken,
            refreshToken: rawNextRefresh,
          };
        });
    }
  }
}
