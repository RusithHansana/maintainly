import { Body, Controller, Get, Post } from '@nestjs/common';
import {
  createCategoryRequestSchema,
  type CreateCategoryRequest,
} from '@maintainly/contracts';
import { Role } from '@maintainly/contracts/enums';
import { Roles } from '../../../shared/presentation/roles.decorator';
import { CreateCategoryUseCase } from '../application/use-cases/create-category.use-case';
import { ListCategoriesUseCase } from '../application/use-cases/list-categories.use-case';

@Controller('categories')
export class CategoriesController {
  constructor(
    private readonly listCategoriesUseCase: ListCategoriesUseCase,
    private readonly createCategoryUseCase: CreateCategoryUseCase,
  ) {}

  @Get()
  list() {
    return this.listCategoriesUseCase.execute();
  }

  @Roles(Role.ADMIN)
  @Post()
  create(@Body({ schema: createCategoryRequestSchema }) body: CreateCategoryRequest) {
    return this.createCategoryUseCase.execute(body);
  }
}
