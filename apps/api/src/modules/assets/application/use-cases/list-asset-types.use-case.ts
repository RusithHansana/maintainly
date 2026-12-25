import { Injectable } from '@nestjs/common';
import { AssetTypeRepository } from '../ports/asset-type.repository';

@Injectable()
export class ListAssetTypesUseCase {
  constructor(private readonly assetTypes: AssetTypeRepository) {}

  async execute() {
    const rows = await this.assetTypes.listAll();
    return rows.map((t) => t.toSnapshot());
  }
}
