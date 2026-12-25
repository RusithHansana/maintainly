import { Injectable } from '@nestjs/common';
import { buildLocationTree, type LocationTreeNode } from '../../domain/location-hierarchy';
import { LocationRepository } from '../ports/location.repository';

@Injectable()
export class GetLocationTreeUseCase {
  constructor(private readonly locations: LocationRepository) {}

  async execute(): Promise<LocationTreeNode[]> {
    const all = await this.locations.listAll();
    return buildLocationTree(all);
  }
}
