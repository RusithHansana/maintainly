import type { WorkOrderDetailDto } from '@maintainly/contracts';
import {
  AssetStatus,
  CalendarKind,
  IntervalUnit,
  Priority,
  WorkOrderSource,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';
import type { Logger } from 'nestjs-pino';
import type { Clock } from '../../../../shared/domain/clock.port';
import type { SlaConfigRepository } from '../../../sla/application/ports/sla-config.repository';
import { WORK_ORDER_EVENTS } from '../../../work-orders/application/domain-events';
import type { SlaClockPort } from '../../../work-orders/application/sla-clock.port';
import type { WorkOrderEventPublisher } from '../../../work-orders/application/work-order-event-publisher.port';
import type {
  CreatePreventiveIfAbsentResult,
  StatusHistoryWriteEntry,
  WorkOrderRepository,
} from '../../../work-orders/application/work-order.repository';
import type { SlaSnapshot } from '../../../work-orders/domain/sla-snapshot';
import type { WorkOrder } from '../../../work-orders/domain/work-order.aggregate';
import type {
  DueMaintenanceSchedule,
  MaintenanceScheduleRepository,
} from '../ports/maintenance-schedule.repository';
import { RunPreventiveGenerationUseCase } from './run-preventive-generation.use-case';

const NOW = new Date('2026-04-15T06:00:00.000Z');

const SAMPLE_SLA: SlaSnapshot = {
  slaCalendar: CalendarKind.BUSINESS_HOURS,
  responseTargetMinutes: 240,
  resolutionTargetMinutes: 1440,
  atRiskThresholdPercent: 80,
  responseDueAt: new Date('2026-04-15T10:00:00.000Z'),
  resolutionDueAt: new Date('2026-04-16T06:00:00.000Z'),
  respondedAt: null,
  resolvedAt: null,
  holdStartedAt: null,
  pausedWorkingMinutes: 0,
};

function makeSchedule(
  overrides: Partial<DueMaintenanceSchedule> = {},
): DueMaintenanceSchedule {
  return {
    id: 'sched-1',
    assetId: 'asset-1',
    assetStatus: AssetStatus.ACTIVE,
    locationId: 'loc-1',
    title: 'Monthly HVAC filter inspection',
    description: 'Inspect and replace filters.',
    priority: Priority.MEDIUM,
    intervalValue: 1,
    intervalUnit: IntervalUnit.MONTH,
    leadTimeDays: 7,
    nextDueDate: '2026-04-15',
    checklistTemplate: [
      { label: 'Inspect filter housing', required: true },
      { label: 'Log differential pressure', required: false },
    ],
    active: true,
    ...overrides,
  };
}

function makeDetailDto(wo: WorkOrder): WorkOrderDetailDto {
  return {
    id: wo.id,
    number: 42,
    formattedNumber: 'WO-0042',
    title: wo.title,
    description: wo.description,
    source: wo.source,
    priority: wo.priority,
    status: wo.status,
    version: wo.version,
    holdReason: null,
    completionNotes: null,
    location: { id: wo.locationId, name: 'Plant A', code: 'PA', breadcrumb: 'Plant A' },
    asset: wo.assetId
      ? { id: wo.assetId, name: 'HVAC-1', serialNumber: 'SN-1', status: AssetStatus.ACTIVE }
      : null,
    category: null,
    requester: null,
    assignee: null,
    sla: {
      slaCalendar: wo.sla.slaCalendar,
      responseTargetMinutes: wo.sla.responseTargetMinutes,
      resolutionTargetMinutes: wo.sla.resolutionTargetMinutes,
      atRiskThresholdPercent: wo.sla.atRiskThresholdPercent,
      responseDueAt: wo.sla.responseDueAt.toISOString(),
      resolutionDueAt: wo.sla.resolutionDueAt.toISOString(),
      respondedAt: null,
      resolvedAt: null,
      holdStartedAt: null,
      pausedWorkingMinutes: 0,
    },
    checklist: [],
    history: [],
    comments: [],
    attachments: [],
    createdAt: wo.createdAt.toISOString(),
    updatedAt: wo.updatedAt.toISOString(),
  };
}

function createHarness(options: {
  schedules: DueMaintenanceSchedule[];
  calendarTimeZone?: string | null;
  createBehavior?: (
    wo: WorkOrder,
    history: StatusHistoryWriteEntry,
  ) => Promise<CreatePreventiveIfAbsentResult>;
}) {
  const advanced: Array<{ scheduleId: string; nextDueDate: string }> = [];
  const publishedEvents: unknown[] = [];
  const createdCalls: Array<{ wo: WorkOrder; history: StatusHistoryWriteEntry }> = [];
  const warnings: unknown[] = [];
  const errors: unknown[] = [];

  const scheduleRepo: Pick<
    MaintenanceScheduleRepository,
    'findDueActiveSchedules' | 'advanceNextDueDate'
  > = {
    findDueActiveSchedules: jest.fn(async () => options.schedules),
    advanceNextDueDate: jest.fn(async (scheduleId: string, nextDueDate: string) => {
      advanced.push({ scheduleId, nextDueDate });
    }),
  };

  const workOrderRepo: Pick<WorkOrderRepository, 'createPreventiveIfAbsent'> = {
    createPreventiveIfAbsent: jest.fn(async (wo, history) => {
      createdCalls.push({ wo, history });
      if (options.createBehavior) {
        return options.createBehavior(wo, history);
      }
      return { created: true, workOrder: makeDetailDto(wo) };
    }),
  };

  const eventPublisher: Pick<WorkOrderEventPublisher, 'publish' | 'publishAll'> = {
    publish: jest.fn((event) => {
      publishedEvents.push(event);
    }),
    publishAll: jest.fn(),
  };

  const slaClock: SlaClockPort = {
    computeInitialSnapshot: jest.fn(async () => SAMPLE_SLA),
    onStarted: jest.fn(async (s) => s),
    onHeld: jest.fn(async (s) => s),
    onResumed: jest.fn(async (s) => s),
    onCompleted: jest.fn(async (s) => s),
    onRejected: jest.fn(async (s) => s),
  };

  const slaConfig: Pick<SlaConfigRepository, 'findCalendar'> = {
    findCalendar: jest.fn(async () =>
      options.calendarTimeZone === null
        ? null
        : {
            id: 1,
            workingDays: [1, 2, 3, 4, 5],
            startMinute: 480,
            endMinute: 1020,
            timeZone: options.calendarTimeZone ?? 'UTC',
            updatedAt: NOW,
          },
    ),
  };

  const clock: Clock = { now: () => NOW };
  const logger = {
    warn: jest.fn((...args: unknown[]) => warnings.push(args)),
    error: jest.fn((...args: unknown[]) => errors.push(args)),
  } as unknown as Logger;

  const useCase = new RunPreventiveGenerationUseCase(
    scheduleRepo as MaintenanceScheduleRepository,
    workOrderRepo as WorkOrderRepository,
    eventPublisher as WorkOrderEventPublisher,
    slaClock,
    slaConfig as SlaConfigRepository,
    clock,
    logger,
  );

  return {
    useCase,
    advanced,
    publishedEvents,
    createdCalls,
    warnings,
    errors,
    slaClock,
  };
}

describe('RunPreventiveGenerationUseCase', () => {
  it('handles mixed batch: created, duplicate (P2002), retired skip, and per-schedule error', async () => {
    const activeDue = makeSchedule({ id: 'sched-created', nextDueDate: '2026-04-15' });
    const duplicate = makeSchedule({ id: 'sched-dup', nextDueDate: '2026-01-01' });
    const retired = makeSchedule({
      id: 'sched-retired',
      assetStatus: AssetStatus.RETIRED,
      nextDueDate: '2026-04-10',
    });
    const failing = makeSchedule({ id: 'sched-fail', nextDueDate: '2026-04-15' });

    const harness = createHarness({
      schedules: [activeDue, duplicate, retired, failing],
      createBehavior: async (wo) => {
        if (wo.scheduleId === 'sched-dup') {
          return { created: false };
        }
        if (wo.scheduleId === 'sched-fail') {
          throw new Error('database timeout');
        }
        return { created: true, workOrder: makeDetailDto(wo) };
      },
    });

    const result = await harness.useCase.execute();

    expect(result).toEqual({
      runAt: NOW.toISOString(),
      businessDate: '2026-04-15',
      evaluated: 4,
      created: 1,
      skippedExisting: 1,
      skippedRetired: 1,
      errors: 1,
    });

    // Created work order has PREVENTIVE source, NEW status, null requester, checklist, and UTC midnight scheduledFor
    const createdCall = harness.createdCalls.find((c) => c.wo.scheduleId === 'sched-created');
    expect(createdCall).toBeDefined();
    expect(createdCall!.wo.source).toBe(WorkOrderSource.PREVENTIVE);
    expect(createdCall!.wo.status).toBe(WorkOrderStatus.NEW);
    expect(createdCall!.wo.requesterId).toBeNull();
    expect(createdCall!.wo.checklist).toHaveLength(2);
    expect(createdCall!.wo.scheduledFor?.toISOString()).toBe('2026-04-15T00:00:00.000Z');
    expect(createdCall!.history.actorId).toBeNull();

    // Advances nextDueDate for BOTH created and duplicate (catching up missed runs)
    expect(harness.advanced).toEqual([
      { scheduleId: 'sched-created', nextDueDate: '2026-05-15' },
      { scheduleId: 'sched-dup', nextDueDate: '2026-05-01' },
    ]);

    // Publishes WORK_ORDER_EVENTS.CREATED ONLY for the newly created row with actorId: null
    expect(harness.publishedEvents).toHaveLength(1);
    expect(harness.publishedEvents[0]).toMatchObject({
      name: WORK_ORDER_EVENTS.CREATED,
      payload: {
        number: 42,
        priority: Priority.MEDIUM,
        status: WorkOrderStatus.NEW,
        actorId: null,
        occurredAt: NOW.toISOString(),
      },
    });

    expect(harness.warnings).toHaveLength(1);
    expect(harness.errors).toHaveLength(1);
  });

  it('falls back to UTC and logs a warning when business calendar setting is missing', async () => {
    const harness = createHarness({
      schedules: [],
      calendarTimeZone: null,
    });

    const result = await harness.useCase.execute();

    expect(result.businessDate).toBe('2026-04-15');
    expect(result.evaluated).toBe(0);
    expect(harness.warnings).toHaveLength(1);
  });

  it('publishes CREATED even if advanceNextDueDate fails after commit', async () => {
    const schedule = makeSchedule({ id: 'sched-adv-fail', nextDueDate: '2026-04-15' });
    const harness = createHarness({ schedules: [schedule] });
    const failingRepo = {
      findDueActiveSchedules: jest.fn(async () => [schedule]),
      advanceNextDueDate: jest.fn(async () => {
        throw new Error('advance failed');
      }),
    };
    const workOrderRepo: Pick<WorkOrderRepository, 'createPreventiveIfAbsent'> = {
      createPreventiveIfAbsent: jest.fn(async (wo) => ({
        created: true,
        workOrder: makeDetailDto(wo),
      })),
    };
    const publishedEvents: unknown[] = [];
    const eventPublisher: Pick<WorkOrderEventPublisher, 'publish' | 'publishAll'> = {
      publish: jest.fn((event) => {
        publishedEvents.push(event);
      }),
      publishAll: jest.fn(),
    };
    const logger = {
      warn: jest.fn(),
      error: jest.fn(),
    } as unknown as Logger;
    const useCase = new RunPreventiveGenerationUseCase(
      failingRepo as unknown as MaintenanceScheduleRepository,
      workOrderRepo as WorkOrderRepository,
      eventPublisher as WorkOrderEventPublisher,
      harness.slaClock,
      {
        findCalendar: jest.fn(async () => ({
          id: 1,
          workingDays: [1, 2, 3, 4, 5],
          startMinute: 480,
          endMinute: 1020,
          timeZone: 'UTC',
          updatedAt: NOW,
        })),
      } as unknown as SlaConfigRepository,
      { now: () => NOW },
      logger,
    );

    const result = await useCase.execute();

    expect(result.created).toBe(1);
    expect(result.errors).toBe(1);
    expect(publishedEvents).toHaveLength(1);
    expect(publishedEvents[0]).toMatchObject({
      name: WORK_ORDER_EVENTS.CREATED,
      payload: { actorId: null },
    });
  });
});
