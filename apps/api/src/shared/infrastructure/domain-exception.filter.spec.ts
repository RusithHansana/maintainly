import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../domain/errors';
import { DomainExceptionFilter } from './domain-exception.filter';

function makeHost() {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('DomainExceptionFilter', () => {
  const filter = new DomainExceptionFilter();

  it.each([
    [new NotFoundError('missing', 'NOT_FOUND'), 404, 'Not Found'],
    [new ConflictError('dup', 'CONFLICT'), 409, 'Conflict'],
    [new UnauthorizedError('bad auth', 'UNAUTHORIZED'), 401, 'Unauthorized'],
    [new ForbiddenError('no access', 'FORBIDDEN'), 403, 'Forbidden'],
    [new ValidationError('invalid', 'VALIDATION'), 400, 'Bad Request'],
  ])('maps %s to HTTP %d', (error, expectedStatus, expectedLabel) => {
    const { host, status, json } = makeHost();

    filter.catch(error, host);

    expect(status).toHaveBeenCalledWith(expectedStatus);
    expect(json).toHaveBeenCalledWith({
      statusCode: expectedStatus,
      error: expectedLabel,
      message: error.message,
      code: error.code,
    });
  });

  it('passes through HttpException status and payload', () => {
    const { host, status, json } = makeHost();

    filter.catch(new HttpException({ message: 'Bad body' }, HttpStatus.BAD_REQUEST), host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({ message: 'Bad body' });
  });

  it('masks unknown errors as generic 500 with no stack trace', () => {
    const { host, status, json } = makeHost();

    filter.catch(new Error('secret db failure'), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'An unexpected error occurred',
      code: 'INTERNAL_ERROR',
    });
  });
});
