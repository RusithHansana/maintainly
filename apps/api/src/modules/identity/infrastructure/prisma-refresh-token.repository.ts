import { Injectable } from '@nestjs/common';
import type { RefreshToken as PrismaRefreshToken } from '../../../generated/prisma/client';
import { RefreshTokenRepository } from '../application/ports/refresh-token.repository';
import { RefreshToken } from '../domain/refresh-token';
import { PrismaUnitOfWork } from './prisma-unit-of-work';

function toDomain(row: PrismaRefreshToken): RefreshToken {
  return new RefreshToken({
    id: row.id,
    userId: row.userId,
    tokenHash: row.tokenHash,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
  });
}

@Injectable()
export class PrismaRefreshTokenRepository extends RefreshTokenRepository {
  constructor(private readonly uow: PrismaUnitOfWork) {
    super();
  }

  async findByHash(tokenHash: string): Promise<RefreshToken | null> {
    const row = await this.uow.client.refreshToken.findUnique({ where: { tokenHash } });
    return row ? toDomain(row) : null;
  }

  async save(token: RefreshToken): Promise<void> {
    await this.uow.client.refreshToken.upsert({
      where: { id: token.id },
      update: {
        revokedAt: token.revokedAt,
      },
      create: {
        id: token.id,
        userId: token.userId,
        tokenHash: token.tokenHash,
        expiresAt: token.expiresAt,
        revokedAt: token.revokedAt,
      },
    });
  }

  async revokeAllForUser(userId: string, at: Date): Promise<void> {
    await this.uow.client.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: at },
    });
  }
}
