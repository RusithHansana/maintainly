import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  createLocationRequestSchema,
  updateLocationRequestSchema,
  type CreateLocationRequest,
  type UpdateLocationRequest,
} from '@maintainly/contracts';
import { Role } from '@maintainly/contracts/enums';
import { z } from 'zod';
import { Roles } from '../../../shared/presentation/roles.decorator';
import { CreateLocationUseCase } from '../application/use-cases/create-location.use-case';
import { DeleteLocationUseCase } from '../application/use-cases/delete-location.use-case';
import { GetLocationTreeUseCase } from '../application/use-cases/get-location-tree.use-case';
import { UpdateLocationUseCase } from '../application/use-cases/update-location.use-case';

const locationIdSchema = z.uuid();

@Controller('locations')
export class LocationsController {
  constructor(
    private readonly getTreeUseCase: GetLocationTreeUseCase,
    private readonly createLocationUseCase: CreateLocationUseCase,
    private readonly updateLocationUseCase: UpdateLocationUseCase,
    private readonly deleteLocationUseCase: DeleteLocationUseCase,
  ) {}

  @Get('tree')
  getTree() {
    return this.getTreeUseCase.execute();
  }

  @Roles(Role.ADMIN)
  @Post()
  create(@Body({ schema: createLocationRequestSchema }) body: CreateLocationRequest) {
    return this.createLocationUseCase.execute(body);
  }

  @Roles(Role.ADMIN)
  @Patch(':id')
  update(
    @Param('id', { schema: locationIdSchema }) id: string,
    @Body({ schema: updateLocationRequestSchema }) body: UpdateLocationRequest,
  ) {
    return this.updateLocationUseCase.execute({ id, ...body });
  }

  @Roles(Role.ADMIN)
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', { schema: locationIdSchema }) id: string): Promise<void> {
    await this.deleteLocationUseCase.execute(id);
  }
}
