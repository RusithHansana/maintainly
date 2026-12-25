import { Body, Controller, Get, Post } from '@nestjs/common';
import {
  createAssetTypeRequestSchema,
  type CreateAssetTypeRequest,
} from '@maintainly/contracts';
import { Role } from '@maintainly/contracts/enums';
import { Roles } from '../../../shared/presentation/roles.decorator';
import { CreateAssetTypeUseCase } from '../application/use-cases/create-asset-type.use-case';
import { ListAssetTypesUseCase } from '../application/use-cases/list-asset-types.use-case';

@Controller('asset-types')
export class AssetTypesController {
  constructor(
    private readonly listAssetTypesUseCase: ListAssetTypesUseCase,
    private readonly createAssetTypeUseCase: CreateAssetTypeUseCase,
  ) {}

  @Get()
  list() {
    return this.listAssetTypesUseCase.execute();
  }

  @Roles(Role.ADMIN)
  @Post()
  create(@Body({ schema: createAssetTypeRequestSchema }) body: CreateAssetTypeRequest) {
    return this.createAssetTypeUseCase.execute(body);
  }
}
