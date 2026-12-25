import type { LocationType } from '@maintainly/contracts/enums';
import { ConflictError, NotFoundError } from '../../../shared/domain/errors';

export interface LocationDependencies {
  children: number;
  assets: number;
  workOrders: number;
}

export class InvalidLocationParentError extends ConflictError {
  constructor(type: LocationType, parentType: LocationType | null) {
    const got = parentType === null ? 'no parent' : parentType;
    super(
      `A ${type} cannot be created under ${got}. Expected hierarchy: SITE → BUILDING → FLOOR → ROOM.`,
      'INVALID_LOCATION_PARENT',
    );
  }
}

export class DuplicateLocationCodeError extends ConflictError {
  constructor(code: string) {
    super(`A location with code "${code}" already exists.`, 'DUPLICATE_LOCATION_CODE');
  }
}

export class LocationNotFoundError extends NotFoundError {
  constructor(id: string) {
    super(`Location "${id}" was not found.`, 'LOCATION_NOT_FOUND');
  }
}

export class LocationNotEmptyError extends ConflictError {
  constructor(deps: LocationDependencies) {
    const parts: string[] = [];
    if (deps.children > 0) parts.push(`${deps.children} child location(s)`);
    if (deps.assets > 0) parts.push(`${deps.assets} asset(s)`);
    if (deps.workOrders > 0) parts.push(`${deps.workOrders} work order(s)`);
    super(
      `Cannot delete location because it still has ${parts.join(', ')}.`,
      'LOCATION_NOT_EMPTY',
    );
  }
}
