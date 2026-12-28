jest.mock('../../../generated/prisma/client', () => {
  class PrismaClientKnownRequestError extends Error {
    code: string;
    meta?: Record<string, unknown>;
    constructor(
      message: string,
      options: { code: string; meta?: Record<string, unknown> },
    ) {
      super(message);
      this.name = 'PrismaClientKnownRequestError';
      this.code = options.code;
      this.meta = options.meta;
    }
  }
  return {
    Prisma: { PrismaClientKnownRequestError },
    PrismaClient: class {},
  };
});

import {
  AssetStatus,
  CalendarKind,
  Priority,
  WorkOrderSource,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';
import { Prisma } from '../../../generated/prisma/client';
import type { Clock } from '../../../shared/domain/clock.port';
import type { PrismaService } from '../../../shared/infrastructure/prisma.service';
import type { SlaConfigRepository } from '../../sla/application/ports/sla-config.repository';
import { WorkOrder } from '../domain/work-order.aggregate';
import { PrismaWorkOrderRepository } from './prisma-work-order.repository';

const NOW = new Date('2026-04-15T06:00:00.000Z');
const SCHEDULED_FOR = new Date('2026-04-15T00:00:00.000Z');

function makePreventiveOrder(): WorkOrder {
  return WorkOrder.createPreventive({
    id: '00000000-0000-4000-8000-000000000010',
    title: 'Monthly HVAC check',
    description: 'Inspect filters',
    locationId: '00000000-0000-4000-8000-000000000001',
    assetId: '00000000-0000-4000-8000-000000000002',
    priority: Priority.MEDIUM,
    scheduleId: '00000000-0000-4000-8000-000000000003',
    scheduledFor: SCHEDULED_FOR,
    sla: {
      slaCalendar: CalendarKind.ALWAYS_ON,
      responseTargetMinutes: 240,
      resolutionTargetMinutes: 1440,
      atRiskThresholdPercent: 80,
      responseDueAt: new Date('2026-04-15T10:00:00.000Z'),
      resolutionDueAt: new Date('2026-04-16T06:00:00.000Z'),
      respondedAt: null,
      resolvedAt: null,
      holdStartedAt: null,
      pausedWorkingMinutes: 0,
    },
    checklist: [],
    now: NOW,
  });
}

function makeDetailRow(actorId: string | null) {
  return {
    id: '00000000-0000-4000-8000-000000000010',
    number: 10,
    title: 'Monthly HVAC check',
    description: 'Inspect filters',
    source: WorkOrderSource.PREVENTIVE,
    priority: Priority.MEDIUM,
    status: WorkOrderStatus.NEW,
    version: 0,
    categoryId: null,
    locationId: '00000000-0000-4000-8000-000000000001',
    assetId: '00000000-0000-4000-8000-000000000002',
    requesterId: null,
    assigneeId: null,
    holdReason: null,
    completionNotes: null,
    scheduleId: '00000000-0000-4000-8000-000000000003',
    scheduledFor: SCHEDULED_FOR,
    slaCalendar: CalendarKind.ALWAYS_ON,
    responseTargetMinutes: 240,
    resolutionTargetMinutes: 1440,
    atRiskThresholdPercent: 80,
    responseDueAt: new Date('2026-04-15T10:00:00.000Z'),
    resolutionDueAt: new Date('2026-04-16T06:00:00.000Z'),
    respondedAt: null,
    resolvedAt: null,
    holdStartedAt: null,
    pausedWorkingMinutes: 0,
    responseAtRiskNotifiedAt: null,
    responseBreachedNotifiedAt: null,
    resolutionAtRiskNotifiedAt: null,
    resolutionBreachedNotifiedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    location: {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Plant A',
      code: 'PA',
      parent: null,
    },
    asset: {
      id: '00000000-0000-4000-8000-000000000002',
      name: 'HVAC-1',
      serialNumber: 'SN-1',
      status: AssetStatus.ACTIVE,
    },
    category: null,
    requester: null,
    assignee: null,
    checklist: [],
    history: [
      {
        id: '00000000-0000-4000-8000-000000000099',
        workOrderId: '00000000-0000-4000-8000-000000000010',
        fromStatus: null,
        toStatus: WorkOrderStatus.NEW,
        actorId,
        reason: 'Generated from schedule',
        createdAt: NOW,
      },
    ],
    comments: [],
    attachments: [],
  };
}

function makePrismaError(code: string, meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code,
    clientVersion: '7.10.1',
    meta,
  });
}

