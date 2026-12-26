import { Module } from '@nestjs/common';
import { AssetsModule } from '../assets/assets.module';
import { IdentityModule } from '../identity/identity.module';
import { LocationsModule } from '../locations/locations.module';
import { SlaClockPort } from './application/sla-clock.port';
import { AssignWorkOrderUseCase } from './application/use-cases/assign-work-order.use-case';
import { CancelWorkOrderUseCase } from './application/use-cases/cancel-work-order.use-case';
import { CreateWorkOrderUseCase } from './application/use-cases/create-work-order.use-case';
import { GetWorkOrderUseCase } from './application/use-cases/get-work-order.use-case';
import { ListAssignableTechniciansUseCase } from './application/use-cases/list-assignable-technicians.use-case';
import { ListWorkOrdersUseCase } from './application/use-cases/list-work-orders.use-case';
import { WorkOrderEventPublisher } from './application/work-order-event-publisher.port';
import { WorkOrderRepository } from './application/work-order.repository';
import { EventEmitterWorkOrderPublisher } from './infrastructure/event-emitter-publisher.adapter';
import { FallbackSlaClockAdapter } from './infrastructure/fallback-sla-clock.adapter';
import { PrismaWorkOrderRepository } from './infrastructure/prisma-work-order.repository';
import { WorkOrdersController } from './presentation/work-orders.controller';

@Module({
  imports: [IdentityModule, LocationsModule, AssetsModule],
  controllers: [WorkOrdersController],
  providers: [
    { provide: WorkOrderRepository, useClass: PrismaWorkOrderRepository },
    { provide: SlaClockPort, useClass: FallbackSlaClockAdapter },
    { provide: WorkOrderEventPublisher, useClass: EventEmitterWorkOrderPublisher },
    CreateWorkOrderUseCase,
    ListWorkOrdersUseCase,
    GetWorkOrderUseCase,
    AssignWorkOrderUseCase,
    CancelWorkOrderUseCase,
    ListAssignableTechniciansUseCase,
  ],
  exports: [WorkOrderRepository, SlaClockPort],
})
export class WorkOrdersModule {}
