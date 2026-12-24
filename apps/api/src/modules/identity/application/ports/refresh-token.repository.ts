import type { RefreshToken } from '../../domain/refresh-token';

export abstract class RefreshTokenRepository {
  abstract findByHash(tokenHash: string): Promise<RefreshToken | null>;
  abstract save(token: RefreshToken): Promise<void>;
  abstract revokeAllForUser(userId: string, at: Date): Promise<void>;
}
