import { Injectable } from '@nestjs/common';
import {
  DuplicateLocationCodeError,
  LocationNotFoundError,
} from '../../domain/errors';
import {
  normalizeLocationCode,
  type LocationSnapshot,
} from '../../domain/location';
import { LocationRepository } from '../ports/location.repository';

@Injectable()
export class UpdateLocationUseCase {
  constructor(private readonly locations: LocationRepository) {}

  async execute(input: {
    id: string;
    name?: string;
    code?: string | null;
  }): Promise<LocationSnapshot> {
    const location = await this.locations.findById(input.id);
    if (!location) {
      throw new LocationNotFoundError(input.id);
    }

    if (input.code !== undefined) {
      const nextCode = normalizeLocationCode(input.code);
      if (nextCode !== null && nextCode !== location.code) {
        const existing = await this.locations.findByCode(nextCode);
        if (existing && existing.id !== location.id) {
          throw new DuplicateLocationCodeError(nextCode);
        }
      }
    }

    location.update({ name: input.name, code: input.code });
    const saved = await this.locations.save(location);
    return saved.toSnapshot();
  }
}
