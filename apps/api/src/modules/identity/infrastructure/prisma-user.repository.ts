import { Injectable } from '@nestjs/common';
import type { User as PrismaUser } from '../../../generated/prisma/client';
import { UserRepository } from '../application/ports/user.repository';
import { User } from '../domain/user';
import { PrismaUnitOfWork } from './prisma-unit-of-work';

function toDomain(row: PrismaUser): User {
  return new User({
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    active: row.active,
    passwordHash: row.passwordHash,
  });
}

@Injectable()
export class PrismaUserRepository extends UserRepository {
  constructor(private readonly uow: PrismaUnitOfWork) {
    super();
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.uow.client.user.findUnique({ where: { email } });
    return row ? toDomain(row) : null;
  }

  async findById(id: string): Promise<User | null> {
    const row = await this.uow.client.user.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async list(): Promise<User[]> {
    const rows = await this.uow.client.user.findMany({ orderBy: { createdAt: 'desc' } });
    return rows.map(toDomain);
  }

  async save(user: User): Promise<User> {
    const row = await this.uow.client.user.upsert({
      where: { id: user.id },
      update: {
        name: user.name,
        role: user.role,
        active: user.active,
      },
      create: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        active: user.active,
        passwordHash: user.passwordHash,
      },
    });
    return toDomain(row);
  }
}
