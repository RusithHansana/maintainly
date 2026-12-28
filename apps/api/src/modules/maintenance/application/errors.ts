import { ConflictError, NotFoundError } from '../../../shared/domain/errors';

export class ScheduleNotFoundError extends NotFoundError {
  constructor(id: string) {
    super(`Maintenance schedule ${id} not found.`, 'SCHEDULE_NOT_FOUND');
  }
}

export class AssetNotFoundError extends NotFoundError {
  constructor(id: string) {
    super(`Asset ${id} not found.`, 'ASSET_NOT_FOUND');
  }
}

export class AssetRetiredError extends ConflictError {
  constructor() {
    super(
      'Retired assets cannot be assigned to a new maintenance schedule.',
      'ASSET_RETIRED',
    );
  }
}