describe('PrismaWorkOrderRepository', () => {
  const slaConfig = {
    findCalendar: jest.fn(async () => null),
  } as unknown as SlaConfigRepository;
  const clock: Clock = { now: () => NOW };

  describe('createPreventiveIfAbsent', () => {
    const historyEntry = {
      fromStatus: null,
      toStatus: WorkOrderStatus.NEW,
      actorId: null,
      reason: 'Generated from schedule',
      createdAt: NOW,
    };

    it('returns { created: false } on P2002 for (scheduleId, scheduledFor)', async () => {
      const prisma = {
        $transaction: jest.fn(async () => {
          throw makePrismaError('P2002', {
            target: ['scheduleId', 'scheduledFor'],
          });
        }),
      } as unknown as PrismaService;

      const repo = new PrismaWorkOrderRepository(prisma, slaConfig, clock);
      const result = await repo.createPreventiveIfAbsent(
        makePreventiveOrder(),
        historyEntry,
      );

      expect(result).toEqual({ created: false });
    });

    it('returns { created: false } on P2002 when meta.target is absent', async () => {
      const prisma = {
        $transaction: jest.fn(async () => {
          throw makePrismaError('P2002');
        }),
      } as unknown as PrismaService;

      const repo = new PrismaWorkOrderRepository(prisma, slaConfig, clock);
      const result = await repo.createPreventiveIfAbsent(
        makePreventiveOrder(),
        historyEntry,
      );

      expect(result).toEqual({ created: false });
    });

    it('rethrows P2002 when meta.target names a different unique field', async () => {
      const err = makePrismaError('P2002', { target: ['id'] });
      const prisma = {
        $transaction: jest.fn(async () => {
          throw err;
        }),
      } as unknown as PrismaService;

      const repo = new PrismaWorkOrderRepository(prisma, slaConfig, clock);
      await expect(
        repo.createPreventiveIfAbsent(makePreventiveOrder(), historyEntry),
      ).rejects.toBe(err);
    });

    it('rethrows non-P2002 Prisma errors', async () => {
      const err = makePrismaError('P2003', { target: ['assetId'] });
      const prisma = {
        $transaction: jest.fn(async () => {
          throw err;
        }),
      } as unknown as PrismaService;

      const repo = new PrismaWorkOrderRepository(prisma, slaConfig, clock);
      await expect(
        repo.createPreventiveIfAbsent(makePreventiveOrder(), historyEntry),
      ).rejects.toBe(err);
    });
  });

  describe('findDetailById null actorId handling', () => {
    it('maps null history actorId to "System" without querying user.findMany', async () => {
      const userFindMany = jest.fn(async () => []);
      const prisma = {
        workOrder: {
          findUnique: jest.fn(async () => makeDetailRow(null)),
        },
        user: {
          findMany: userFindMany,
        },
      } as unknown as PrismaService;

      const repo = new PrismaWorkOrderRepository(prisma, slaConfig, clock);
      const detail = await repo.findDetailById(
        '00000000-0000-4000-8000-000000000010',
      );

      expect(detail?.history).toHaveLength(1);
      expect(detail?.history[0].actorId).toBeNull();
      expect(detail?.history[0].actorName).toBe('System');
      expect(userFindMany).not.toHaveBeenCalled();
    });
  });
});
