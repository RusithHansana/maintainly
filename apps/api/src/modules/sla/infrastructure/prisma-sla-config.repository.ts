import { Injectable } from '@nestjs/common';
import type { CalendarKind, Priority } from '@maintainly/contracts/enums';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import {
  SlaConfigRepository,
  type BusinessCalendarRecord,
  type SlaPolicyRecord,
} from '../application/ports/sla-config.repository';

@Injectable()
export class PrismaSlaConfigRepository extends SlaConfigRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findPolicyByPriority(priority: Priority): Promise<SlaPolicyRecord | null> {
    const row = await this.prisma.slaPolicy.findUnique({
      where: { priority },
    });
    if (!row) {
      return null;
    }
    return {
      priority: row.priority as Priority,
      responseMinutes: row.responseMinutes,
      resolutionMinutes: row.resolutionMinutes,
      calendar: row.calendar as CalendarKind,
      atRiskThresholdPercent: row.atRiskThresholdPercent,
    };
  }

  async findCalendar(): Promise<BusinessCalendarRecord | null> {
    const row = await this.prisma.businessCalendarSetting.findUnique({
      where: { id: 1 },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      workingDays: [...row.workingDays],
      startMinute: row.startMinute,
      endMinute: row.endMinute,
      timeZone: row.timeZone,
      updatedAt: row.updatedAt,
    };
  }
}
