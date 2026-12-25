import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  createAssetRequestSchema,
  listAssetsQuerySchema,
  updateAssetRequestSchema,
  type CreateAssetRequest,
  type ListAssetsQuery,
  type UpdateAssetRequest,
} from '@maintainly/contracts';
import { Role } from '@maintainly/contracts/enums';
import { z } from 'zod';
import { Roles } from '../../../shared/presentation/roles.decorator';
import { CreateAssetUseCase } from '../application/use-cases/create-asset.use-case';
import { ListAssetsUseCase } from '../application/use-cases/list-assets.use-case';
import { UpdateAssetUseCase } from '../application/use-cases/update-asset.use-case';

const assetIdSchema = z.uuid();

@Controller('assets')
export class AssetsController {
  constructor(
    private readonly listAssetsUseCase: ListAssetsUseCase,
    private readonly createAssetUseCase: CreateAssetUseCase,
    private readonly updateAssetUseCase: UpdateAssetUseCase,
  ) {}

  @Get()
  list(@Query({ schema: listAssetsQuerySchema }) query: ListAssetsQuery) {
    return this.listAssetsUseCase.execute(query);
  }

  @Roles(Role.ADMIN)
  @Post()
  create(@Body({ schema: createAssetRequestSchema }) body: CreateAssetRequest) {
    return this.createAssetUseCase.execute(body);
  }

  @Roles(Role.ADMIN)
  @Patch(':id')
  update(
    @Param('id', { schema: assetIdSchema }) id: string,
    @Body({ schema: updateAssetRequestSchema }) body: UpdateAssetRequest,
  ) {
    return this.updateAssetUseCase.execute({ id, ...body });
  }
}
