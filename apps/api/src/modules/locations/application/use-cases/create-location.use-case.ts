import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { LocationType } from '@maintainly/contracts/enums';
import {
  DuplicateLocationCodeError,
  LocationNotFoundError,
} from '../../domain/errors';
import {
  Location,
  normalizeLocationCode,
  type LocationSnapshot,
} from '../../domain/location';
import { assertValidParentType } from '../../domain/location-hierarchy';
import { LocationRepository } from '../ports/location.repository';

@Injectable()
export class CreateLocationUseCase {
  constructor(private readonly locations: LocationRepository) {}

  async execute(input: {
    parentId?: string | null;
    type: LocationType;
    name: string;
    code?: string | null;
  }): Promise<LocationSnapshot> {
    const parentId = input.parentId ?? null;
    let parentType: LocationType | null = null;

    if (parentId !== null) {
      const parent = await this.locations.findById(parentId);
      if (!parent) {
        throw new LocationNotFoundError(parentId);
      }
      parentType = parent.type;
    }

    assertValidParentType(input.type, parentType);

    const code = normalizeLocationCode(input.code);
    if (code !== null) {
      const existing = await this.locations.findByCode(code);
      if (existing) {
        throw new DuplicateLocationCodeError(code);
      }
    }

    const location = new Location({
      id: randomUUID(),
      parentId,
      type: input.type,
      name: input.name,
      code,
    });

    const saved = await this.locations.save(location);
    return saved.toSnapshot();
  }
}
