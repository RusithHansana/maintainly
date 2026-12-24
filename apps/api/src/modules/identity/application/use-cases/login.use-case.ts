import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Clock } from '../../../../shared/domain/clock.port';
import { InvalidCredentialsError } from '../../domain/errors';
import { RefreshToken } from '../../domain/refresh-token';
import { normalizeEmail, type PublicUser } from '../../domain/user';
import { PasswordHasher } from '../ports/password-hasher';
import { RefreshTokenRepository } from '../ports/refresh-token.repository';
import { TokenService } from '../ports/token-service';
import { UserRepository } from '../ports/user.repository';

export interface AuthSessionResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class LoginUseCase {
  private dummyHashPromise: Promise<string> | null = null;

  constructor(
    private readonly users: UserRepository,
    private readonly tokens: RefreshTokenRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService,
    private readonly clock: Clock,
  ) {}

  async execute(input: { email: string; password: string }): Promise<AuthSessionResult> {
    const email = normalizeEmail(input.email);
    const user = await this.users.findByEmail(email);

    // Always run verify so response timing doesn't reveal whether the email exists.
    const hashToVerify = user ? user.passwordHash : await this.getDummyHash();
    const passwordMatches = await this.passwordHasher.verify(hashToVerify, input.password);

    if (!user || !passwordMatches || !user.canSignIn()) {
      throw new InvalidCredentialsError();
    }

    const now = this.clock.now();
    const rawRefreshToken = this.tokenService.generateRefreshToken();
    const refreshToken = new RefreshToken({
      id: randomUUID(),
      userId: user.id,
      tokenHash: this.tokenService.hashRefreshToken(rawRefreshToken),
      expiresAt: new Date(now.getTime() + this.tokenService.refreshTokenTtlDays() * MS_PER_DAY),
      revokedAt: null,
    });

    await this.tokens.save(refreshToken);
    const accessToken = await this.tokenService.signAccessToken({
      sub: user.id,
      role: user.role,
    });

    return {
      user: user.toPublic(),
      accessToken,
      refreshToken: rawRefreshToken,
    };
  }

  private getDummyHash(): Promise<string> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = this.passwordHasher.hash('maintainly-dummy-password-for-timing');
    }
    return this.dummyHashPromise;
  }
}
