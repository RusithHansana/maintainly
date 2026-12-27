import { Module } from '@nestjs/common';
import { SharedModule } from '../../shared/shared.module';
import { SlaClockPort } from '../work-orders/application/sla-clock.port';
import { SlaConfigRepository } from './application/ports/sla-config.repository';
import {
  GetBusinessCalendarUseCase,
  ListSlaPoliciesUseCase,
  UpdateBusinessCalendarUseCase,
  UpdateSlaPolicyUseCase,
} from './application/use-cases/sla-settings.use-cases';
import { DatabaseSlaClockAdapter } from './infrastructure/database-sla-clock.adapter';
import { PrismaSlaConfigRepository } from './infrastructure/prisma-sla-config.repository';
import { SlaController } from './presentation/sla.controller';

@Module({
  imports: [SharedModule],
  controllers: [SlaController],
  providers: [
    { provide: SlaConfigRepository, useClass: PrismaSlaConfigRepository },
    { provide: SlaClockPort, useClass: DatabaseSlaClockAdapter },
    ListSlaPoliciesUseCase,
    UpdateSlaPolicyUseCase,
    GetBusinessCalendarUseCase,
    UpdateBusinessCalendarUseCase,
  ],
  exports: [SlaClockPort, SlaConfigRepository],
})
export class SlaModule {}
