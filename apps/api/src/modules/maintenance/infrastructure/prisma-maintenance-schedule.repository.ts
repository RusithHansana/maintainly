import { Injectable } from '@nestjs/common';
import {
  checklistTemplateItemSchema,
  type ChecklistTemplateItem,
  type CreateMaintenanceScheduleInput,
  type ListMaintenanceSchedulesQuery,
  type MaintenanceScheduleDto,
  type PaginatedMaintenanceSchedulesResponseDto,
  type UpdateMaintenanceScheduleInput,
} from '@maintainly/contracts';
import type {
  AssetStatus,
  IntervalUnit,
  Priority,
} from '@maintainly/contracts/enums';
import { DateTime } from 'luxon';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import {
  MaintenanceScheduleRepository,
  type DueMaintenanceSchedule,
  type ScheduleAssetRef,
} from '../application/ports/maintenance-schedule.repository';
import { isScheduleDue } from '../domain/schedule-calculator';

const SCHEDULE_INCLUDE = {
  asset: {
    select: {
      name: true,
      status: true,
      locationId: true,
      location: {
        select: {
          name: true,
        },
      },
    },
  },
} as const;

type ScheduleRow = Prisma.MaintenanceScheduleGetPayload<{
  include: typeof SCHEDULE_INCLUDE;
}>;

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

function toUtcDateOnly(isoDate: string): Date {
  return DateTime.fromISO(isoDate, { zone: 'utc' }).startOf('day').toJSDate();
}

function toScheduleDto(row: ScheduleRow): MaintenanceScheduleDto {
  return {
    id: row.id,
    assetId: row.assetId,
    assetName: row.asset.name,
    assetStatus: row.asset.status as AssetStatus,
    locationId: row.asset.locationId,
    locationName: row.asset.location.name,
    title: row.title,
    description: row.description,
    priority: row.priority as Priority,
    intervalValue: row.intervalValue,
    intervalUnit: row.intervalUnit as IntervalUnit,
    leadTimeDays: row.leadTimeDays,
    nextDueDate: toIsoDateOnly(row.nextDueDate),
    checklistTemplate: parseChecklistTemplate(row.checklistTemplate),
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isRecordNotFound(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2025'
  );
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
    await this.prisma.maintenanceSchedule.update({
      where: { id: scheduleId },
      data: { nextDueDate: toUtcDateOnly(nextDueDate) },
    });
  }

  async list(
    query: ListMaintenanceSchedulesQuery,
  ): Promise<PaginatedMaintenanceSchedulesResponseDto> {
    const where: Prisma.MaintenanceScheduleWhereInput = {};
    if (query.assetId) {
      where.assetId = query.assetId;
    }
    if (query.active !== undefined) {
      where.active = query.active;
    }
    if (query.search) {
      const q = query.search.trim();
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { asset: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const skip = (query.page - 1) * query.pageSize;
    const [rows, total] = await Promise.all([
      this.prisma.maintenanceSchedule.findMany({
        where,
        include: SCHEDULE_INCLUDE,
        orderBy: [{ nextDueDate: 'asc' }, { title: 'asc' }],
        skip,
        take: query.pageSize,
      }),
      this.prisma.maintenanceSchedule.count({ where }),
    ]);

    return {
      items: rows.map(toScheduleDto),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async findById(id: string): Promise<MaintenanceScheduleDto | null> {
    const row = await this.prisma.maintenanceSchedule.findUnique({
      where: { id },
      include: SCHEDULE_INCLUDE,
    });
    return row ? toScheduleDto(row) : null;
  }

  async findAssetForSchedule(
    assetId: string,
  ): Promise<ScheduleAssetRef | null> {
    const asset = await this.prisma.asset.findUnique({
      where: { id: assetId },
      select: { id: true, status: true },
    });
    if (!asset) {
      return null;
    }
    return {
      id: asset.id,
      status: asset.status as AssetStatus,
    };
  }

  async create(
    input: CreateMaintenanceScheduleInput,
  ): Promise<MaintenanceScheduleDto> {
    const row = await this.prisma.maintenanceSchedule.create({
      data: {
        assetId: input.assetId,
        title: input.title,
        description: input.description ?? null,
        priority: input.priority,
        intervalValue: input.intervalValue,
        intervalUnit: input.intervalUnit,
        leadTimeDays: input.leadTimeDays,
        nextDueDate: toUtcDateOnly(input.nextDueDate),
        checklistTemplate: input.checklistTemplate.map((item) => ({
          label: item.label,
          required: item.required,
        })),
        active: input.active,
      },
      include: SCHEDULE_INCLUDE,
    });
    return toScheduleDto(row);
  }

  async update(
    id: string,
    input: UpdateMaintenanceScheduleInput,
  ): Promise<MaintenanceScheduleDto | null> {
    const data: Prisma.MaintenanceScheduleUpdateInput = {};
    if (input.title !== undefined) data.title = input.title;
    if (input.description !== undefined) data.description = input.description;
    if (input.priority !== undefined) data.priority = input.priority;
    if (input.intervalValue !== undefined) {
      data.intervalValue = input.intervalValue;
    }
    if (input.intervalUnit !== undefined) {
      data.intervalUnit = input.intervalUnit;
    }
    if (input.leadTimeDays !== undefined) {
      data.leadTimeDays = input.leadTimeDays;
    }
    if (input.nextDueDate !== undefined) {
      data.nextDueDate = toUtcDateOnly(input.nextDueDate);
    }
    if (input.checklistTemplate !== undefined) {
      data.checklistTemplate = input.checklistTemplate.map((item) => ({
        label: item.label,
        required: item.required,
      }));
    }
    if (input.active !== undefined) data.active = input.active;

    try {
      const row = await this.prisma.maintenanceSchedule.update({
        where: { id },
        data,
        include: SCHEDULE_INCLUDE,
      });
      return toScheduleDto(row);
    } catch (error) {
      if (isRecordNotFound(error)) {
        return null;
      }
      throw error;
    }
  }

  async softDeactivate(id: string): Promise<MaintenanceScheduleDto | null> {
    try {
      const row = await this.prisma.maintenanceSchedule.update({
        where: { id },
        data: { active: false },
        include: SCHEDULE_INCLUDE,
      });
      return toScheduleDto(row);
    } catch (error) {
      if (isRecordNotFound(error)) {
        return null;
      }
      throw error;
    }
  }
}
