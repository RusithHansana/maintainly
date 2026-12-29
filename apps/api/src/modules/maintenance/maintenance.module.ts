import { Module } from '@nestjs/common';
import { SlaModule } from '../sla/sla.module';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { MaintenanceScheduleRepository } from './application/ports/maintenance-schedule.repository';
import {
  CreateScheduleUseCase,
  DeactivateScheduleUseCase,
  GetScheduleUseCase,
  ListSchedulesUseCase,
  UpdateScheduleUseCase,
} from './application/use-cases/manage-schedules.use-cases';
import { RunPreventiveGenerationUseCase } from './application/use-cases/run-preventive-generation.use-case';
import { PmGenerationProcessor } from './infrastructure/pm-generation.processor';
import { PrismaMaintenanceScheduleRepository } from './infrastructure/prisma-maintenance-schedule.repository';
import { MaintenanceController } from './presentation/maintenance.controller';

@Module({
  imports: [WorkOrdersModule, SlaModule],
  controllers: [MaintenanceController],
  providers: [
    {
      provide: MaintenanceScheduleRepository,
      useClass: PrismaMaintenanceScheduleRepository,
    },
    ListSchedulesUseCase,
    GetScheduleUseCase,
    CreateScheduleUseCase,
    UpdateScheduleUseCase,
    DeactivateScheduleUseCase,
    RunPreventiveGenerationUseCase,
    PmGenerationProcessor,
  ],
  exports: [RunPreventiveGenerationUseCase, MaintenanceScheduleRepository],
})
export class MaintenanceModule {}
