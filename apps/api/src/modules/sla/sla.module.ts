import { Module } from '@nestjs/common';
import { SharedModule } from '../../shared/shared.module';
import { SlaClockPort } from '../work-orders/application/sla-clock.port';
import { SlaConfigRepository } from './application/ports/sla-config.repository';
import { SlaEventPublisherPort } from './application/ports/sla-event-publisher.port';
import { SlaMonitorRepository } from './application/ports/sla-monitor.repository';
import { RunSlaMonitorTickUseCase } from './application/use-cases/run-sla-monitor-tick.use-case';
import {
  GetBusinessCalendarUseCase,
  ListSlaPoliciesUseCase,
  UpdateBusinessCalendarUseCase,
  UpdateSlaPolicyUseCase,
} from './application/use-cases/sla-settings.use-cases';
import { DatabaseSlaClockAdapter } from './infrastructure/database-sla-clock.adapter';
import { EventEmitterSlaPublisherAdapter } from './infrastructure/event-emitter-sla-publisher.adapter';
import { PrismaSlaConfigRepository } from './infrastructure/prisma-sla-config.repository';
import { PrismaSlaMonitorRepository } from './infrastructure/prisma-sla-monitor.repository';
import { SlaMonitorProcessor } from './infrastructure/sla-monitor.processor';
import { SlaController } from './presentation/sla.controller';

@Module({
  imports: [SharedModule],
  controllers: [SlaController],
  providers: [
    { provide: SlaConfigRepository, useClass: PrismaSlaConfigRepository },
    { provide: SlaMonitorRepository, useClass: PrismaSlaMonitorRepository },
    { provide: SlaEventPublisherPort, useClass: EventEmitterSlaPublisherAdapter },
    { provide: SlaClockPort, useClass: DatabaseSlaClockAdapter },
    ListSlaPoliciesUseCase,
    UpdateSlaPolicyUseCase,
    GetBusinessCalendarUseCase,
    UpdateBusinessCalendarUseCase,
    RunSlaMonitorTickUseCase,
    SlaMonitorProcessor,
  ],
  exports: [SlaClockPort, SlaConfigRepository],
})
export class SlaModule {}
