import {
  CalendarKind,
  Priority,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';
import type { Clock } from '../../../../shared/domain/clock.port';
import type {
  BusinessCalendarRecord,
  SlaConfigRepository,
} from '../ports/sla-config.repository';
import type { SlaEventPublisherPort } from '../ports/sla-event-publisher.port';
import type {
  SlaMonitorCandidate,
  SlaMonitorRepository,
} from '../ports/sla-monitor.repository';
import { RunSlaMonitorTickUseCase } from './run-sla-monitor-tick.use-case';

const ALWAYS_ON_CALENDAR: BusinessCalendarRecord = {
  id: 1,
  workingDays: [1, 2, 3, 4, 5, 6, 7],
  startMinute: 0,
  endMinute: 1440,
  timeZone: 'UTC',
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

const BUSINESS_HOURS_CALENDAR: BusinessCalendarRecord = {
  id: 1,
  workingDays: [1, 2, 3, 4, 5],
  startMinute: 480, // 08:00
  endMinute: 1020, // 17:00
  timeZone: 'UTC',
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

function makeCandidate(
  overrides: Partial<SlaMonitorCandidate> = {},
): SlaMonitorCandidate {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    number: 101,
    priority: Priority.HIGH,
    status: WorkOrderStatus.NEW,
    assigneeId: '22222222-2222-4222-8222-222222222222',
    requesterId: '33333333-3333-4333-8333-333333333333',
    slaCalendar: CalendarKind.ALWAYS_ON,
    responseTargetMinutes: 100,
    resolutionTargetMinutes: 500,
    atRiskThresholdPercent: 80,
    responseDueAt: new Date('2026-01-05T10:40:00.000Z'),
    resolutionDueAt: new Date('2026-01-05T17:20:00.000Z'),
    respondedAt: null,
    resolvedAt: null,
    holdStartedAt: null,
    pausedWorkingMinutes: 0,
    responseAtRiskNotifiedAt: null,
    responseBreachedNotifiedAt: null,
    resolutionAtRiskNotifiedAt: null,
    resolutionBreachedNotifiedAt: null,
    ...overrides,
  };
}

function makeHarness(params: {
  now: Date;
  calendar?: BusinessCalendarRecord | null;
  candidates?: SlaMonitorCandidate[];
  claimResult?: boolean;
}) {
  const clock: Clock = { now: () => params.now };
  const slaConfig = {
    findCalendar: jest
      .fn()
      .mockResolvedValue(
        params.calendar === undefined ? ALWAYS_ON_CALENDAR : params.calendar,
      ),
  } as unknown as jest.Mocked<SlaConfigRepository>;
  const slaMonitor = {
    findOpenCandidates: jest.fn().mockResolvedValue(params.candidates ?? []),
    claimAlertFlag: jest.fn().mockResolvedValue(params.claimResult ?? true),
  } as unknown as jest.Mocked<SlaMonitorRepository>;
  const eventPublisher = {
    publishAtRisk: jest.fn(),
    publishBreached: jest.fn(),
  } as unknown as jest.Mocked<SlaEventPublisherPort>;

  const useCase = new RunSlaMonitorTickUseCase(
    clock,
    slaConfig,
    slaMonitor,
    eventPublisher,
  );

  return { useCase, slaConfig, slaMonitor, eventPublisher };
}

describe('RunSlaMonitorTickUseCase', () => {
  it('returns { claimed: 0, emitted: 0 } and skips scanning when calendar setting is missing', async () => {
    const { useCase, slaMonitor, eventPublisher } = makeHarness({
      now: new Date('2026-01-05T10:00:00.000Z'),
      calendar: null,
    });

    const result = await useCase.execute();

    expect(result).toEqual({ claimed: 0, emitted: 0 });
    expect(slaMonitor.findOpenCandidates).not.toHaveBeenCalled();
    expect(eventPublisher.publishAtRisk).not.toHaveBeenCalled();
    expect(eventPublisher.publishBreached).not.toHaveBeenCalled();
  });

  it('guards against excluded statuses even if repository returns them', async () => {
    const now = new Date('2026-01-06T00:00:00.000Z');
    const excluded = [
      WorkOrderStatus.ON_HOLD,
      WorkOrderStatus.COMPLETED,
      WorkOrderStatus.VERIFIED,
      WorkOrderStatus.CANCELLED,
    ].map((status, idx) =>
      makeCandidate({
        id: `00000000-0000-4000-8000-00000000000${idx}`,
        status,
        responseDueAt: new Date('2026-01-05T00:00:00.000Z'),
        resolutionDueAt: new Date('2026-01-05T01:00:00.000Z'),
      }),
    );

    const { useCase, slaMonitor, eventPublisher } = makeHarness({
      now,
      candidates: excluded,
    });

    const result = await useCase.execute();

    expect(result).toEqual({ claimed: 0, emitted: 0 });
    expect(slaMonitor.claimAlertFlag).not.toHaveBeenCalled();
    expect(eventPublisher.publishAtRisk).not.toHaveBeenCalled();
    expect(eventPublisher.publishBreached).not.toHaveBeenCalled();
  });

  it('claims responseAtRiskNotifiedAt and emits sla.at-risk (RESPONSE) for NEW/ASSIGNED orders', async () => {
    // responseTargetMinutes=100, threshold=80% => atRisk = dueAt - 20m = 10:20:00Z
    const now = new Date('2026-01-05T10:25:00.000Z');
    const newOrder = makeCandidate({ status: WorkOrderStatus.NEW });
    const assignedOrder = makeCandidate({
      id: '44444444-4444-4444-8444-444444444444',
      number: 102,
      status: WorkOrderStatus.ASSIGNED,
    });

    const { useCase, slaMonitor, eventPublisher } = makeHarness({
      now,
      candidates: [newOrder, assignedOrder],
    });

    const result = await useCase.execute();

    expect(result).toEqual({ claimed: 2, emitted: 2 });
    expect(slaMonitor.claimAlertFlag).toHaveBeenCalledWith(
      newOrder.id,
      'responseAtRiskNotifiedAt',
      now,
    );
    expect(slaMonitor.claimAlertFlag).toHaveBeenCalledWith(
      assignedOrder.id,
      'responseAtRiskNotifiedAt',
      now,
    );
    expect(eventPublisher.publishAtRisk).toHaveBeenCalledWith({
      workOrderId: newOrder.id,
      number: 101,
      kind: 'RESPONSE',
      priority: Priority.HIGH,
      dueAt: newOrder.responseDueAt.toISOString(),
      assigneeId: newOrder.assigneeId,
      requesterId: newOrder.requesterId,
      occurredAt: now.toISOString(),
    });
    expect(eventPublisher.publishBreached).not.toHaveBeenCalled();
  });

  it('suppresses response alerts for IN_PROGRESS orders even when respondedAt is null, while still evaluating resolution', async () => {
    const now = new Date('2026-01-05T18:00:00.000Z');
    const inProgress = makeCandidate({
      status: WorkOrderStatus.IN_PROGRESS,
      respondedAt: null,
      responseDueAt: new Date('2026-01-05T10:40:00.000Z'),
      resolutionDueAt: new Date('2026-01-05T17:20:00.000Z'),
    });

    const { useCase, slaMonitor, eventPublisher } = makeHarness({
      now,
      candidates: [inProgress],
    });

    const result = await useCase.execute();

    expect(result).toEqual({ claimed: 1, emitted: 1 });
    expect(slaMonitor.claimAlertFlag).toHaveBeenCalledTimes(1);
    expect(slaMonitor.claimAlertFlag).toHaveBeenCalledWith(
      inProgress.id,
      'resolutionBreachedNotifiedAt',
      now,
    );
    expect(eventPublisher.publishBreached).toHaveBeenCalledWith({
      workOrderId: inProgress.id,
      number: 101,
      kind: 'RESOLUTION',
      priority: Priority.HIGH,
      dueAt: inProgress.resolutionDueAt.toISOString(),
      assigneeId: inProgress.assigneeId,
      requesterId: inProgress.requesterId,
      occurredAt: now.toISOString(),
    });
    expect(eventPublisher.publishAtRisk).not.toHaveBeenCalled();
  });

  it('emits zero events when claimAlertFlag returns false (concurrent claim)', async () => {
    const now = new Date('2026-01-05T18:00:00.000Z');
    const candidate = makeCandidate({
      status: WorkOrderStatus.IN_PROGRESS,
      resolutionDueAt: new Date('2026-01-05T17:20:00.000Z'),
    });

    const { useCase, slaMonitor, eventPublisher } = makeHarness({
      now,
      candidates: [candidate],
      claimResult: false,
    });

    const result = await useCase.execute();

    expect(result).toEqual({ claimed: 0, emitted: 0 });
    expect(slaMonitor.claimAlertFlag).toHaveBeenCalledTimes(1);
    expect(eventPublisher.publishBreached).not.toHaveBeenCalled();
    expect(eventPublisher.publishAtRisk).not.toHaveBeenCalled();
  });

  it('skips flags that are already notified', async () => {
    const now = new Date('2026-01-05T18:00:00.000Z');
    const candidate = makeCandidate({
      status: WorkOrderStatus.NEW,
      respondedAt: null,
      responseBreachedNotifiedAt: new Date('2026-01-05T10:41:00.000Z'),
      resolutionBreachedNotifiedAt: new Date('2026-01-05T17:21:00.000Z'),
    });

    const { useCase, slaMonitor, eventPublisher } = makeHarness({
      now,
      candidates: [candidate],
    });

    const result = await useCase.execute();

    expect(result).toEqual({ claimed: 0, emitted: 0 });
    expect(slaMonitor.claimAlertFlag).not.toHaveBeenCalled();
    expect(eventPublisher.publishBreached).not.toHaveBeenCalled();
    expect(eventPublisher.publishAtRisk).not.toHaveBeenCalled();
  });

  it('evaluates BUSINESS_HOURS thresholds across weekends using BusinessCalendar', async () => {
    // Mon 2026-01-05 08:00 UTC + 100m response target => due Mon 09:40 UTC
    // threshold 80% => buffer 20m => atRisk Mon 09:20 UTC
    // On Sunday 2026-01-04 23:00 UTC, still ON_TRACK
    const sunday = new Date('2026-01-04T23:00:00.000Z');
    const candidate = makeCandidate({
      slaCalendar: CalendarKind.BUSINESS_HOURS,
      responseDueAt: new Date('2026-01-05T09:40:00.000Z'),
      resolutionDueAt: new Date('2026-01-05T16:20:00.000Z'),
    });

    const sundayRun = makeHarness({
      now: sunday,
      calendar: BUSINESS_HOURS_CALENDAR,
      candidates: [candidate],
    });
    expect(await sundayRun.useCase.execute()).toEqual({ claimed: 0, emitted: 0 });

    const mondayAtRisk = new Date('2026-01-05T09:25:00.000Z');
    const mondayRun = makeHarness({
      now: mondayAtRisk,
      calendar: BUSINESS_HOURS_CALENDAR,
      candidates: [candidate],
    });
    expect(await mondayRun.useCase.execute()).toEqual({ claimed: 1, emitted: 1 });
    expect(mondayRun.eventPublisher.publishAtRisk).toHaveBeenCalledTimes(1);
  });
});
