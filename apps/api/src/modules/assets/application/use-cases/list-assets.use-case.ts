import { Injectable } from '@nestjs/common';
import type { AssetReadModel } from '../../domain/asset';
import { AssetRepository, type AssetFilter } from '../ports/asset.repository';

@Injectable()
export class ListAssetsUseCase {
  constructor(private readonly assets: AssetRepository) {}

  execute(filter: AssetFilter): Promise<AssetReadModel[]> {
    return this.assets.list(filter);
  }
}
