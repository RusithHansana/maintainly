import { Injectable } from '@nestjs/common';
import {
  MAX_ATTACHMENTS_PER_WORK_ORDER,
  formatWorkOrderNumber,
  type AttachmentDto,
  type ChecklistItemDto,
  type CommentDto,
  type PaginatedWorkOrdersResponseDto,
  type WorkOrderDetailDto,
  type WorkOrderSummaryDto,
} from '@maintainly/contracts';
import {
  CalendarKind,
  type AssetStatus,
  type Priority,
  type WorkOrderSource,
  type WorkOrderStatus,
} from '@maintainly/contracts/enums';
import { Prisma } from '../../../generated/prisma/client';
import { Clock } from '../../../shared/domain/clock.port';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import { SlaConfigRepository } from '../../sla/application/ports/sla-config.repository';
import { BusinessCalendar } from '../../sla/domain/business-calendar';
import {
  WorkOrderRepository,
  type AddCommentInput,
  type AttachmentRecord,
  type CreateAttachmentInput,
  type CreatePreventiveIfAbsentResult,
  type ListWorkOrdersFilter,
  type StatusHistoryWriteEntry,
  type UpdateChecklistItemInput,
  type UpdateWorkOrderWithHistoryInput,
} from '../application/work-order.repository';
import {
  AttachmentLimitReachedError,
  AttachmentNotFoundError,
  ChecklistItemNotFoundError,
  VersionConflictError,
  WorkOrderNotFoundError,
} from '../domain/errors';
import { WorkOrder } from '../domain/work-order.aggregate';

const LOCATION_INCLUDE = {
  parent: {
    include: {
      parent: {
        include: {
          parent: true,
        },
      },
    },
  },
} as const;

const SUMMARY_INCLUDE = {
  location: { include: LOCATION_INCLUDE },
  asset: {
    select: {
      id: true,
      name: true,
      serialNumber: true,
      status: true,
    },
  },
  category: {
    select: {
      id: true,
      name: true,
    },
  },
  requester: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
  assignee: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
  checklist: {
    where: { required: true },
    select: {
      required: true,
      done: true,
    },
  },
} as const;

const DETAIL_INCLUDE = {
  ...SUMMARY_INCLUDE,
  schedule: {
    select: {
      title: true,
    },
  },
  checklist: {
    orderBy: { position: 'asc' as const },
  },
  history: {
    orderBy: { createdAt: 'asc' as const },
  },
  comments: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      author: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  },
  attachments: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      uploadedBy: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  },
} as const;

type LocationWithParents = {
  id: string;
  name: string;
  code: string | null;
  parent?: LocationWithParents | null;
};

function buildLocationBreadcrumb(location: LocationWithParents): string {
  const parts: string[] = [];
  let cursor: LocationWithParents | null | undefined = location;
  while (cursor) {
    parts.unshift(cursor.name);
    cursor = cursor.parent;
  }
  return parts.join(' › ');
}

type SummaryRow = Prisma.WorkOrderGetPayload<{ include: typeof SUMMARY_INCLUDE }>;
type DetailRow = Prisma.WorkOrderGetPayload<{ include: typeof DETAIL_INCLUDE }>;

