import { Module } from '@nestjs/common';
import { LocationRepository } from './application/ports/location.repository';
import { CreateLocationUseCase } from './application/use-cases/create-location.use-case';
import { DeleteLocationUseCase } from './application/use-cases/delete-location.use-case';
import { GetLocationTreeUseCase } from './application/use-cases/get-location-tree.use-case';
import { UpdateLocationUseCase } from './application/use-cases/update-location.use-case';
import { PrismaLocationRepository } from './infrastructure/prisma-location.repository';
import { LocationsController } from './presentation/locations.controller';

@Module({
  controllers: [LocationsController],
  providers: [
    { provide: LocationRepository, useClass: PrismaLocationRepository },
    GetLocationTreeUseCase,
    CreateLocationUseCase,
    UpdateLocationUseCase,
    DeleteLocationUseCase,
  ],
  exports: [LocationRepository],
})
export class LocationsModule {}
