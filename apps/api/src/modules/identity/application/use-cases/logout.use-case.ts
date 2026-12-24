import { Injectable } from '@nestjs/common';
import { Clock } from '../../../../shared/domain/clock.port';
import { RefreshTokenRepository } from '../ports/refresh-token.repository';
import { TokenService } from '../ports/token-service';

@Injectable()
export class LogoutUseCase {
  constructor(
    private readonly tokens: RefreshTokenRepository,
    private readonly tokenService: TokenService,
    private readonly clock: Clock,
  ) {}

  async execute(input: { refreshToken: string }): Promise<void> {
    const tokenHash = this.tokenService.hashRefreshToken(input.refreshToken);
    const token = await this.tokens.findByHash(tokenHash);
    if (!token || token.isRevoked()) {
      return;
    }

    token.revoke(this.clock.now());
    await this.tokens.save(token);
  }
}
