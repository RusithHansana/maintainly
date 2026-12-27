import { randomUUID } from 'node:crypto';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  AssetStatus,
  CalendarKind,
  LocationType,
  Priority,
  Role,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PasswordHasher } from '../src/modules/identity/application/ports/password-hasher';
import { WORK_ORDER_EVENTS } from '../src/modules/work-orders/application/domain-events';
import { DomainExceptionFilter } from '../src/shared/infrastructure/domain-exception.filter';
import { PrismaService } from '../src/shared/infrastructure/prisma.service';

describe('WorkOrdersController (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let eventEmitter: EventEmitter2;
  let passwordHasher: PasswordHasher;

  const runId = randomUUID().slice(0, 8);
  const password = 'TestPassword123!';

  const emails = {
    admin: `e2e-admin-${runId}@maintainly.local`,
    manager: `e2e-manager-${runId}@maintainly.local`,
    requester1: `e2e-req1-${runId}@maintainly.local`,
    requester2: `e2e-req2-${runId}@maintainly.local`,
    tech1: `e2e-tech1-${runId}@maintainly.local`,
    tech2: `e2e-tech2-${runId}@maintainly.local`,
  };

  let tokens: Record<keyof typeof emails, string>;
  let userIds: Record<keyof typeof emails, string>;
  let locationId: string;
  let assetTypeId: string;
  let activeAssetId: string;
  let retiredAssetId: string;
  let categoryId: string;
  const createdWorkOrderIds: string[] = [];

  async function login(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body.accessToken as string;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    app.useGlobalFilters(new DomainExceptionFilter());
    await app.init();

    prisma = app.get(PrismaService);
    eventEmitter = app.get(EventEmitter2);
    passwordHasher = app.get(PasswordHasher);

    const passwordHash = await passwordHasher.hash(password);
    const roles: Record<keyof typeof emails, Role> = {
      admin: Role.ADMIN,
      manager: Role.MANAGER,
      requester1: Role.REQUESTER,
      requester2: Role.REQUESTER,
      tech1: Role.TECHNICIAN,
      tech2: Role.TECHNICIAN,
    };

    userIds = {} as Record<keyof typeof emails, string>;
    tokens = {} as Record<keyof typeof emails, string>;

    for (const key of Object.keys(emails) as (keyof typeof emails)[]) {
      const user = await prisma.user.create({
        data: {
          email: emails[key],
          name: `E2E ${key}`,
          role: roles[key],
          passwordHash,
          active: true,
        },
      });
      userIds[key] = user.id;
      tokens[key] = await login(emails[key]);
    }

    const location = await prisma.location.create({
      data: {
        name: `E2E Site ${runId}`,
        code: `E2E-${runId.toUpperCase()}`,
        type: LocationType.SITE,
      },
    });
    locationId = location.id;

    const assetType = await prisma.assetType.create({
      data: { name: `E2E Type ${runId}` },
    });
    assetTypeId = assetType.id;

    const activeAsset = await prisma.asset.create({
      data: {
        name: `Active Chiller ${runId}`,
        assetTypeId,
        locationId,
        status: AssetStatus.ACTIVE,
      },
    });
    activeAssetId = activeAsset.id;

    const retiredAsset = await prisma.asset.create({
      data: {
        name: `Retired Boiler ${runId}`,
        assetTypeId,
        locationId,
        status: AssetStatus.RETIRED,
      },
    });
    retiredAssetId = retiredAsset.id;

    const category = await prisma.category.create({
      data: { name: `E2E HVAC ${runId}` },
    });
    categoryId = category.id;

    // Ensure SLA defaults exist for DatabaseSlaClockAdapter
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
    for (const policy of [
      {
        priority: Priority.CRITICAL,
        responseMinutes: 60,
        resolutionMinutes: 240,
        calendar: CalendarKind.ALWAYS_ON,
        atRiskThresholdPercent: 80,
      },
      {
        priority: Priority.HIGH,
        responseMinutes: 240,
        resolutionMinutes: 1440,
        calendar: CalendarKind.BUSINESS_HOURS,
        atRiskThresholdPercent: 80,
      },
      {
        priority: Priority.MEDIUM,
        responseMinutes: 480,
        resolutionMinutes: 2880,
        calendar: CalendarKind.BUSINESS_HOURS,
        atRiskThresholdPercent: 80,
      },
      {
        priority: Priority.LOW,
        responseMinutes: 1440,
        resolutionMinutes: 7200,
        calendar: CalendarKind.BUSINESS_HOURS,
        atRiskThresholdPercent: 80,
      },
    ]) {
      await prisma.slaPolicy.upsert({
        where: { priority: policy.priority },
        update: {},
        create: policy,
      });
    }
  });

  afterAll(async () => {
    if (prisma) {
      if (createdWorkOrderIds.length > 0) {
        await prisma.workOrder.deleteMany({
          where: { id: { in: createdWorkOrderIds } },
        });
      }
      await prisma.asset.deleteMany({
        where: { id: { in: [activeAssetId, retiredAssetId].filter(Boolean) } },
      });
      if (assetTypeId) {
        await prisma.assetType.deleteMany({ where: { id: assetTypeId } });
      }
      if (categoryId) {
        await prisma.category.deleteMany({ where: { id: categoryId } });
      }
      if (locationId) {
        await prisma.location.deleteMany({ where: { id: locationId } });
      }
      await prisma.user.deleteMany({
        where: { id: { in: Object.values(userIds ?? {}) } },
      });
    }
    await app?.close();
  });

  it('denies TECHNICIAN from creating work orders (E02-REQ-02a)', async () => {
    await request(app.getHttpServer())
      .post('/work-orders')
      .set('Authorization', `Bearer ${tokens.tech1}`)
      .send({
        title: 'Should fail',
        description: 'Technician cannot create',
        locationId,
      })
      .expect(403);
  });

  it('rejects RETIRED asset with 409 ASSET_RETIRED (E02-REQ-03)', async () => {
    const res = await request(app.getHttpServer())
      .post('/work-orders')
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .send({
        title: 'Retired boiler leak',
        description: 'Trying to log against retired asset',
        locationId,
        assetId: retiredAssetId,
      })
      .expect(409);

    expect(res.body.code).toBe('ASSET_RETIRED');
  });

  it('creates, scopes, triages/assigns, reassigns, and cancels with after-commit events', async () => {
    const emitSpy = jest.spyOn(eventEmitter, 'emit');

    // 1. Create as requester1
    const createRes = await request(app.getHttpServer())
      .post('/work-orders')
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .send({
        title: `Chiller rattle ${runId}`,
        description: 'Loud noise coming from compressor',
        locationId,
        assetId: activeAssetId,
        categoryId,
      })
      .expect(201);

    const woId = createRes.body.id as string;
    createdWorkOrderIds.push(woId);

    expect(createRes.body.status).toBe(WorkOrderStatus.NEW);
    expect(createRes.body.formattedNumber).toMatch(/^WO-\d{4,}$/);
    expect(createRes.body.history).toHaveLength(1);
    expect(createRes.body.history[0].fromStatus).toBeNull();
    expect(createRes.body.history[0].toStatus).toBe(WorkOrderStatus.NEW);
    expect(emitSpy).toHaveBeenCalledWith(
      WORK_ORDER_EVENTS.CREATED,
      expect.objectContaining({ workOrderId: woId }),
    );

    // 2. Out-of-scope GET returns 403
    await request(app.getHttpServer())
      .get(`/work-orders/${woId}`)
      .set('Authorization', `Bearer ${tokens.requester2}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/work-orders/${woId}`)
      .set('Authorization', `Bearer ${tokens.tech1}`)
      .expect(403);

    // 3. List scoping
    const req2List = await request(app.getHttpServer())
      .get('/work-orders')
      .set('Authorization', `Bearer ${tokens.requester2}`)
      .expect(200);
    expect(
      (req2List.body.items as { id: string }[]).some((item) => item.id === woId),
    ).toBe(false);

    // 4. Manager assigns NEW -> ASSIGNED
    emitSpy.mockClear();
    const assignRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/assign`)
      .set('Authorization', `Bearer ${tokens.manager}`)
      .send({
        priority: Priority.HIGH,
        assigneeId: userIds.tech1,
        expectedVersion: 0,
      })
      .expect(200);

    expect(assignRes.body.status).toBe(WorkOrderStatus.ASSIGNED);
    expect(assignRes.body.priority).toBe(Priority.HIGH);
    expect(assignRes.body.version).toBe(1);
    expect(assignRes.body.assignee.id).toBe(userIds.tech1);
    expect(emitSpy).toHaveBeenCalledWith(
      WORK_ORDER_EVENTS.ASSIGNED,
      expect.objectContaining({ workOrderId: woId, assigneeId: userIds.tech1 }),
    );
    expect(emitSpy).toHaveBeenCalledWith(
      WORK_ORDER_EVENTS.STATUS_CHANGED,
      expect.objectContaining({
        workOrderId: woId,
        fromStatus: WorkOrderStatus.NEW,
        toStatus: WorkOrderStatus.ASSIGNED,
      }),
    );

    // 5. Stale version rejected with 409 VERSION_CONFLICT
    const staleRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/assign`)
      .set('Authorization', `Bearer ${tokens.manager}`)
      .send({
        priority: Priority.CRITICAL,
        assigneeId: userIds.tech2,
        expectedVersion: 0,
      })
      .expect(409);
    expect(staleRes.body.code).toBe('VERSION_CONFLICT');

    // 6. Reassign ASSIGNED -> ASSIGNED (no status-changed event)
    emitSpy.mockClear();
    const reassignRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/assign`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        priority: Priority.CRITICAL,
        assigneeId: userIds.tech2,
        expectedVersion: 1,
      })
      .expect(200);
    expect(reassignRes.body.status).toBe(WorkOrderStatus.ASSIGNED);
    expect(reassignRes.body.version).toBe(2);
    expect(reassignRes.body.assignee.id).toBe(userIds.tech2);
    expect(emitSpy).toHaveBeenCalledWith(
      WORK_ORDER_EVENTS.ASSIGNED,
      expect.objectContaining({ workOrderId: woId, assigneeId: userIds.tech2 }),
    );
    expect(emitSpy).not.toHaveBeenCalledWith(
      WORK_ORDER_EVENTS.STATUS_CHANGED,
      expect.anything(),
    );

    // 7. Requester cannot cancel after assignment
    await request(app.getHttpServer())
      .post(`/work-orders/${woId}/cancel`)
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .send({ reason: 'Changed my mind', expectedVersion: 2 })
      .expect(403);

    // 8. Blank reason returns 400
    await request(app.getHttpServer())
      .post(`/work-orders/${woId}/cancel`)
      .set('Authorization', `Bearer ${tokens.manager}`)
      .send({ reason: '   ', expectedVersion: 2 })
      .expect(400);

    // 9. Manager cancels with reason -> CANCELLED
    emitSpy.mockClear();
    const cancelRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/cancel`)
      .set('Authorization', `Bearer ${tokens.manager}`)
      .send({ reason: 'Duplicate ticket', expectedVersion: 2 })
      .expect(200);
    expect(cancelRes.body.status).toBe(WorkOrderStatus.CANCELLED);
    expect(cancelRes.body.version).toBe(3);
    expect(emitSpy).toHaveBeenCalledWith(
      WORK_ORDER_EVENTS.STATUS_CHANGED,
      expect.objectContaining({
        workOrderId: woId,
        toStatus: WorkOrderStatus.CANCELLED,
        reason: 'Duplicate ticket',
      }),
    );

    // 10. Cancelling again returns 409
    await request(app.getHttpServer())
      .post(`/work-orders/${woId}/cancel`)
      .set('Authorization', `Bearer ${tokens.manager}`)
      .send({ reason: 'Again', expectedVersion: 3 })
      .expect(409);

    emitSpy.mockRestore();
  });

  it('runs full field execution lifecycle, checklist gate, and concurrent expectedVersion race', async () => {
    const emitSpy = jest.spyOn(eventEmitter, 'emit');

    // Create and assign to tech1
    const createRes = await request(app.getHttpServer())
      .post('/work-orders')
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .send({
        title: `Lifecycle test ${runId}`,
        description: 'Testing start, hold, resume, checklist, complete, reject, verify',
        locationId,
        assetId: activeAssetId,
        categoryId,
      })
      .expect(201);

    const woId = createRes.body.id as string;
    createdWorkOrderIds.push(woId);

    const reqItem = await prisma.checklistItem.create({
      data: {
        workOrderId: woId,
        position: 1,
        label: 'Shut off main breaker',
        required: true,
        done: false,
      },
    });
    const optItem = await prisma.checklistItem.create({
      data: {
        workOrderId: woId,
        position: 2,
        label: 'Sweep floor',
        required: false,
        done: false,
      },
    });

    await request(app.getHttpServer())
      .post(`/work-orders/${woId}/assign`)
      .set('Authorization', `Bearer ${tokens.manager}`)
      .send({
        priority: Priority.HIGH,
        assigneeId: userIds.tech1,
        expectedVersion: 0,
      })
      .expect(200);

    // Start work: ASSIGNED -> IN_PROGRESS
    emitSpy.mockClear();
    const startRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/start`)
      .set('Authorization', `Bearer ${tokens.tech1}`)
      .send({ expectedVersion: 1 })
      .expect(200);

    expect(startRes.body.status).toBe(WorkOrderStatus.IN_PROGRESS);
    expect(startRes.body.version).toBe(2);
    expect(startRes.body.sla.respondedAt).toBeTruthy();
    expect(emitSpy).toHaveBeenCalledWith(
      WORK_ORDER_EVENTS.STATUS_CHANGED,
      expect.objectContaining({
        workOrderId: woId,
        fromStatus: WorkOrderStatus.ASSIGNED,
        toStatus: WorkOrderStatus.IN_PROGRESS,
      }),
    );

    // Complete blocked while required checklist item unchecked (CHECKLIST_INCOMPLETE)
    const blockedRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/complete`)
      .set('Authorization', `Bearer ${tokens.tech1}`)
      .send({ expectedVersion: 2 })
      .expect(409);
    expect(blockedRes.body.code).toBe('CHECKLIST_INCOMPLETE');

    // Toggle required item while IN_PROGRESS -> does not bump WorkOrder.version
    const toggleRes = await request(app.getHttpServer())
      .patch(`/work-orders/${woId}/checklist/${reqItem.id}`)
      .set('Authorization', `Bearer ${tokens.tech1}`)
      .send({ done: true })
      .expect(200);
    expect(toggleRes.body.done).toBe(true);
    expect(toggleRes.body.doneAt).toBeTruthy();
    expect(toggleRes.body.doneById).toBe(userIds.tech1);

    const afterToggle = await request(app.getHttpServer())
      .get(`/work-orders/${woId}`)
      .set('Authorization', `Bearer ${tokens.tech1}`)
      .expect(200);
    expect(afterToggle.body.version).toBe(2);
    expect(afterToggle.body.checklist).toHaveLength(2);
    expect(afterToggle.body.checklist[0].id).toBe(reqItem.id);
    expect(afterToggle.body.checklist[0].done).toBe(true);
    expect(afterToggle.body.checklist[1].id).toBe(optItem.id);
    expect(afterToggle.body.checklist[1].done).toBe(false);

    // Hold -> Resume
    const holdRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/hold`)
      .set('Authorization', `Bearer ${tokens.tech1}`)
      .send({ reason: 'Waiting for replacement fuse', expectedVersion: 2 })
      .expect(200);
    expect(holdRes.body.status).toBe(WorkOrderStatus.ON_HOLD);
    expect(holdRes.body.holdReason).toBe('Waiting for replacement fuse');
    expect(holdRes.body.sla.holdStartedAt).toBeTruthy();
    expect(holdRes.body.version).toBe(3);

    const resumeRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/resume`)
      .set('Authorization', `Bearer ${tokens.manager}`)
      .send({ expectedVersion: 3 })
      .expect(200);
    expect(resumeRes.body.status).toBe(WorkOrderStatus.IN_PROGRESS);
    expect(resumeRes.body.holdReason).toBeNull();
    expect(resumeRes.body.sla.holdStartedAt).toBeNull();
    expect(resumeRes.body.version).toBe(4);

    // Complete with optional notes omitted
    const completeRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/complete`)
      .set('Authorization', `Bearer ${tokens.tech1}`)
      .send({ expectedVersion: 4 })
      .expect(200);
    expect(completeRes.body.status).toBe(WorkOrderStatus.COMPLETED);
    expect(completeRes.body.completionNotes).toBeNull();
    expect(completeRes.body.sla.resolvedAt).toBeTruthy();
    expect(completeRes.body.version).toBe(5);

    // Reject with required reason -> IN_PROGRESS, clears resolvedAt
    const rejectRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/reject`)
      .set('Authorization', `Bearer ${tokens.manager}`)
      .send({ reason: 'Verify voltage reading', expectedVersion: 5 })
      .expect(200);
    expect(rejectRes.body.status).toBe(WorkOrderStatus.IN_PROGRESS);
    expect(rejectRes.body.sla.resolvedAt).toBeNull();
    expect(rejectRes.body.version).toBe(6);

    // Complete again with notes
    await request(app.getHttpServer())
      .post(`/work-orders/${woId}/complete`)
      .set('Authorization', `Bearer ${tokens.tech1}`)
      .send({ completionNotes: 'Voltage verified at 240V', expectedVersion: 6 })
      .expect(200);

    // Concurrent verify calls at expectedVersion: 7 -> exactly one 200 and one 409
    // (VERSION_CONFLICT if both read v7, or INVALID_TRANSITION if the loser reads v8 VERIFIED)
    const historyBeforeRace = await prisma.workOrderStatusHistory.count({
      where: { workOrderId: woId },
    });
    const [raceA, raceB] = await Promise.all([
      request(app.getHttpServer())
        .post(`/work-orders/${woId}/verify`)
        .set('Authorization', `Bearer ${tokens.manager}`)
        .send({ expectedVersion: 7 }),
      request(app.getHttpServer())
        .post(`/work-orders/${woId}/verify`)
        .set('Authorization', `Bearer ${tokens.admin}`)
        .send({ expectedVersion: 7 }),
    ]);

    const statuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    const conflict = raceA.status === 409 ? raceA : raceB;
    expect(['VERSION_CONFLICT', 'INVALID_TRANSITION']).toContain(
      conflict.body.code,
    );

    const historyAfterRace = await prisma.workOrderStatusHistory.count({
      where: { workOrderId: woId },
    });
    expect(historyAfterRace).toBe(historyBeforeRace + 1);

    const finalOrder = await prisma.workOrder.findUniqueOrThrow({
      where: { id: woId },
    });
    expect(finalOrder.status).toBe(WorkOrderStatus.VERIFIED);
    expect(finalOrder.version).toBe(8);

    emitSpy.mockRestore();
  });

  it('supports scoped immutable comments and attachment validation/upload/download/delete without bumping version', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/work-orders')
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .send({
        title: `Comments & photos ${runId}`,
        description: 'Testing comments and attachments',
        locationId,
        assetId: activeAssetId,
        categoryId,
      })
      .expect(201);

    const woId = createRes.body.id as string;
    createdWorkOrderIds.push(woId);
    const initialVersion = createRes.body.version as number;

    // 1. Blank comment rejected
    await request(app.getHttpServer())
      .post(`/work-orders/${woId}/comments`)
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .send({ body: '   ' })
      .expect(400);

    // 2. Out-of-scope comment rejected
    await request(app.getHttpServer())
      .post(`/work-orders/${woId}/comments`)
      .set('Authorization', `Bearer ${tokens.requester2}`)
      .send({ body: 'Should be forbidden' })
      .expect(403);

    // 3. Valid comment returns 201 and keeps version unchanged
    const commentRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/comments`)
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .send({ body: '  Observed steady drip.  ' })
      .expect(201);
    expect(commentRes.body.body).toBe('Observed steady drip.');
    expect(commentRes.body.author.id).toBe(userIds.requester1);

    const afterComment = await request(app.getHttpServer())
      .get(`/work-orders/${woId}`)
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .expect(200);
    expect(afterComment.body.version).toBe(initialVersion);
    expect(afterComment.body.comments).toHaveLength(1);

    // 4. Unsupported MIME type returns 400
    await request(app.getHttpServer())
      .post(`/work-orders/${woId}/attachments`)
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .attach('file', Buffer.from('%PDF-1.4'), {
        filename: 'manual.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);

    // 5. Over 10 MB returns 400
    await request(app.getHttpServer())
      .post(`/work-orders/${woId}/attachments`)
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .attach('file', Buffer.alloc(11 * 1024 * 1024, 1), {
        filename: 'too-large.jpg',
        contentType: 'image/jpeg',
      })
      .expect(400);

    // 6. Valid image upload -> 201, download -> 200 with headers, delete -> 204
    const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const uploadRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/attachments`)
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .attach('file', pngBytes, {
        filename: 'leak.png',
        contentType: 'image/png',
      })
      .expect(201);

    const attachmentId = uploadRes.body.id as string;
    expect(uploadRes.body.downloadUrl).toBe(
      `/work-orders/${woId}/attachments/${attachmentId}`,
    );

    const downloadRes = await request(app.getHttpServer())
      .get(`/work-orders/${woId}/attachments/${attachmentId}`)
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .expect(200);
    expect(downloadRes.headers['content-type']).toContain('image/png');
    expect(downloadRes.headers['cache-control']).toBe('private, max-age=300');

    await request(app.getHttpServer())
      .get(`/work-orders/${woId}/attachments/${attachmentId}`)
      .set('Authorization', `Bearer ${tokens.requester2}`)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/work-orders/${woId}/attachments/${attachmentId}`)
      .set('Authorization', `Bearer ${tokens.requester2}`)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/work-orders/${woId}/attachments/${attachmentId}`)
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .expect(204);

    const afterDelete = await request(app.getHttpServer())
      .get(`/work-orders/${woId}`)
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .expect(200);
    expect(afterDelete.body.version).toBe(initialVersion);
    expect(afterDelete.body.attachments).toHaveLength(0);
  });

  it('snapshots SLA from active policy, keeps snapshot immutable on triage priority change, and shifts due dates on resume & reject (E03-REQ-03, E03-REQ-03a, E03-REQ-04a)', async () => {
    const mediumPolicy = await prisma.slaPolicy.findUniqueOrThrow({
      where: { priority: Priority.MEDIUM },
    });

    const createRes = await request(app.getHttpServer())
      .post('/work-orders')
      .set('Authorization', `Bearer ${tokens.requester1}`)
      .send({
        title: `SLA snapshot ${runId}`,
        description: 'Testing DB-backed SLA clock wiring',
        locationId,
        assetId: activeAssetId,
        categoryId,
        priority: Priority.MEDIUM,
      })
      .expect(201);

    const woId = createRes.body.id as string;
    createdWorkOrderIds.push(woId);

    const initialSla = createRes.body.sla;
    expect(initialSla.slaCalendar).toBe(mediumPolicy.calendar);
    expect(initialSla.responseTargetMinutes).toBe(mediumPolicy.responseMinutes);
    expect(initialSla.resolutionTargetMinutes).toBe(mediumPolicy.resolutionMinutes);
    expect(initialSla.atRiskThresholdPercent).toBe(mediumPolicy.atRiskThresholdPercent);

    // Triage changes MEDIUM -> HIGH; SLA snapshot columns stay untouched (INV-7)
    const assignRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/assign`)
      .set('Authorization', `Bearer ${tokens.manager}`)
      .send({
        priority: Priority.HIGH,
        assigneeId: userIds.tech1,
        expectedVersion: 0,
      })
      .expect(200);

    expect(assignRes.body.priority).toBe(Priority.HIGH);
    expect(assignRes.body.sla.slaCalendar).toBe(initialSla.slaCalendar);
    expect(assignRes.body.sla.responseTargetMinutes).toBe(
      initialSla.responseTargetMinutes,
    );
    expect(assignRes.body.sla.resolutionTargetMinutes).toBe(
      initialSla.resolutionTargetMinutes,
    );
    expect(assignRes.body.sla.responseDueAt).toBe(initialSla.responseDueAt);
    expect(assignRes.body.sla.resolutionDueAt).toBe(initialSla.resolutionDueAt);

    // Switch this test order to ALWAYS_ON for deterministic hold/reject elapsed math regardless of wall-clock day/hour
    await prisma.workOrder.update({
      where: { id: woId },
      data: { slaCalendar: CalendarKind.ALWAYS_ON },
    });

    await request(app.getHttpServer())
      .post(`/work-orders/${woId}/start`)
      .set('Authorization', `Bearer ${tokens.tech1}`)
      .send({ expectedVersion: 1 })
      .expect(200);

    const holdRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/hold`)
      .set('Authorization', `Bearer ${tokens.tech1}`)
      .send({ reason: 'Awaiting part', expectedVersion: 2 })
      .expect(200);

    const dueBeforeResume = new Date(holdRes.body.sla.resolutionDueAt as string);
    await prisma.workOrder.update({
      where: { id: woId },
      data: {
        holdStartedAt: new Date(Date.now() - 90 * 60_000),
      },
    });

    const resumeRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/resume`)
      .set('Authorization', `Bearer ${tokens.manager}`)
      .send({ expectedVersion: 3 })
      .expect(200);

    expect(resumeRes.body.sla.holdStartedAt).toBeNull();
    expect(resumeRes.body.sla.pausedWorkingMinutes).toBeGreaterThanOrEqual(90);
    expect(
      new Date(resumeRes.body.sla.resolutionDueAt as string).getTime(),
    ).toBeGreaterThanOrEqual(dueBeforeResume.getTime() + 90 * 60_000);

    const pausedAfterResume = resumeRes.body.sla.pausedWorkingMinutes as number;
    const dueAfterResume = new Date(resumeRes.body.sla.resolutionDueAt as string);

    await request(app.getHttpServer())
      .post(`/work-orders/${woId}/complete`)
      .set('Authorization', `Bearer ${tokens.tech1}`)
      .send({ expectedVersion: 4 })
      .expect(200);

    await prisma.workOrder.update({
      where: { id: woId },
      data: {
        resolvedAt: new Date(Date.now() - 45 * 60_000),
      },
    });

    const rejectRes = await request(app.getHttpServer())
      .post(`/work-orders/${woId}/reject`)
      .set('Authorization', `Bearer ${tokens.manager}`)
      .send({ reason: 'Re-check pressure', expectedVersion: 5 })
      .expect(200);

    expect(rejectRes.body.sla.resolvedAt).toBeNull();
    expect(rejectRes.body.sla.pausedWorkingMinutes).toBeGreaterThanOrEqual(
      pausedAfterResume + 45,
    );
    expect(
      new Date(rejectRes.body.sla.resolutionDueAt as string).getTime(),
    ).toBeGreaterThanOrEqual(dueAfterResume.getTime() + 45 * 60_000);
  });
});
