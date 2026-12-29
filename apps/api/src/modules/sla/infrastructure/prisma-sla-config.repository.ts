import { Injectable } from '@nestjs/common';
import { Priority, type CalendarKind } from '@maintainly/contracts/enums';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import {
  SlaConfigRepository,
  type BusinessCalendarRecord,
  type SlaPolicyRecord,
  type UpsertBusinessCalendarInput,
} from '../application/ports/sla-config.repository';

const PRIORITY_ORDER: Record<Priority, number> = {
  [Priority.CRITICAL]: 0,
  [Priority.HIGH]: 1,
  [Priority.MEDIUM]: 2,
  [Priority.LOW]: 3,
};

function toPolicyRecord(row: {
  priority: string;
  responseMinutes: number;
  resolutionMinutes: number;
  calendar: string;
  atRiskThresholdPercent: number;
}): SlaPolicyRecord {
  return {
    priority: row.priority as Priority,
    responseMinutes: row.responseMinutes,
    resolutionMinutes: row.resolutionMinutes,
    calendar: row.calendar as CalendarKind,
    atRiskThresholdPercent: row.atRiskThresholdPercent,
  };
}

function toCalendarRecord(row: {
  id: number;
  workingDays: number[];
  startMinute: number;
  endMinute: number;
  timeZone: string;
  updatedAt: Date;
}): BusinessCalendarRecord {
  return {
    id: row.id,
    workingDays: [...row.workingDays].sort((a, b) => a - b),
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    timeZone: row.timeZone,
    updatedAt: row.updatedAt,
  };
}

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
    return toPolicyRecord(row);
  }

  async findAllPolicies(): Promise<SlaPolicyRecord[]> {
    const rows = await this.prisma.slaPolicy.findMany();
    return rows
      .map(toPolicyRecord)
      .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
  }

  async upsertPolicy(data: SlaPolicyRecord): Promise<SlaPolicyRecord> {
    const row = await this.prisma.slaPolicy.upsert({
      where: { priority: data.priority },
      update: {
        responseMinutes: data.responseMinutes,
        resolutionMinutes: data.resolutionMinutes,
        calendar: data.calendar,
        atRiskThresholdPercent: data.atRiskThresholdPercent,
      },
      create: {
        priority: data.priority,
        responseMinutes: data.responseMinutes,
        resolutionMinutes: data.resolutionMinutes,
        calendar: data.calendar,
        atRiskThresholdPercent: data.atRiskThresholdPercent,
      },
    });
    return toPolicyRecord(row);
  }

  async findCalendar(): Promise<BusinessCalendarRecord | null> {
    const row = await this.prisma.businessCalendarSetting.findUnique({
      where: { id: 1 },
    });
    if (!row) {
      return null;
    }
    return toCalendarRecord(row);
  }

  async upsertCalendar(
    data: UpsertBusinessCalendarInput,
  ): Promise<BusinessCalendarRecord> {
    const sortedDays = [...data.workingDays].sort((a, b) => a - b);
    const row = await this.prisma.businessCalendarSetting.upsert({
      where: { id: 1 },
      update: {
        workingDays: sortedDays,
        startMinute: data.startMinute,
        endMinute: data.endMinute,
        timeZone: data.timeZone,
      },
      create: {
        id: 1,
        workingDays: sortedDays,
        startMinute: data.startMinute,
        endMinute: data.endMinute,
        timeZone: data.timeZone,
      },
    });
    return toCalendarRecord(row);
  }
}
