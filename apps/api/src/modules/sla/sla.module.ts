import { Module } from '@nestjs/common';
import { SharedModule } from '../../shared/shared.module';
import { SlaClockPort } from '../work-orders/application/sla-clock.port';
import { SlaConfigRepository } from './application/ports/sla-config.repository';
import { DatabaseSlaClockAdapter } from './infrastructure/database-sla-clock.adapter';
import { PrismaSlaConfigRepository } from './infrastructure/prisma-sla-config.repository';

@Module({
  imports: [SharedModule],
  providers: [
    { provide: SlaConfigRepository, useClass: PrismaSlaConfigRepository },
    { provide: SlaClockPort, useClass: DatabaseSlaClockAdapter },
  ],
  exports: [SlaClockPort, SlaConfigRepository],
})
export class SlaModule {}
