import { Injectable } from '@nestjs/common';
import type { PublicUser } from '../../domain/user';
import { UserRepository } from '../ports/user.repository';

@Injectable()
export class ListUsersUseCase {
  constructor(private readonly users: UserRepository) {}

  async execute(): Promise<PublicUser[]> {
    const list = await this.users.list();
    return list.map((user) => user.toPublic());
  }
}
