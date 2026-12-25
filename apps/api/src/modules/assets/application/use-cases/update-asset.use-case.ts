import { Injectable } from '@nestjs/common';
import type { AssetStatus } from '@maintainly/contracts/enums';
import { Clock } from '../../../../shared/domain/clock.port';
import { LocationRepository } from '../../../locations/application/ports/location.repository';
import { LocationNotFoundError } from '../../../locations/domain/errors';
import { normalizeSerialNumber, type AssetReadModel } from '../../domain/asset';
import {
  AssetNotFoundError,
  AssetTypeNotFoundError,
  DuplicateAssetSerialError,
} from '../../domain/errors';
import { AssetTypeRepository } from '../ports/asset-type.repository';
import { AssetRepository } from '../ports/asset.repository';

@Injectable()
export class UpdateAssetUseCase {
  constructor(
    private readonly assets: AssetRepository,
    private readonly assetTypes: AssetTypeRepository,
    private readonly locations: LocationRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    id: string;
    name?: string;
    assetTypeId?: string;
    locationId?: string;
    serialNumber?: string | null;
    installDate?: string | null;
    status?: AssetStatus;
  }): Promise<AssetReadModel> {
    const asset = await this.assets.findById(input.id);
    if (!asset) {
      throw new AssetNotFoundError(input.id);
    }

    if (input.assetTypeId !== undefined && input.assetTypeId !== asset.assetTypeId) {
      const assetType = await this.assetTypes.findById(input.assetTypeId);
      if (!assetType) {
        throw new AssetTypeNotFoundError(input.assetTypeId);
      }
    }

    if (input.locationId !== undefined && input.locationId !== asset.locationId) {
      const location = await this.locations.findById(input.locationId);
      if (!location) {
        throw new LocationNotFoundError(input.locationId);
      }
    }

    if (input.serialNumber !== undefined) {
      const nextSerial = normalizeSerialNumber(input.serialNumber);
      if (nextSerial !== null && nextSerial !== asset.serialNumber) {
        const existing = await this.assets.findBySerialNumber(nextSerial);
        if (existing && existing.id !== asset.id) {
          throw new DuplicateAssetSerialError(nextSerial);
        }
      }
    }

    asset.update(
      {
        name: input.name,
        assetTypeId: input.assetTypeId,
        locationId: input.locationId,
        serialNumber: input.serialNumber,
        installDate: input.installDate,
        status: input.status,
      },
      this.clock.now(),
    );

    return this.assets.save(asset);
  }
}
