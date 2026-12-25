import type { LocationType } from '@maintainly/contracts/enums';

export interface LocationProps {
  id: string;
  parentId: string | null;
  type: LocationType;
  name: string;
  code: string | null;
}

export interface LocationSnapshot {
  id: string;
  parentId: string | null;
  type: LocationType;
  name: string;
  code: string | null;
}

export function normalizeLocationCode(code: string | null | undefined): string | null {
  if (code === undefined || code === null) return null;
  const trimmed = code.trim();
  return trimmed.length > 0 ? trimmed.toUpperCase() : null;
}

export class Location {
  readonly id: string;
  readonly parentId: string | null;
  readonly type: LocationType;
  private _name: string;
  private _code: string | null;

  constructor(props: LocationProps) {
    this.id = props.id;
    this.parentId = props.parentId;
    this.type = props.type;
    this._name = props.name.trim();
    this._code = normalizeLocationCode(props.code);
  }

  get name(): string {
    return this._name;
  }

  get code(): string | null {
    return this._code;
  }

  update(changes: { name?: string; code?: string | null }): void {
    if (changes.name !== undefined) {
      this._name = changes.name.trim();
    }
    if (changes.code !== undefined) {
      this._code = normalizeLocationCode(changes.code);
    }
  }

  toSnapshot(): LocationSnapshot {
    return {
      id: this.id,
      parentId: this.parentId,
      type: this.type,
      name: this._name,
      code: this._code,
    };
  }
}