function toSummaryDto(
  row: SummaryRow,
  calendar: BusinessCalendar | null,
  now: Date,
): WorkOrderSummaryDto {
  const evaluation =
    calendar !== null
      ? calendar.evaluateStatus(
          {
            slaCalendar: row.slaCalendar as CalendarKind,
            responseTargetMinutes: row.responseTargetMinutes,
            resolutionTargetMinutes: row.resolutionTargetMinutes,
            atRiskThresholdPercent: row.atRiskThresholdPercent,
            responseDueAt: row.responseDueAt,
            resolutionDueAt: row.resolutionDueAt,
            respondedAt: row.respondedAt,
            resolvedAt: row.resolvedAt,
            holdStartedAt: row.holdStartedAt,
            pausedWorkingMinutes: row.pausedWorkingMinutes,
          },
          row.status as WorkOrderStatus,
          now,
        )
      : null;

  return {
    id: row.id,
    number: row.number,
    formattedNumber: formatWorkOrderNumber(row.number),
    title: row.title,
    source: row.source as WorkOrderSource,
    priority: row.priority as Priority,
    status: row.status as WorkOrderStatus,
    version: row.version,
    location: {
      id: row.location.id,
      name: row.location.name,
      code: row.location.code,
      breadcrumb: buildLocationBreadcrumb(row.location),
    },
    asset: row.asset
      ? {
        id: row.asset.id,
        name: row.asset.name,
        serialNumber: row.asset.serialNumber,
        status: row.asset.status as AssetStatus,
      }
      : null,
    category: row.category
      ? { id: row.category.id, name: row.category.name }
      : null,
    requester: row.requester
      ? {
        id: row.requester.id,
        name: row.requester.name,
        email: row.requester.email,
      }
      : null,
    assignee: row.assignee
      ? {
        id: row.assignee.id,
        name: row.assignee.name,
        email: row.assignee.email,
      }
      : null,
    sla: {
      slaCalendar: row.slaCalendar as CalendarKind,
      responseTargetMinutes: row.responseTargetMinutes,
      resolutionTargetMinutes: row.resolutionTargetMinutes,
      atRiskThresholdPercent: row.atRiskThresholdPercent,
      responseDueAt: row.responseDueAt.toISOString(),
      resolutionDueAt: row.resolutionDueAt.toISOString(),
      respondedAt: row.respondedAt?.toISOString() ?? null,
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
      holdStartedAt: row.holdStartedAt?.toISOString() ?? null,
      pausedWorkingMinutes: row.pausedWorkingMinutes,
      ...(evaluation
        ? {
            status: evaluation.status,
            responseStatus: evaluation.responseStatus,
            remainingWorkingMinutes: evaluation.remainingWorkingMinutes,
            responseAtRiskAt: evaluation.responseAtRiskAt.toISOString(),
            resolutionAtRiskAt: evaluation.resolutionAtRiskAt.toISOString(),
          }
        : {}),
      responseAtRiskNotifiedAt: row.responseAtRiskNotifiedAt?.toISOString() ?? null,
      responseBreachedNotifiedAt: row.responseBreachedNotifiedAt?.toISOString() ?? null,
      resolutionAtRiskNotifiedAt: row.resolutionAtRiskNotifiedAt?.toISOString() ?? null,
      resolutionBreachedNotifiedAt: row.resolutionBreachedNotifiedAt?.toISOString() ?? null,
    },
    scheduleId: row.scheduleId ?? null,
    scheduledFor: row.scheduledFor
      ? row.scheduledFor.toISOString().slice(0, 10)
      : null,
    checklistRequiredDone: row.checklist.filter(
      (item) => item.required && item.done,
    ).length,
    checklistRequiredTotal: row.checklist.filter((item) => item.required).length,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toChecklistItemDto(item: {
  id: string;
  position: number;
  label: string;
  required: boolean;
  done: boolean;
  doneAt: Date | null;
  doneById: string | null;
}): ChecklistItemDto {
  return {
    id: item.id,
    position: item.position,
    label: item.label,
    required: item.required,
    done: item.done,
    doneAt: item.doneAt?.toISOString() ?? null,
    doneById: item.doneById,
  };
}

function toCommentDto(row: {
  id: string;
  workOrderId: string;
  body: string;
  createdAt: Date;
  author: { id: string; name: string; email: string };
}): CommentDto {
  return {
    id: row.id,
    workOrderId: row.workOrderId,
    author: {
      id: row.author.id,
      name: row.author.name,
      email: row.author.email,
    },
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  };
}

function toAttachmentDto(row: {
  id: string;
  workOrderId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: Date;
  uploadedBy: { id: string; name: string; email: string };
}): AttachmentDto {
  return {
    id: row.id,
    workOrderId: row.workOrderId,
    fileName: row.fileName,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    uploadedBy: {
      id: row.uploadedBy.id,
      name: row.uploadedBy.name,
      email: row.uploadedBy.email,
    },
    downloadUrl: `/work-orders/${row.workOrderId}/attachments/${row.id}`,
    createdAt: row.createdAt.toISOString(),
  };
}

function toDetailDto(
  row: DetailRow,
  actorNames: ReadonlyMap<string, string>,
  calendar: BusinessCalendar | null,
  now: Date,
): WorkOrderDetailDto {
  return {
    ...toSummaryDto(row, calendar, now),
    description: row.description,
    holdReason: row.holdReason,
    completionNotes: row.completionNotes,
    scheduleTitle: row.schedule?.title ?? null,
    checklist: row.checklist.map(toChecklistItemDto),
    history: row.history.map((entry) => ({
      id: entry.id,
      fromStatus: (entry.fromStatus as WorkOrderStatus | null) ?? null,
      toStatus: entry.toStatus as WorkOrderStatus,
      actorId: entry.actorId,
      actorName:
        entry.actorId === null
          ? 'System'
          : (actorNames.get(entry.actorId) ?? 'Unknown user'),
      reason: entry.reason,
      createdAt: entry.createdAt.toISOString(),
    })),
    comments: row.comments.map(toCommentDto),
    attachments: row.attachments.map(toAttachmentDto),
  };
}

function isScheduleOccurrenceConflict(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const target = error.meta?.target;
  if (target === undefined || target === null) {
    return true;
  }
  const fields = Array.isArray(target) ? target.map(String) : [String(target)];
  return fields.some(
    (field) => field.includes('scheduleId') || field.includes('scheduledFor'),
  );
}

@Injectable()
export class PrismaWorkOrderRepository extends WorkOrderRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly slaConfig: SlaConfigRepository,
    private readonly clock: Clock,
  ) {
    super();
  }

  async findById(id: string): Promise<WorkOrder | null> {
    const row = await this.prisma.workOrder.findUnique({
      where: { id },
      include: {
        checklist: {
          orderBy: { position: 'asc' },
        },
      },
    });
    if (!row) return null;
    return new WorkOrder({
      id: row.id,
      number: row.number,
      title: row.title,
      description: row.description,
      source: row.source as WorkOrderSource,
      priority: row.priority as Priority,
      status: row.status as WorkOrderStatus,
      categoryId: row.categoryId,
      locationId: row.locationId,
      assetId: row.assetId,
      requesterId: row.requesterId,
      assigneeId: row.assigneeId,
      holdReason: row.holdReason,
      completionNotes: row.completionNotes,
      scheduleId: row.scheduleId,
      scheduledFor: row.scheduledFor,
      sla: {
        slaCalendar: row.slaCalendar as CalendarKind,
        responseTargetMinutes: row.responseTargetMinutes,
        resolutionTargetMinutes: row.resolutionTargetMinutes,
        atRiskThresholdPercent: row.atRiskThresholdPercent,
        responseDueAt: row.responseDueAt,
        resolutionDueAt: row.resolutionDueAt,
        respondedAt: row.respondedAt,
        resolvedAt: row.resolvedAt,
        holdStartedAt: row.holdStartedAt,
        pausedWorkingMinutes: row.pausedWorkingMinutes,
      },
      checklist: row.checklist.map((item) => ({
        id: item.id,
        position: item.position,
        label: item.label,
        required: item.required,
        done: item.done,
        doneAt: item.doneAt,
        doneById: item.doneById,
      })),
      version: row.version,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }

  async findDetailById(id: string): Promise<WorkOrderDetailDto | null> {
    const row = await this.prisma.workOrder.findUnique({
      where: { id },
      include: DETAIL_INCLUDE,
    });
    if (!row) return null;
    const [actorNames, calendar] = await Promise.all([
      this.loadActorNames(this.prisma, row.history),
      this.loadBusinessCalendar(),
    ]);
    return toDetailDto(row, actorNames, calendar, this.clock.now());
  }

  async list(
    filter: ListWorkOrdersFilter,
  ): Promise<PaginatedWorkOrdersResponseDto> {
    const where: Prisma.WorkOrderWhereInput = {};
    if (filter.status) where.status = filter.status;
    if (filter.priority) where.priority = filter.priority;
    if (filter.assigneeId) where.assigneeId = filter.assigneeId;
    if (filter.requesterId) where.requesterId = filter.requesterId;
    if (filter.locationId) where.locationId = filter.locationId;
    if (filter.assetId) where.assetId = filter.assetId;

    if (filter.search) {
      const q = filter.search.trim();
      const numberMatch = /^(?:WO-)?0*(\d+)$/i.exec(q);
      const orConditions: Prisma.WorkOrderWhereInput[] = [
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ];
      if (numberMatch) {
        const parsed = Number.parseInt(numberMatch[1], 10);
        if (Number.isSafeInteger(parsed) && parsed > 0) {
          orConditions.push({ number: parsed });
        }
      }
      where.OR = orConditions;
    }

    const skip = (filter.page - 1) * filter.pageSize;
    const [rows, total, calendar] = await Promise.all([
      this.prisma.workOrder.findMany({
        where,
        include: SUMMARY_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take: filter.pageSize,
      }),
      this.prisma.workOrder.count({ where }),
      this.loadBusinessCalendar(),
    ]);
    const now = this.clock.now();

    return {
      items: rows.map((row) => toSummaryDto(row, calendar, now)),
      total,
      page: filter.page,
      pageSize: filter.pageSize,
    };
  }

  async createWithHistory(
    workOrder: WorkOrder,
    historyEntry: StatusHistoryWriteEntry,
  ): Promise<WorkOrderDetailDto> {
    const calendar = await this.loadBusinessCalendar();
    return this.prisma.$transaction(async (tx) => {
      const sla = workOrder.sla;
      await tx.workOrder.create({
        data: {
          id: workOrder.id,
          title: workOrder.title,
          description: workOrder.description,
          source: workOrder.source,
          priority: workOrder.priority,
          status: workOrder.status,
          categoryId: workOrder.categoryId,
          locationId: workOrder.locationId,
          assetId: workOrder.assetId,
          requesterId: workOrder.requesterId,
          assigneeId: workOrder.assigneeId,
          slaCalendar: sla.slaCalendar,
          responseTargetMinutes: sla.responseTargetMinutes,
          resolutionTargetMinutes: sla.resolutionTargetMinutes,
          atRiskThresholdPercent: sla.atRiskThresholdPercent,
          responseDueAt: sla.responseDueAt,
          resolutionDueAt: sla.resolutionDueAt,
          respondedAt: sla.respondedAt,
          resolvedAt: sla.resolvedAt,
          holdStartedAt: sla.holdStartedAt,
          pausedWorkingMinutes: sla.pausedWorkingMinutes,
          version: workOrder.version,
          createdAt: workOrder.createdAt,
          updatedAt: workOrder.updatedAt,
        },
      });

      await tx.workOrderStatusHistory.create({
        data: {
          workOrderId: workOrder.id,
          fromStatus: historyEntry.fromStatus,
          toStatus: historyEntry.toStatus,
          actorId: historyEntry.actorId,
          reason: historyEntry.reason ?? null,
          createdAt: historyEntry.createdAt,
        },
      });

      const created = await tx.workOrder.findUniqueOrThrow({
        where: { id: workOrder.id },
        include: DETAIL_INCLUDE,
      });
      const actorNames = await this.loadActorNames(tx, created.history);
      return toDetailDto(created, actorNames, calendar, this.clock.now());
    });
  }

  async createPreventiveIfAbsent(
    workOrder: WorkOrder,
    historyEntry: StatusHistoryWriteEntry,
  ): Promise<CreatePreventiveIfAbsentResult> {
    const calendar = await this.loadBusinessCalendar();
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const sla = workOrder.sla;
        await tx.workOrder.create({
          data: {
            id: workOrder.id,
            title: workOrder.title,
            description: workOrder.description,
            source: workOrder.source,
            priority: workOrder.priority,
            status: workOrder.status,
            categoryId: workOrder.categoryId,
            locationId: workOrder.locationId,
            assetId: workOrder.assetId,
            requesterId: workOrder.requesterId,
            assigneeId: workOrder.assigneeId,
            scheduleId: workOrder.scheduleId,
            scheduledFor: workOrder.scheduledFor,
            slaCalendar: sla.slaCalendar,
            responseTargetMinutes: sla.responseTargetMinutes,
            resolutionTargetMinutes: sla.resolutionTargetMinutes,
            atRiskThresholdPercent: sla.atRiskThresholdPercent,
            responseDueAt: sla.responseDueAt,
            resolutionDueAt: sla.resolutionDueAt,
            respondedAt: sla.respondedAt,
            resolvedAt: sla.resolvedAt,
            holdStartedAt: sla.holdStartedAt,
            pausedWorkingMinutes: sla.pausedWorkingMinutes,
            version: workOrder.version,
            createdAt: workOrder.createdAt,
            updatedAt: workOrder.updatedAt,
          },
        });

        const checklist = workOrder.checklist;
        if (checklist.length > 0) {
          await tx.checklistItem.createMany({
            data: checklist.map((item) => ({
              id: item.id,
              workOrderId: workOrder.id,
              position: item.position,
              label: item.label,
              required: item.required,
              done: item.done,
              doneAt: item.doneAt,
              doneById: item.doneById,
            })),
          });
        }

        await tx.workOrderStatusHistory.create({
          data: {
            workOrderId: workOrder.id,
            fromStatus: historyEntry.fromStatus,
            toStatus: historyEntry.toStatus,
            actorId: historyEntry.actorId,
            reason: historyEntry.reason ?? null,
            createdAt: historyEntry.createdAt,
          },
        });

        const row = await tx.workOrder.findUniqueOrThrow({
          where: { id: workOrder.id },
          include: DETAIL_INCLUDE,
        });
        const actorNames = await this.loadActorNames(tx, row.history);
        return toDetailDto(row, actorNames, calendar, this.clock.now());
      });

      return { created: true, workOrder: created };
    } catch (error) {
      if (isScheduleOccurrenceConflict(error)) {
        return { created: false };
      }
      throw error;
    }
  }

  async updateWithHistory(
    input: UpdateWorkOrderWithHistoryInput,
  ): Promise<WorkOrderDetailDto> {
    const calendar = await this.loadBusinessCalendar();
    return this.prisma.$transaction(async (tx) => {
      const data: Prisma.WorkOrderUncheckedUpdateManyInput = {
        status: input.data.status,
        priority: input.data.priority,
        assigneeId: input.data.assigneeId,
        updatedAt: input.data.updatedAt,
        version: { increment: 1 },
      };
      if (input.data.holdReason !== undefined) {
        data.holdReason = input.data.holdReason;
      }
      if (input.data.completionNotes !== undefined) {
        data.completionNotes = input.data.completionNotes;
      }
      if (input.data.respondedAt !== undefined) {
        data.respondedAt = input.data.respondedAt;
      }
      if (input.data.resolvedAt !== undefined) {
        data.resolvedAt = input.data.resolvedAt;
      }
      if (input.data.holdStartedAt !== undefined) {
        data.holdStartedAt = input.data.holdStartedAt;
      }
      if (input.data.pausedWorkingMinutes !== undefined) {
        data.pausedWorkingMinutes = input.data.pausedWorkingMinutes;
      }
      if (input.data.resolutionDueAt !== undefined) {
        data.resolutionDueAt = input.data.resolutionDueAt;
      }

      const updated = await tx.workOrder.updateMany({
        where: { id: input.id, version: input.expectedVersion },
        data,
      });

      if (updated.count === 0) {
        const exists = await tx.workOrder.findUnique({
          where: { id: input.id },
          select: { id: true },
        });
        if (!exists) {
          throw new WorkOrderNotFoundError(input.id);
        }
        throw new VersionConflictError();
      }

      if (input.historyEntry) {
        await tx.workOrderStatusHistory.create({
          data: {
            workOrderId: input.id,
            fromStatus: input.historyEntry.fromStatus,
            toStatus: input.historyEntry.toStatus,
            actorId: input.historyEntry.actorId,
            reason: input.historyEntry.reason ?? null,
            createdAt: input.historyEntry.createdAt,
          },
        });
      }

      const row = await tx.workOrder.findUniqueOrThrow({
        where: { id: input.id },
        include: DETAIL_INCLUDE,
      });
      const actorNames = await this.loadActorNames(tx, row.history);
      return toDetailDto(row, actorNames, calendar, this.clock.now());
    });
  }

  async updateChecklistItem(
    input: UpdateChecklistItemInput,
  ): Promise<ChecklistItemDto> {
    const updated = await this.prisma.checklistItem.updateMany({
      where: {
        id: input.itemId,
        workOrderId: input.workOrderId,
      },
      data: {
        done: input.done,
        doneAt: input.doneAt,
        doneById: input.doneById,
      },
    });

    if (updated.count === 0) {
      throw new ChecklistItemNotFoundError(input.itemId);
    }

    const row = await this.prisma.checklistItem.findUniqueOrThrow({
      where: { id: input.itemId },
    });
    return toChecklistItemDto(row);
  }

  async addComment(input: AddCommentInput): Promise<CommentDto> {
    const row = await this.prisma.comment.create({
      data: {
        workOrderId: input.workOrderId,
        authorId: input.authorId,
        body: input.body,
        createdAt: input.createdAt,
      },
      include: {
        author: {
          select: { id: true, name: true, email: true },
        },
      },
    });
    return toCommentDto(row);
  }

  async countAttachments(workOrderId: string): Promise<number> {
    return this.prisma.attachment.count({
      where: { workOrderId },
    });
  }

  async createAttachment(input: CreateAttachmentInput): Promise<AttachmentDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "WorkOrder" WHERE id = ${input.workOrderId}::uuid FOR UPDATE`;

      const existingCount = await tx.attachment.count({
        where: { workOrderId: input.workOrderId },
      });
      if (existingCount >= MAX_ATTACHMENTS_PER_WORK_ORDER) {
        throw new AttachmentLimitReachedError(MAX_ATTACHMENTS_PER_WORK_ORDER);
      }

      const row = await tx.attachment.create({
        data: {
          id: input.id,
          workOrderId: input.workOrderId,
          uploadedById: input.uploadedById,
          storageKey: input.storageKey,
          fileName: input.fileName,
          contentType: input.contentType,
          sizeBytes: input.sizeBytes,
          createdAt: input.createdAt,
        },
        include: {
          uploadedBy: {
            select: { id: true, name: true, email: true },
          },
        },
      });
      return toAttachmentDto(row);
    });
  }

  async findAttachmentById(
    workOrderId: string,
    attachmentId: string,
  ): Promise<AttachmentRecord | null> {
    const row = await this.prisma.attachment.findFirst({
      where: { id: attachmentId, workOrderId },
    });
    if (!row) return null;
    return {
      id: row.id,
      workOrderId: row.workOrderId,
      uploadedById: row.uploadedById,
      storageKey: row.storageKey,
      fileName: row.fileName,
      contentType: row.contentType,
      sizeBytes: row.sizeBytes,
      createdAt: row.createdAt,
    };
  }

  async deleteAttachment(
    workOrderId: string,
    attachmentId: string,
  ): Promise<void> {
    const deleted = await this.prisma.attachment.deleteMany({
      where: { id: attachmentId, workOrderId },
    });
    if (deleted.count === 0) {
      throw new AttachmentNotFoundError(attachmentId);
    }
  }

  private async loadBusinessCalendar(): Promise<BusinessCalendar | null> {
    const setting = await this.slaConfig.findCalendar();
    if (!setting) {
      return null;
    }
    return new BusinessCalendar(setting, CalendarKind.BUSINESS_HOURS);
  }

  private async loadActorNames(
    client: Pick<Prisma.TransactionClient, 'user'>,
    history: readonly { actorId: string | null }[],
  ): Promise<Map<string, string>> {
    const actorIds = [
      ...new Set(
        history
          .map((h) => h.actorId)
          .filter((actorId): actorId is string => actorId !== null),
      ),
    ];
    if (actorIds.length === 0) {
      return new Map();
    }
    const users = await client.user.findMany({
      where: { id: { in: actorIds } },
      select: { id: true, name: true },
    });
    return new Map(users.map((u) => [u.id, u.name]));
  }
}
