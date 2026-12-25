import { Module } from '@nestjs/common';
import { LocationsModule } from '../locations/locations.module';
import { AssetTypeRepository } from './application/ports/asset-type.repository';
import { AssetRepository } from './application/ports/asset.repository';
import { CategoryRepository } from './application/ports/category.repository';
import { CreateAssetTypeUseCase } from './application/use-cases/create-asset-type.use-case';
import { CreateAssetUseCase } from './application/use-cases/create-asset.use-case';
import { CreateCategoryUseCase } from './application/use-cases/create-category.use-case';
import { ListAssetTypesUseCase } from './application/use-cases/list-asset-types.use-case';
import { ListAssetsUseCase } from './application/use-cases/list-assets.use-case';
import { ListCategoriesUseCase } from './application/use-cases/list-categories.use-case';
import { UpdateAssetUseCase } from './application/use-cases/update-asset.use-case';
import { PrismaAssetTypeRepository } from './infrastructure/prisma-asset-type.repository';
import { PrismaAssetRepository } from './infrastructure/prisma-asset.repository';
import { PrismaCategoryRepository } from './infrastructure/prisma-category.repository';
import { AssetTypesController } from './presentation/asset-types.controller';
import { AssetsController } from './presentation/assets.controller';
import { CategoriesController } from './presentation/categories.controller';

@Module({
  imports: [LocationsModule],
  controllers: [AssetsController, AssetTypesController, CategoriesController],
  providers: [
    { provide: AssetRepository, useClass: PrismaAssetRepository },
    { provide: AssetTypeRepository, useClass: PrismaAssetTypeRepository },
    { provide: CategoryRepository, useClass: PrismaCategoryRepository },
    ListAssetsUseCase,
    CreateAssetUseCase,
    UpdateAssetUseCase,
    ListAssetTypesUseCase,
    CreateAssetTypeUseCase,
    ListCategoriesUseCase,
    CreateCategoryUseCase,
  ],
  exports: [AssetRepository, AssetTypeRepository, CategoryRepository],
})
export class AssetsModule {}
