export type DomainErrorKind =
    | 'not_found'
    | 'conflict'
    | 'unauthorized'
    | 'forbidden'
    | 'validation';

/** Business-rule failures. Knows nothing about HTTP. */
export abstract class DomainError extends Error {
    abstract readonly kind: DomainErrorKind;

    constructor(
        message: string,
        /** Stable machine-readable code the frontend can switch on. */
        readonly code: string,
    ) {
        super(message);
        this.name = new.target.name;
    }
}

export class NotFoundError extends DomainError {
    readonly kind = 'not_found' as const;
}
export class ConflictError extends DomainError {
    readonly kind = 'conflict' as const;
}
export class UnauthorizedError extends DomainError {
    readonly kind = 'unauthorized' as const;
}
export class ForbiddenError extends DomainError {
    readonly kind = 'forbidden' as const;
}
export class ValidationError extends DomainError {
    readonly kind = 'validation' as const;
}

/** Infrastructure failures (S3, SMTP). Not business rules, so not DomainErrors. */
export abstract class AdapterError extends Error {
    constructor(message: string, options?: { cause?: unknown }) {
        super(message, options);
        this.name = new.target.name;
    }
}
export class StorageError extends AdapterError { }
export class EmailDeliveryError extends AdapterError { }