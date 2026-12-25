import { Injectable } from '@nestjs/common';
import { LocationNotFoundError } from '../../domain/errors';
import { assertCanDeleteLocation } from '../../domain/location-hierarchy';
import { LocationRepository } from '../ports/location.repository';

@Injectable()
export class DeleteLocationUseCase {
  constructor(private readonly locations: LocationRepository) {}

  async execute(id: string): Promise<void> {
    const location = await this.locations.findById(id);
    if (!location) {
      throw new LocationNotFoundError(id);
    }

    const deps = await this.locations.countDependencies(id);
    assertCanDeleteLocation(deps);

    await this.locations.delete(id);
  }
}
