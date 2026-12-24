import type { Role } from '@maintainly/contracts/enums';

export interface UserProps {
  id: string;
  email: string;
  name: string;
  role: Role;
  active: boolean;
  passwordHash: string;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  active: boolean;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export class User {
  readonly id: string;
  readonly email: string;
  private _name: string;
  private _role: Role;
  private _active: boolean;
  readonly passwordHash: string;

  constructor(props: UserProps) {
    this.id = props.id;
    this.email = normalizeEmail(props.email);
    this._name = props.name;
    this._role = props.role;
    this._active = props.active;
    this.passwordHash = props.passwordHash;
  }

  get name(): string {
    return this._name;
  }

  get role(): Role {
    return this._role;
  }

  get active(): boolean {
    return this._active;
  }

  canSignIn(): boolean {
    return this._active;
  }

  rename(name: string): void {
    this._name = name.trim();
  }

  changeRole(role: Role): void {
    this._role = role;
  }

  deactivate(): void {
    this._active = false;
  }

  activate(): void {
    this._active = true;
  }

  toPublic(): PublicUser {
    return {
      id: this.id,
      email: this.email,
      name: this._name,
      role: this._role,
      active: this._active,
    };
  }
}
