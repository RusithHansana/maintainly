import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../../../shared/domain/errors';

export class InvalidCredentialsError extends UnauthorizedError {
  constructor() {
    super('Incorrect email or password.', 'INVALID_CREDENTIALS');
  }
}

export class InvalidSessionError extends UnauthorizedError {
  constructor() {
    super('Session is invalid or expired. Please sign in again.', 'INVALID_SESSION');
  }
}

export class DuplicateEmailError extends ConflictError {
  constructor(email: string) {
    super(`A user with email "${email}" already exists.`, 'DUPLICATE_EMAIL');
  }
}

export class UserNotFoundError extends NotFoundError {
  constructor(id: string) {
    super(`User "${id}" was not found.`, 'USER_NOT_FOUND');
  }
}

export class SelfActionForbiddenError extends ForbiddenError {
  constructor(message: string) {
    super(message, 'SELF_ACTION_FORBIDDEN');
  }
}
