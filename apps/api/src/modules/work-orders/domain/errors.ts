import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../../shared/domain/errors';

export class AssetRetiredError extends ConflictError {
  constructor() {
    super('Retired assets cannot receive new work orders.', 'ASSET_RETIRED');
  }
}

export class VersionConflictError extends ConflictError {
  constructor() {
    super(
      'This work order was updated by someone else. Reload to get the latest version.',
      'VERSION_CONFLICT',
    );
  }
}

export class InvalidWorkOrderTransitionError extends ConflictError {
  constructor(message: string) {
    super(message, 'INVALID_TRANSITION');
  }
}

export class WorkOrderNotFoundError extends NotFoundError {
  constructor(id: string) {
    super(`Work order ${id} not found.`, 'WORK_ORDER_NOT_FOUND');
  }
}

export class WorkOrderForbiddenError extends ForbiddenError {
  constructor(message = 'You do not have access to this work order.') {
    super(message, 'FORBIDDEN');
  }
}

export class WorkOrderValidationError extends ValidationError {
  constructor(message: string, code = 'VALIDATION_ERROR') {
    super(message, code);
  }
}

export class ChecklistIncompleteError extends ConflictError {
  constructor(
    message = 'Complete all required checklist items before marking this work order complete.',
  ) {
    super(message, 'CHECKLIST_INCOMPLETE');
  }
}

export class ChecklistItemNotFoundError extends NotFoundError {
  constructor(itemId: string) {
    super(`Checklist item ${itemId} not found.`, 'CHECKLIST_ITEM_NOT_FOUND');
  }
}
