import type { RefreshToken } from './refresh-token';
import type { User } from './user';

export type RefreshDecision = 'rotate' | 'reuse_detected' | 'expired' | 'user_inactive';

export function decideRefresh(token: RefreshToken, user: User | null, now: Date): RefreshDecision {
  if (token.isRevoked()) return 'reuse_detected';
  if (token.isExpired(now)) return 'expired';
  if (!user || !user.active) return 'user_inactive';
  return 'rotate';
}
