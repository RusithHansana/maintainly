import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import {
  createUserRequestSchema,
  updateUserRequestSchema,
  type CreateUserRequest,
  type UpdateUserRequest,
} from '@maintainly/contracts';
import { Role } from '@maintainly/contracts/enums';
import { z } from 'zod';
import { CreateUserUseCase } from '../application/use-cases/create-user.use-case';
import { ListUsersUseCase } from '../application/use-cases/list-users.use-case';
import { UpdateUserUseCase } from '../application/use-cases/update-user.use-case';
import type { AuthenticatedUser } from './authenticated-user';
import { Roles } from './roles.decorator';

const userIdSchema = z.uuid();

@Roles(Role.ADMIN)
@Controller('users')
export class UsersController {
  constructor(
    private readonly listUsersUseCase: ListUsersUseCase,
    private readonly createUserUseCase: CreateUserUseCase,
    private readonly updateUserUseCase: UpdateUserUseCase,
  ) {}

  @Get()
  list() {
    return this.listUsersUseCase.execute();
  }

  @Post()
  create(@Body({ schema: createUserRequestSchema }) body: CreateUserRequest) {
    return this.createUserUseCase.execute(body);
  }

  @Patch(':id')
  update(
    @Param('id', { schema: userIdSchema }) id: string,
    @Body({ schema: updateUserRequestSchema }) body: UpdateUserRequest,
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.updateUserUseCase.execute({
      id,
      actorId: req.user.userId,
      ...body,
    });
  }
}
