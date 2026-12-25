import type { AssetType } from '../../domain/asset';

export abstract class AssetTypeRepository {
  abstract findById(id: string): Promise<AssetType | null>;
  abstract findByName(name: string): Promise<AssetType | null>;
  abstract listAll(): Promise<AssetType[]>;
  abstract save(assetType: AssetType): Promise<AssetType>;
}
