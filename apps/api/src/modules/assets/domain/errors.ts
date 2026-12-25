import { ConflictError, NotFoundError } from '../../../shared/domain/errors';

export class AssetNotFoundError extends NotFoundError {
  constructor(id: string) {
    super(`Asset "${id}" was not found.`, 'ASSET_NOT_FOUND');
  }
}

export class AssetTypeNotFoundError extends NotFoundError {
  constructor(id: string) {
    super(`Asset type "${id}" was not found.`, 'ASSET_TYPE_NOT_FOUND');
  }
}

export class DuplicateAssetSerialError extends ConflictError {
  constructor(serialNumber: string) {
    super(
      `An asset with serial number "${serialNumber}" already exists.`,
      'DUPLICATE_ASSET_SERIAL',
    );
  }
}

export class DuplicateAssetTypeNameError extends ConflictError {
  constructor(name: string) {
    super(`An asset type named "${name}" already exists.`, 'DUPLICATE_ASSET_TYPE_NAME');
  }
}

export class DuplicateCategoryNameError extends ConflictError {
  constructor(name: string) {
    super(`A category named "${name}" already exists.`, 'DUPLICATE_CATEGORY_NAME');
  }
}
