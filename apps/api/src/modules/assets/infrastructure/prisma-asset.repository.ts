import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type Asset as PrismaAsset,
  type LocationType,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import { AssetRepository, type AssetFilter } from '../application/ports/asset.repository';
import { Asset, type AssetReadModel } from '../domain/asset';
import { DuplicateAssetSerialError } from '../domain/errors';

function dateToIsoDay(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function isoDayToDate(value: string | null): Date | null {
  return value ? new Date(`${value}T00:00:00.000Z`) : null;
}

function toDomain(row: PrismaAsset): Asset {
  return new Asset({
    id: row.id,
    name: row.name,
    assetTypeId: row.assetTypeId,
    locationId: row.locationId,
    serialNumber: row.serialNumber,
    installDate: dateToIsoDay(row.installDate),
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

function toReadModel(
  row: PrismaAsset & {
    assetType: { name: string };
    location: { name: string; type: LocationType };
  },
): AssetReadModel {
  return {
    id: row.id,
    name: row.name,
    assetTypeId: row.assetTypeId,
    assetTypeName: row.assetType.name,
    locationId: row.locationId,
    locationName: row.location.name,
    locationType: row.location.type,
    serialNumber: row.serialNumber,
    installDate: dateToIsoDay(row.installDate),
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

@Injectable()
export class PrismaAssetRepository extends AssetRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findById(id: string): Promise<Asset | null> {
    const row = await this.prisma.asset.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async findBySerialNumber(serialNumber: string): Promise<Asset | null> {
    const row = await this.prisma.asset.findUnique({ where: { serialNumber } });
    return row ? toDomain(row) : null;
  }

  async list(filter: AssetFilter): Promise<AssetReadModel[]> {
    const where: Prisma.AssetWhereInput = {};
    if (filter.locationId) {
      where.locationId = filter.locationId;
    }
    if (filter.status) {
      where.status = filter.status;
    }
    if (filter.search && filter.search.trim().length > 0) {
      const q = filter.search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { serialNumber: { contains: q, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.asset.findMany({
      where,
      include: {
        assetType: { select: { name: true } },
        location: { select: { name: true, type: true } },
      },
      orderBy: [{ name: 'asc' }],
    });
    return rows.map(toReadModel);
  }

  async save(asset: Asset): Promise<AssetReadModel> {
    try {
      const row = await this.prisma.asset.upsert({
        where: { id: asset.id },
        update: {
          name: asset.name,
          assetTypeId: asset.assetTypeId,
          locationId: asset.locationId,
          serialNumber: asset.serialNumber,
          installDate: isoDayToDate(asset.installDate),
          status: asset.status,
          updatedAt: asset.updatedAt,
        },
        create: {
          id: asset.id,
          name: asset.name,
          assetTypeId: asset.assetTypeId,
          locationId: asset.locationId,
          serialNumber: asset.serialNumber,
          installDate: isoDayToDate(asset.installDate),
          status: asset.status,
          createdAt: asset.createdAt,
          updatedAt: asset.updatedAt,
        },
        include: {
          assetType: { select: { name: true } },
          location: { select: { name: true, type: true } },
        },
      });
      return toReadModel(row);
    } catch (err) {
      if (isUniqueConstraintError(err) && asset.serialNumber) {
        throw new DuplicateAssetSerialError(asset.serialNumber);
      }
      throw err;
    }
  }
}
