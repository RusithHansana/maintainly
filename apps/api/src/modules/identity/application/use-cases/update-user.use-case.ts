import { Injectable } from '@nestjs/common';
import { Role } from '@maintainly/contracts/enums';
import { Clock } from '../../../../shared/domain/clock.port';
import { SelfActionForbiddenError, UserNotFoundError } from '../../domain/errors';
import type { PublicUser } from '../../domain/user';
import { RefreshTokenRepository } from '../ports/refresh-token.repository';
import { UnitOfWork } from '../ports/unit-of-work';
import { UserRepository } from '../ports/user.repository';

@Injectable()
export class UpdateUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly tokens: RefreshTokenRepository,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    id: string;
    actorId: string;
    name?: string;
    role?: Role;
    active?: boolean;
  }): Promise<PublicUser> {
    const user = await this.users.findById(input.id);
    if (!user) {
      throw new UserNotFoundError(input.id);
    }

    if (input.id === input.actorId) {
      if (input.active === false) {
        throw new SelfActionForbiddenError('You cannot deactivate your own account.');
      }
      if (input.role !== undefined && input.role !== Role.ADMIN) {
        throw new SelfActionForbiddenError('You cannot remove your own Admin role.');
      }
    }

    if (input.name !== undefined) {
      user.rename(input.name);
    }
    if (input.role !== undefined) {
      user.changeRole(input.role);
    }

    const deactivating = input.active === false && user.active;
    if (input.active === false) {
      user.deactivate();
    } else if (input.active === true) {
      user.activate();
    }

    if (deactivating) {
      const now = this.clock.now();
      return this.uow.run(async () => {
        const saved = await this.users.save(user);
        await this.tokens.revokeAllForUser(saved.id, now);
        return saved.toPublic();
      });
    }

    const saved = await this.users.save(user);
    return saved.toPublic();
  }
}
