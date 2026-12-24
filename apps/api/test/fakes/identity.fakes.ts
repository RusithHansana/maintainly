import { createHash } from 'node:crypto';
import { Clock } from '../../src/shared/domain/clock.port';
import { PasswordHasher } from '../../src/modules/identity/application/ports/password-hasher';
import { RefreshTokenRepository } from '../../src/modules/identity/application/ports/refresh-token.repository';
import {
  TokenService,
  type AccessTokenClaims,
} from '../../src/modules/identity/application/ports/token-service';
import { UnitOfWork } from '../../src/modules/identity/application/ports/unit-of-work';
import { UserRepository } from '../../src/modules/identity/application/ports/user.repository';
import type { RefreshToken } from '../../src/modules/identity/domain/refresh-token';
import type { User } from '../../src/modules/identity/domain/user';

export class FakeClock extends Clock {
  constructor(public current: Date = new Date('2026-12-24T12:00:00.000Z')) {
    super();
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  advanceMs(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

export class InMemoryUserRepository extends UserRepository {
  readonly items = new Map<string, User>();

  async findByEmail(email: string): Promise<User | null> {
    for (const user of this.items.values()) {
      if (user.email === email) return user;
    }
    return null;
  }

  async findById(id: string): Promise<User | null> {
    return this.items.get(id) ?? null;
  }

  async list(): Promise<User[]> {
    return [...this.items.values()];
  }

  async save(user: User): Promise<User> {
    this.items.set(user.id, user);
    return user;
  }
}

export class InMemoryRefreshTokenRepository extends RefreshTokenRepository {
  readonly items = new Map<string, RefreshToken>();
  revokeAllCalls = 0;

  async findByHash(tokenHash: string): Promise<RefreshToken | null> {
    for (const token of this.items.values()) {
      if (token.tokenHash === tokenHash) return token;
    }
    return null;
  }

  async save(token: RefreshToken): Promise<void> {
    this.items.set(token.id, token);
  }

  async revokeAllForUser(userId: string, at: Date): Promise<void> {
    this.revokeAllCalls += 1;
    for (const token of this.items.values()) {
      if (token.userId === userId && !token.isRevoked()) {
        token.revoke(at);
      }
    }
  }
}

export class FakePasswordHasher extends PasswordHasher {
  verifyCalls = 0;

  async hash(password: string): Promise<string> {
    return `hashed:${password}`;
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    this.verifyCalls += 1;
    return passwordHash === `hashed:${password}`;
  }
}

export class FakeTokenService extends TokenService {
  private counter = 0;

  async signAccessToken(claims: AccessTokenClaims): Promise<string> {
    return `access:${claims.sub}:${claims.role}:${++this.counter}`;
  }

  generateRefreshToken(): string {
    return `raw-refresh-${++this.counter}`;
  }

  hashRefreshToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  refreshTokenTtlDays(): number {
    return 7;
  }
}

export class FakeUnitOfWork extends UnitOfWork {
  runCalls = 0;

  async run<T>(fn: () => Promise<T>): Promise<T> {
    this.runCalls += 1;
    return fn();
  }
}
