import { Module } from '@nestjs/common';
import { SlaModule } from '../sla/sla.module';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { MaintenanceScheduleRepository } from './application/ports/maintenance-schedule.repository';
import { RunPreventiveGenerationUseCase } from './application/use-cases/run-preventive-generation.use-case';
import { PmGenerationProcessor } from './infrastructure/pm-generation.processor';
import { PrismaMaintenanceScheduleRepository } from './infrastructure/prisma-maintenance-schedule.repository';

@Module({
  imports: [WorkOrdersModule, SlaModule],
  providers: [
    {
      provide: MaintenanceScheduleRepository,
      useClass: PrismaMaintenanceScheduleRepository,
    },
    RunPreventiveGenerationUseCase,
    PmGenerationProcessor,
  ],
  exports: [RunPreventiveGenerationUseCase, MaintenanceScheduleRepository],
})
export class MaintenanceModule {}
