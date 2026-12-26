import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import { CategoryRepository } from '../application/ports/category.repository';
import { Category } from '../domain/asset';
import { DuplicateCategoryNameError } from '../domain/errors';

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

@Injectable()
export class PrismaCategoryRepository extends CategoryRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findById(id: string): Promise<Category | null> {
    const row = await this.prisma.category.findUnique({ where: { id } });
    return row ? new Category(row) : null;
  }

  async findByName(name: string): Promise<Category | null> {
    const row = await this.prisma.category.findUnique({ where: { name } });
    return row ? new Category(row) : null;
  }

  async listAll(): Promise<Category[]> {
    const rows = await this.prisma.category.findMany({ orderBy: { name: 'asc' } });
    return rows.map((row) => new Category(row));
  }

  async save(category: Category): Promise<Category> {
    try {
      const row = await this.prisma.category.create({
        data: { id: category.id, name: category.name },
      });
      return new Category(row);
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new DuplicateCategoryNameError(category.name);
      }
      throw err;
    }
  }
}
