import { Injectable } from '@nestjs/common';
import { Prisma, type Location as PrismaLocation } from '../../../generated/prisma/client';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import { LocationRepository } from '../application/ports/location.repository';
import {
  DuplicateLocationCodeError,
  type LocationDependencies,
} from '../domain/errors';
import { Location } from '../domain/location';

function toDomain(row: PrismaLocation): Location {
  return new Location({
    id: row.id,
    parentId: row.parentId,
    type: row.type,
    name: row.name,
    code: row.code,
  });
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

@Injectable()
export class PrismaLocationRepository extends LocationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findById(id: string): Promise<Location | null> {
    const row = await this.prisma.location.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async findByCode(code: string): Promise<Location | null> {
    const row = await this.prisma.location.findUnique({ where: { code } });
    return row ? toDomain(row) : null;
  }

  async listAll(): Promise<Location[]> {
    const rows = await this.prisma.location.findMany({
      orderBy: [{ name: 'asc' }],
    });
    return rows.map(toDomain);
  }

  async save(location: Location): Promise<Location> {
    try {
      const row = await this.prisma.location.upsert({
        where: { id: location.id },
        update: {
          name: location.name,
          code: location.code,
        },
        create: {
          id: location.id,
          parentId: location.parentId,
          type: location.type,
          name: location.name,
          code: location.code,
        },
      });
      return toDomain(row);
    } catch (err) {
      if (isUniqueConstraintError(err) && location.code) {
        throw new DuplicateLocationCodeError(location.code);
      }
      throw err;
    }
  }

  async delete(id: string): Promise<void> {
    await this.prisma.location.delete({ where: { id } });
  }

  async countDependencies(id: string): Promise<LocationDependencies> {
    const [children, assets, workOrders] = await Promise.all([
      this.prisma.location.count({ where: { parentId: id } }),
      this.prisma.asset.count({ where: { locationId: id } }),
      this.prisma.workOrder.count({ where: { locationId: id } }),
    ]);
    return { children, assets, workOrders };
  }
}
