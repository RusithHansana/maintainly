import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import { AssetTypeRepository } from '../application/ports/asset-type.repository';
import { AssetType } from '../domain/asset';
import { DuplicateAssetTypeNameError } from '../domain/errors';

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

@Injectable()
export class PrismaAssetTypeRepository extends AssetTypeRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findById(id: string): Promise<AssetType | null> {
    const row = await this.prisma.assetType.findUnique({ where: { id } });
    return row ? new AssetType(row) : null;
  }

  async findByName(name: string): Promise<AssetType | null> {
    const row = await this.prisma.assetType.findUnique({ where: { name } });
    return row ? new AssetType(row) : null;
  }

  async listAll(): Promise<AssetType[]> {
    const rows = await this.prisma.assetType.findMany({ orderBy: { name: 'asc' } });
    return rows.map((row) => new AssetType(row));
  }

  async save(assetType: AssetType): Promise<AssetType> {
    try {
      const row = await this.prisma.assetType.create({
        data: { id: assetType.id, name: assetType.name },
      });
      return new AssetType(row);
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new DuplicateAssetTypeNameError(assetType.name);
      }
      throw err;
    }
  }
}
