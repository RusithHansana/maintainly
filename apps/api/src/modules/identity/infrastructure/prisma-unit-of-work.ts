import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import { UnitOfWork } from '../application/ports/unit-of-work';

@Injectable()
export class PrismaUnitOfWork extends UnitOfWork {
  private readonly als = new AsyncLocalStorage<Prisma.TransactionClient>();

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  get client(): Prisma.TransactionClient | PrismaService {
    return this.als.getStore() ?? this.prisma;
  }

  run<T>(fn: () => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => this.als.run(tx, fn));
  }
}
