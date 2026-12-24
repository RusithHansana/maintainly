import { Injectable } from '@nestjs/common';
import { InvalidSessionError } from '../../domain/errors';
import type { PublicUser } from '../../domain/user';
import { UserRepository } from '../ports/user.repository';

@Injectable()
export class GetMeUseCase {
  constructor(private readonly users: UserRepository) {}

  async execute(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user || !user.active) {
      throw new InvalidSessionError();
    }
    return user.toPublic();
  }
}
