import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Role } from '@maintainly/contracts/enums';
import { DuplicateEmailError } from '../../domain/errors';
import { normalizeEmail, User, type PublicUser } from '../../domain/user';
import { PasswordHasher } from '../ports/password-hasher';
import { UserRepository } from '../ports/user.repository';

@Injectable()
export class CreateUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async execute(input: {
    email: string;
    name: string;
    role: Role;
    password: string;
  }): Promise<PublicUser> {
    const email = normalizeEmail(input.email);
    const existing = await this.users.findByEmail(email);
    if (existing) {
      throw new DuplicateEmailError(email);
    }

    const passwordHash = await this.passwordHasher.hash(input.password);
    const user = new User({
      id: randomUUID(),
      email,
      name: input.name.trim(),
      role: input.role,
      active: true,
      passwordHash,
    });

    const saved = await this.users.save(user);
    return saved.toPublic();
  }
}
