import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AssetType } from '../../domain/asset';
import { DuplicateAssetTypeNameError } from '../../domain/errors';
import { AssetTypeRepository } from '../ports/asset-type.repository';

@Injectable()
export class CreateAssetTypeUseCase {
  constructor(private readonly assetTypes: AssetTypeRepository) {}

  async execute(input: { name: string }) {
    const name = input.name.trim();
    const existing = await this.assetTypes.findByName(name);
    if (existing) {
      throw new DuplicateAssetTypeNameError(name);
    }

    const saved = await this.assetTypes.save(new AssetType({ id: randomUUID(), name }));
    return saved.toSnapshot();
  }
}
