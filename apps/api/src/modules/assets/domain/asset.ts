import { AssetStatus, type LocationType } from '@maintainly/contracts/enums';

export interface AssetProps {
  id: string;
  name: string;
  assetTypeId: string;
  locationId: string;
  serialNumber: string | null;
  installDate: string | null; // YYYY-MM-DD
  status?: AssetStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface AssetReadModel {
  id: string;
  name: string;
  assetTypeId: string;
  assetTypeName: string;
  locationId: string;
  locationName: string;
  locationType: LocationType;
  serialNumber: string | null;
  installDate: string | null;
  status: AssetStatus;
  createdAt: string;
  updatedAt: string;
}

export function normalizeSerialNumber(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export class Asset {
  readonly id: string;
  private _name: string;
  private _assetTypeId: string;
  private _locationId: string;
  private _serialNumber: string | null;
  private _installDate: string | null;
  private _status: AssetStatus;
  readonly createdAt: Date;
  private _updatedAt: Date;

  constructor(props: AssetProps) {
    this.id = props.id;
    this._name = props.name.trim();
    this._assetTypeId = props.assetTypeId;
    this._locationId = props.locationId;
    this._serialNumber = normalizeSerialNumber(props.serialNumber);
    this._installDate = props.installDate;
    this._status = props.status ?? AssetStatus.ACTIVE;
    this.createdAt = props.createdAt;
    this._updatedAt = props.updatedAt;
  }

  get name(): string {
    return this._name;
  }
  get assetTypeId(): string {
    return this._assetTypeId;
  }
  get locationId(): string {
    return this._locationId;
  }
  get serialNumber(): string | null {
    return this._serialNumber;
  }
  get installDate(): string | null {
    return this._installDate;
  }
  get status(): AssetStatus {
    return this._status;
  }
  get updatedAt(): Date {
    return this._updatedAt;
  }

  update(
    changes: {
      name?: string;
      assetTypeId?: string;
      locationId?: string;
      serialNumber?: string | null;
      installDate?: string | null;
      status?: AssetStatus;
    },
    now: Date,
  ): void {
    if (changes.name !== undefined) this._name = changes.name.trim();
    if (changes.assetTypeId !== undefined) this._assetTypeId = changes.assetTypeId;
    if (changes.locationId !== undefined) this._locationId = changes.locationId;
    if (changes.serialNumber !== undefined) {
      this._serialNumber = normalizeSerialNumber(changes.serialNumber);
    }
    if (changes.installDate !== undefined) this._installDate = changes.installDate;
    if (changes.status !== undefined) this._status = changes.status;
    this._updatedAt = now;
  }

  retire(now: Date): void {
    this._status = AssetStatus.RETIRED;
    this._updatedAt = now;
  }
}

export class AssetType {
  readonly id: string;
  readonly name: string;

  constructor(props: { id: string; name: string }) {
    this.id = props.id;
    this.name = props.name.trim();
  }

  toSnapshot() {
    return { id: this.id, name: this.name };
  }
}

export class Category {
  readonly id: string;
  readonly name: string;

  constructor(props: { id: string; name: string }) {
    this.id = props.id;
    this.name = props.name.trim();
  }

  toSnapshot() {
    return { id: this.id, name: this.name };
  }
}
