import type { AssetStatus } from '@maintainly/contracts/enums';
import type { Asset, AssetReadModel } from '../../domain/asset';

export interface AssetFilter {
  locationId?: string;
  status?: AssetStatus;
  search?: string;
}

export abstract class AssetRepository {
  abstract findById(id: string): Promise<Asset | null>;
  abstract findBySerialNumber(serialNumber: string): Promise<Asset | null>;
  abstract list(filter: AssetFilter): Promise<AssetReadModel[]>;
  abstract save(asset: Asset): Promise<AssetReadModel>;
}
