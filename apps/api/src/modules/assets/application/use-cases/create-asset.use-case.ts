import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { AssetStatus } from '@maintainly/contracts/enums';
import { Clock } from '../../../../shared/domain/clock.port';
import { LocationRepository } from '../../../locations/application/ports/location.repository';
import { LocationNotFoundError } from '../../../locations/domain/errors';
import { Asset, normalizeSerialNumber, type AssetReadModel } from '../../domain/asset';
import {
  AssetTypeNotFoundError,
  DuplicateAssetSerialError,
} from '../../domain/errors';
import { AssetTypeRepository } from '../ports/asset-type.repository';
import { AssetRepository } from '../ports/asset.repository';

@Injectable()
export class CreateAssetUseCase {
  constructor(
    private readonly assets: AssetRepository,
    private readonly assetTypes: AssetTypeRepository,
    private readonly locations: LocationRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    name: string;
    assetTypeId: string;
    locationId: string;
    serialNumber?: string | null;
    installDate?: string | null;
    status?: AssetStatus;
  }): Promise<AssetReadModel> {
    const [assetType, location] = await Promise.all([
      this.assetTypes.findById(input.assetTypeId),
      this.locations.findById(input.locationId),
    ]);
    if (!assetType) {
      throw new AssetTypeNotFoundError(input.assetTypeId);
    }
    if (!location) {
      throw new LocationNotFoundError(input.locationId);
    }

    const serialNumber = normalizeSerialNumber(input.serialNumber);
    if (serialNumber !== null) {
      const existing = await this.assets.findBySerialNumber(serialNumber);
      if (existing) {
        throw new DuplicateAssetSerialError(serialNumber);
      }
    }

    const now = this.clock.now();
    const asset = new Asset({
      id: randomUUID(),
      name: input.name,
      assetTypeId: input.assetTypeId,
      locationId: input.locationId,
      serialNumber,
      installDate: input.installDate ?? null,
      status: input.status,
      createdAt: now,
      updatedAt: now,
    });

    return this.assets.save(asset);
  }
}
