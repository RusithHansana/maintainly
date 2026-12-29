import { Module } from '@nestjs/common';
import { AssetsModule } from '../assets/assets.module';
import { IdentityModule } from '../identity/identity.module';
import { LocationsModule } from '../locations/locations.module';
import { SlaModule } from '../sla/sla.module';
import { AddCommentUseCase } from './application/use-cases/add-comment.use-case';
import { AssignWorkOrderUseCase } from './application/use-cases/assign-work-order.use-case';
import { CancelWorkOrderUseCase } from './application/use-cases/cancel-work-order.use-case';
import { CompleteWorkOrderUseCase } from './application/use-cases/complete-work-order.use-case';
import { CreateWorkOrderUseCase } from './application/use-cases/create-work-order.use-case';
import { DeleteAttachmentUseCase } from './application/use-cases/delete-attachment.use-case';
import { GetAttachmentUseCase } from './application/use-cases/get-attachment.use-case';
import { GetWorkOrderUseCase } from './application/use-cases/get-work-order.use-case';
import { HoldWorkOrderUseCase } from './application/use-cases/hold-work-order.use-case';
import { ListAssignableTechniciansUseCase } from './application/use-cases/list-assignable-technicians.use-case';
import { ListWorkOrdersUseCase } from './application/use-cases/list-work-orders.use-case';
import { RejectWorkOrderUseCase } from './application/use-cases/reject-work-order.use-case';
import { ResumeWorkOrderUseCase } from './application/use-cases/resume-work-order.use-case';
import { StartWorkOrderUseCase } from './application/use-cases/start-work-order.use-case';
import { ToggleChecklistItemUseCase } from './application/use-cases/toggle-checklist-item.use-case';
import { UploadAttachmentUseCase } from './application/use-cases/upload-attachment.use-case';
import { VerifyWorkOrderUseCase } from './application/use-cases/verify-work-order.use-case';
import { WorkOrderEventPublisher } from './application/work-order-event-publisher.port';
import { WorkOrderRepository } from './application/work-order.repository';
import { EventEmitterWorkOrderPublisher } from './infrastructure/event-emitter-publisher.adapter';
import { PrismaWorkOrderRepository } from './infrastructure/prisma-work-order.repository';
import { WorkOrdersController } from './presentation/work-orders.controller';

@Module({
  imports: [IdentityModule, LocationsModule, AssetsModule, SlaModule],
  controllers: [WorkOrdersController],
  providers: [
    { provide: WorkOrderRepository, useClass: PrismaWorkOrderRepository },
    { provide: WorkOrderEventPublisher, useClass: EventEmitterWorkOrderPublisher },
    CreateWorkOrderUseCase,
    ListWorkOrdersUseCase,
    GetWorkOrderUseCase,
    AssignWorkOrderUseCase,
    CancelWorkOrderUseCase,
    StartWorkOrderUseCase,
    HoldWorkOrderUseCase,
    ResumeWorkOrderUseCase,
    ToggleChecklistItemUseCase,
    CompleteWorkOrderUseCase,
    VerifyWorkOrderUseCase,
    RejectWorkOrderUseCase,
    ListAssignableTechniciansUseCase,
    AddCommentUseCase,
    UploadAttachmentUseCase,
    GetAttachmentUseCase,
    DeleteAttachmentUseCase,
  ],
  exports: [WorkOrderRepository, WorkOrderEventPublisher],
})
export class WorkOrdersModule {}
