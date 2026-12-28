import { Injectable } from '@nestjs/common';
import {
  checklistTemplateItemSchema,
  type ChecklistTemplateItem,
} from '@maintainly/contracts';
import type {
  AssetStatus,
  IntervalUnit,
  Priority,
} from '@maintainly/contracts/enums';
import { DateTime } from 'luxon';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import {
  MaintenanceScheduleRepository,
  type DueMaintenanceSchedule,
} from '../application/ports/maintenance-schedule.repository';
import { isScheduleDue } from '../domain/schedule-calculator';

function parseChecklistTemplate(raw: unknown): ChecklistTemplateItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const items: ChecklistTemplateItem[] = [];
  for (const item of raw) {
    const parsed = checklistTemplateItemSchema.safeParse(item);
    if (parsed.success) {
      items.push(parsed.data);
    }
  }
  return items;
}

function toIsoDateOnly(date: Date): string {
  const isoDate = DateTime.fromJSDate(date, { zone: 'utc' }).toISODate();
  if (!isoDate) {
    throw new Error(`Invalid Date value for nextDueDate: ${date.toISOString()}`);
  }
  return isoDate;
}

@Injectable()
export class PrismaMaintenanceScheduleRepository extends MaintenanceScheduleRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findDueActiveSchedules(
    businessDate: string,
  ): Promise<DueMaintenanceSchedule[]> {
    const rows = await this.prisma.maintenanceSchedule.findMany({
      where: { active: true },
      include: {
        asset: {
          select: {
            status: true,
            locationId: true,
          },
        },
      },
      orderBy: [{ nextDueDate: 'asc' }, { id: 'asc' }],
    });

    const schedules: DueMaintenanceSchedule[] = [];
    for (const row of rows) {
      const nextDueDate = toIsoDateOnly(row.nextDueDate);
      if (
        !isScheduleDue(
          {
            active: row.active,
            nextDueDate,
            leadTimeDays: row.leadTimeDays,
          },
          businessDate,
        )
      ) {
        continue;
      }

      schedules.push({
        id: row.id,
        assetId: row.assetId,
        assetStatus: row.asset.status as AssetStatus,
        locationId: row.asset.locationId,
        title: row.title,
        description: row.description,
        priority: row.priority as Priority,
        intervalValue: row.intervalValue,
        intervalUnit: row.intervalUnit as IntervalUnit,
        leadTimeDays: row.leadTimeDays,
        nextDueDate,
        checklistTemplate: parseChecklistTemplate(row.checklistTemplate),
        active: row.active,
      });
    }

    return schedules;
  }

  async advanceNextDueDate(
    scheduleId: string,
    nextDueDate: string,
  ): Promise<void> {
    const nextDate = DateTime.fromISO(nextDueDate, { zone: 'utc' })
      .startOf('day')
      .toJSDate();
    await this.prisma.maintenanceSchedule.update({
      where: { id: scheduleId },
      data: { nextDueDate: nextDate },
    });
  }
}
