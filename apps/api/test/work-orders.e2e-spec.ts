import { randomUUID } from 'node:crypto';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  AssetStatus,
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
});
