import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { Queue } from 'bullmq';
import {
  AssetStatus,
  CalendarKind,
  IntervalUnit,
  LocationType,
  Priority,
} from '@maintainly/contracts/enums';
import { AppModule } from '../src/app.module';
import { RunPreventiveGenerationUseCase } from '../src/modules/maintenance/application/use-cases/run-preventive-generation.use-case';
import { Clock } from '../src/shared/domain/clock.port';
import { PrismaService } from '../src/shared/infrastructure/prisma.service';

describe('PM Generation Worker & Idempotency (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let useCase: RunPreventiveGenerationUseCase;

  const fixedNow = new Date('2026-01-05T02:00:00.000Z');
  const dueDate = new Date('2026-01-05T00:00:00.000Z');
  const runId = randomUUID().slice(0, 8);

  let locationId: string;
  let assetTypeId: string;
  let assetId: string;
  let scheduleId: string;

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
    useCase = app.get(RunPreventiveGenerationUseCase);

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

    await prisma.slaPolicy.upsert({
      where: { priority: Priority.MEDIUM },
      update: {},
      create: {
        priority: Priority.MEDIUM,
        responseMinutes: 480,
        resolutionMinutes: 2880,
        calendar: CalendarKind.BUSINESS_HOURS,
        atRiskThresholdPercent: 80,
      },
    });

    const location = await prisma.location.create({
      data: {
        name: `PM Test Site ${runId}`,
        code: `PM-${runId}`,
        type: LocationType.SITE,
      },
    });
    locationId = location.id;

    const assetType = await prisma.assetType.create({
      data: { name: `PM Test Type ${runId}` },
    });
    assetTypeId = assetType.id;

    const asset = await prisma.asset.create({
      data: {
        name: `PM Test Unit ${runId}`,
        serialNumber: `PM-SN-${runId}`,
        assetTypeId,
        locationId,
        status: AssetStatus.ACTIVE,
      },
    });
    assetId = asset.id;

    const schedule = await prisma.maintenanceSchedule.create({
      data: {
        assetId,
        title: `PM E2E Filter Check ${runId}`,
        description: 'Automated PM generation e2e test',
        priority: Priority.MEDIUM,
        intervalValue: 30,
        intervalUnit: IntervalUnit.DAY,
        leadTimeDays: 1,
        nextDueDate: dueDate,
        checklistTemplate: [{ label: 'Inspect filter', required: true }],
        active: true,
      },
    });
    scheduleId = schedule.id;
  });

  afterAll(async () => {
    if (scheduleId) {
      await prisma.workOrder.deleteMany({ where: { scheduleId } });
      await prisma.maintenanceSchedule
        .delete({ where: { id: scheduleId } })
        .catch(() => {});
    }
    if (assetId) {
      await prisma.asset.delete({ where: { id: assetId } }).catch(() => {});
    }
    if (assetTypeId) {
      await prisma.assetType
        .delete({ where: { id: assetTypeId } })
        .catch(() => {});
    }
    if (locationId) {
      await prisma.location.delete({ where: { id: locationId } }).catch(() => {});
    }
    await app?.close();
  });

  it('creates at most one WorkOrder for a due schedule across repeated runs', async () => {
    const first = await useCase.execute();
    expect(first.created).toBeGreaterThanOrEqual(1);

    const second = await useCase.execute();
    expect(second.created).toBe(0);

    // Even if nextDueDate is reset to the same date (simulating concurrent retry),
    // unique (scheduleId, scheduledFor) guarantees zero duplicate WorkOrders (INV-9).
    await prisma.maintenanceSchedule.update({
      where: { id: scheduleId },
      data: { nextDueDate: dueDate },
    });

    const retry = await useCase.execute();
    expect(retry.created).toBe(0);
    expect(retry.skippedExisting).toBeGreaterThanOrEqual(1);

    const workOrders = await prisma.workOrder.findMany({
      where: { scheduleId },
    });
    expect(workOrders).toHaveLength(1);
    expect(workOrders[0].title).toBe(`PM E2E Filter Check ${runId}`);
  });
});
