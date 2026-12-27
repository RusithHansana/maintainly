import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { Queue } from 'bullmq';
import type {
  SlaAtRiskEventPayload,
  SlaBreachedEventPayload,
} from '@maintainly/contracts';
import {
  CalendarKind,
  LocationType,
  Priority,
  Role,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';
import { AppModule } from '../src/app.module';
import { RunSlaMonitorTickUseCase } from '../src/modules/sla/application/use-cases/run-sla-monitor-tick.use-case';
import { Clock } from '../src/shared/domain/clock.port';
import { PrismaService } from '../src/shared/infrastructure/prisma.service';

describe('SLA Monitor Tick (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let eventEmitter: EventEmitter2;
  let useCase: RunSlaMonitorTickUseCase;

  const fixedNow = new Date('2026-01-05T12:00:00.000Z');
  const runId = randomUUID().slice(0, 8);
  let locationId: string;
  let requesterId: string;
  let assigneeId: string;
  const createdWorkOrderIds: string[] = [];

  const atRiskEvents: SlaAtRiskEventPayload[] = [];
  const breachedEvents: SlaBreachedEventPayload[] = [];

  const onAtRisk = (payload: SlaAtRiskEventPayload) => atRiskEvents.push(payload);
  const onBreached = (payload: SlaBreachedEventPayload) =>
    breachedEvents.push(payload);

  async function createOrder(data: {
    status: WorkOrderStatus;
    responseDueAt: Date;
    resolutionDueAt: Date;
    respondedAt?: Date | null;
    resolvedAt?: Date | null;
    holdStartedAt?: Date | null;
  }) {
    const wo = await prisma.workOrder.create({
      data: {
        title: `SLA Monitor Test ${runId}`,
        description: 'Automated SLA monitor e2e test',
        priority: Priority.HIGH,
        status: data.status,
        locationId,
        requesterId,
        assigneeId,
        slaCalendar: CalendarKind.ALWAYS_ON,
        responseTargetMinutes: 100,
        resolutionTargetMinutes: 500,
        atRiskThresholdPercent: 80,
        responseDueAt: data.responseDueAt,
        resolutionDueAt: data.resolutionDueAt,
        respondedAt: data.respondedAt ?? null,
        resolvedAt: data.resolvedAt ?? null,
        holdStartedAt: data.holdStartedAt ?? null,
      },
    });
    createdWorkOrderIds.push(wo.id);
    return wo;
  }

  beforeAll(async () => {
    expect(process.env.NODE_ENV).toBe('test');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(Clock)
      .useValue({ now: () => fixedNow })
      .compile();

    const schedulerSpy = jest.spyOn(Queue.prototype, 'upsertJobScheduler');
    try {
      app = moduleFixture.createNestApplication();
      await app.init();
      expect(schedulerSpy).not.toHaveBeenCalled();
    } finally {
      schedulerSpy.mockRestore();
    }

    prisma = app.get(PrismaService);
    eventEmitter = app.get(EventEmitter2);
    useCase = app.get(RunSlaMonitorTickUseCase);

    eventEmitter.on('sla.at-risk', onAtRisk);
    eventEmitter.on('sla.breached', onBreached);

    await prisma.businessCalendarSetting.upsert({
      where: { id: 1 },
      update: {},
      create: {
        id: 1,
        workingDays: [1, 2, 3, 4, 5],
        startMinute: 480,
        endMinute: 1020,
        timeZone: 'UTC',
      },
    });

    const location = await prisma.location.create({
      data: {
        name: `SLA Monitor Site ${runId}`,
        code: `SLM-${runId}`,
        type: LocationType.SITE,
      },
    });
    locationId = location.id;

    const requester = await prisma.user.create({
      data: {
        email: `slm-req-${runId}@maintainly.local`,
        name: 'SLA Monitor Requester',
        passwordHash: 'unused-hash',
        role: Role.REQUESTER,
      },
    });
    requesterId = requester.id;

    const assignee = await prisma.user.create({
      data: {
        email: `slm-tech-${runId}@maintainly.local`,
        name: 'SLA Monitor Tech',
        passwordHash: 'unused-hash',
        role: Role.TECHNICIAN,
      },
    });
    assigneeId = assignee.id;
  });

  beforeEach(() => {
    atRiskEvents.length = 0;
    breachedEvents.length = 0;
  });

  afterAll(async () => {
    eventEmitter?.off('sla.at-risk', onAtRisk);
    eventEmitter?.off('sla.breached', onBreached);

    if (createdWorkOrderIds.length > 0) {
      await prisma.workOrder.deleteMany({
        where: { id: { in: createdWorkOrderIds } },
      });
    }
    if (locationId) {
      await prisma.location.delete({ where: { id: locationId } }).catch(() => {});
    }
    const userIds = [requesterId, assigneeId].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await app?.close();
  });

  it('excludes ON_HOLD, COMPLETED, VERIFIED, and CANCELLED orders from alerts', async () => {
    const past = new Date('2026-01-05T10:00:00.000Z');
    const excluded = await Promise.all([
      createOrder({
        status: WorkOrderStatus.ON_HOLD,
        responseDueAt: past,
        resolutionDueAt: past,
        holdStartedAt: past,
      }),
      createOrder({
        status: WorkOrderStatus.COMPLETED,
        responseDueAt: past,
        resolutionDueAt: past,
        resolvedAt: past,
      }),
      createOrder({
        status: WorkOrderStatus.VERIFIED,
        responseDueAt: past,
        resolutionDueAt: past,
        resolvedAt: past,
      }),
      createOrder({
        status: WorkOrderStatus.CANCELLED,
        responseDueAt: past,
        resolutionDueAt: past,
      }),
    ]);

    await useCase.execute();

    const excludedIds = new Set(excluded.map((wo) => wo.id));
    expect(atRiskEvents.filter((e) => excludedIds.has(e.workOrderId))).toHaveLength(0);
    expect(breachedEvents.filter((e) => excludedIds.has(e.workOrderId))).toHaveLength(0);

    const rows = await prisma.workOrder.findMany({
      where: { id: { in: [...excludedIds] } },
    });
    for (const row of rows) {
      expect(row.responseAtRiskNotifiedAt).toBeNull();
      expect(row.responseBreachedNotifiedAt).toBeNull();
      expect(row.resolutionAtRiskNotifiedAt).toBeNull();
      expect(row.resolutionBreachedNotifiedAt).toBeNull();
    }
  });

  it('atomically claims alert flags and suppresses duplicate / concurrent ticks', async () => {
    // Response at-risk: dueAt 12:15 (threshold 80% of 100m => atRisk 11:55 <= 12:00)
    // Resolution breached: dueAt 11:30 (<= 12:00)
    const responseAtRiskOrder = await createOrder({
      status: WorkOrderStatus.NEW,
      responseDueAt: new Date('2026-01-05T12:15:00.000Z'),
      resolutionDueAt: new Date('2026-01-05T18:00:00.000Z'),
      respondedAt: null,
    });
    const resolutionBreachedOrder = await createOrder({
      status: WorkOrderStatus.IN_PROGRESS,
      responseDueAt: new Date('2026-01-05T10:00:00.000Z'),
      resolutionDueAt: new Date('2026-01-05T11:30:00.000Z'),
      respondedAt: null,
    });

    // Run two overlapping ticks concurrently
    await Promise.all([useCase.execute(), useCase.execute()]);

    const orderAtRiskEvents = atRiskEvents.filter(
      (e) => e.workOrderId === responseAtRiskOrder.id,
    );
    expect(orderAtRiskEvents).toHaveLength(1);
    expect(orderAtRiskEvents[0].kind).toBe('RESPONSE');

    const orderBreachedEvents = breachedEvents.filter(
      (e) => e.workOrderId === resolutionBreachedOrder.id,
    );
    expect(orderBreachedEvents).toHaveLength(1);
    expect(orderBreachedEvents[0].kind).toBe('RESOLUTION');

    // IN_PROGRESS must never emit RESPONSE alerts even when respondedAt is null
    expect(
      breachedEvents.filter(
        (e) =>
          e.workOrderId === resolutionBreachedOrder.id && e.kind === 'RESPONSE',
      ),
    ).toHaveLength(0);

    // Run a subsequent tick; zero new events for our orders
    atRiskEvents.length = 0;
    breachedEvents.length = 0;
    await useCase.execute();

    expect(
      atRiskEvents.filter((e) => e.workOrderId === responseAtRiskOrder.id),
    ).toHaveLength(0);
    expect(
      breachedEvents.filter((e) => e.workOrderId === resolutionBreachedOrder.id),
    ).toHaveLength(0);

    const updated = await prisma.workOrder.findMany({
      where: { id: { in: [responseAtRiskOrder.id, resolutionBreachedOrder.id] } },
    });
    const byId = new Map(updated.map((r) => [r.id, r]));
    expect(byId.get(responseAtRiskOrder.id)?.responseAtRiskNotifiedAt).toEqual(
      fixedNow,
    );
    expect(
      byId.get(resolutionBreachedOrder.id)?.resolutionBreachedNotifiedAt,
    ).toEqual(fixedNow);
    expect(
      byId.get(resolutionBreachedOrder.id)?.responseBreachedNotifiedAt,
    ).toBeNull();
  });
});
