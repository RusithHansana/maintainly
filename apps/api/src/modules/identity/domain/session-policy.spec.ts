import { Role } from '@maintainly/contracts/enums';
import { RefreshToken } from './refresh-token';
import { decideRefresh } from './session-policy';
import { User } from './user';

describe('decideRefresh', () => {
  const now = new Date('2026-12-24T12:00:00.000Z');
  const future = new Date('2026-12-31T12:00:00.000Z');
  const past = new Date('2026-12-20T12:00:00.000Z');

  function makeUser(active = true): User {
    return new User({
      id: 'user-1',
      email: 'user@maintainly.local',
      name: 'User',
      role: Role.REQUESTER,
      active,
      passwordHash: 'hash',
    });
  }

  it('returns rotate for valid unrevoked unexpired token and active user', () => {
    const token = new RefreshToken({
      id: 't1',
      userId: 'user-1',
      tokenHash: 'h1',
      expiresAt: future,
      revokedAt: null,
    });
    expect(decideRefresh(token, makeUser(true), now)).toBe('rotate');
  });

  it('returns reuse_detected when token is already revoked', () => {
    const token = new RefreshToken({
      id: 't1',
      userId: 'user-1',
      tokenHash: 'h1',
      expiresAt: future,
      revokedAt: past,
    });
    expect(decideRefresh(token, makeUser(true), now)).toBe('reuse_detected');
  });

  it('returns expired when token is past expiresAt', () => {
    const token = new RefreshToken({
      id: 't1',
      userId: 'user-1',
      tokenHash: 'h1',
      expiresAt: past,
      revokedAt: null,
    });
    expect(decideRefresh(token, makeUser(true), now)).toBe('expired');
  });

  it('returns user_inactive when user is missing or deactivated', () => {
    const token = new RefreshToken({
      id: 't1',
      userId: 'user-1',
      tokenHash: 'h1',
      expiresAt: future,
      revokedAt: null,
    });
    expect(decideRefresh(token, null, now)).toBe('user_inactive');
    expect(decideRefresh(token, makeUser(false), now)).toBe('user_inactive');
  });
});
