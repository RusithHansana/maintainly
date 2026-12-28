import { randomUUID } from 'node:crypto';
import {
  StandardSchemaValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  AssetStatus,
  IntervalUnit,
  LocationType,
  Priority,
  Role,
} from '@maintainly/contracts/enums';
import { DateTime } from 'luxon';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PasswordHasher } from '../src/modules/identity/application/ports/password-hasher';
import { DomainExceptionFilter } from '../src/shared/infrastructure/domain-exception.filter';
import { PrismaService } from '../src/shared/infrastructure/prisma.service';

describe('MaintenanceController (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let passwordHasher: PasswordHasher;

  const runId = randomUUID().slice(0, 8);
  const password = 'TestPassword123!';

  const emails = {
    admin: `pm-e2e-admin-${runId}@maintainly.local`,
    manager: `pm-e2e-manager-${runId}@maintainly.local`,
    technician: `pm-e2e-tech-${runId}@maintainly.local`,
    requester: `pm-e2e-req-${runId}@maintainly.local`,
  };

  let tokens: Record<keyof typeof emails, string>;
  let userIds: Record<keyof typeof emails, string>;
  let locationId: string;
  let assetTypeId: string;
  let activeAssetId: string;
  let retiredAssetId: string;
  const createdScheduleIds: string[] = [];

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
    passwordHasher = app.get(PasswordHasher);

    const passwordHash = await passwordHasher.hash(password);
    const roles: Record<keyof typeof emails, Role> = {
      admin: Role.ADMIN,
      manager: Role.MANAGER,
      technician: Role.TECHNICIAN,
      requester: Role.REQUESTER,
    };

    userIds = {} as Record<keyof typeof emails, string>;
    tokens = {} as Record<keyof typeof emails, string>;

    for (const key of Object.keys(emails) as (keyof typeof emails)[]) {
      const user = await prisma.user.create({
        data: {
          email: emails[key],
          name: `PM E2E ${key}`,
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
        type: LocationType.SITE,
        name: `PM E2E Site ${runId}`,
      },
    });
    locationId = location.id;

    const assetType = await prisma.assetType.create({
      data: { name: `PM E2E Type ${runId}` },
    });
    assetTypeId = assetType.id;

    const activeAsset = await prisma.asset.create({
      data: {
        name: `PM Active AHU ${runId}`,
        assetTypeId,
        locationId,
        status: AssetStatus.ACTIVE,
      },
    });
    activeAssetId = activeAsset.id;

    const retiredAsset = await prisma.asset.create({
      data: {
        name: `PM Retired Boiler ${runId}`,
        assetTypeId,
        locationId,
        status: AssetStatus.RETIRED,
      },
    });
    retiredAssetId = retiredAsset.id;
  });

  afterAll(async () => {
    if (createdScheduleIds.length > 0) {
      await prisma.workOrder.deleteMany({
        where: { scheduleId: { in: createdScheduleIds } },
      });
      await prisma.maintenanceSchedule.deleteMany({
        where: { id: { in: createdScheduleIds } },
      });
    }
    const assetIds = [activeAssetId, retiredAssetId].filter(Boolean);
    if (assetIds.length > 0) {
      await prisma.asset.deleteMany({
        where: { id: { in: assetIds } },
      });
    }
    if (assetTypeId) {
      await prisma.assetType.deleteMany({ where: { id: assetTypeId } });
    }
    if (locationId) {
      await prisma.location.deleteMany({ where: { id: locationId } });
    }
    const createdUserIds = userIds ? Object.values(userIds).filter(Boolean) : [];
    if (createdUserIds.length > 0) {
      await prisma.refreshToken.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await app.close();
  });

  it('enforces RBAC across ADMIN, MANAGER, TECHNICIAN, and REQUESTER', async () => {
    await request(app.getHttpServer())
      .get('/maintenance/schedules')
      .set('Authorization', `Bearer ${tokens.technician}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/maintenance/schedules')
      .set('Authorization', `Bearer ${tokens.requester}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/maintenance/schedules')
      .set('Authorization', `Bearer ${tokens.manager}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/maintenance/schedules')
      .set('Authorization', `Bearer ${tokens.manager}`)
      .send({
        assetId: activeAssetId,
        title: 'Manager Forbidden Schedule',
        priority: Priority.MEDIUM,
        intervalValue: 1,
        intervalUnit: IntervalUnit.MONTH,
        leadTimeDays: 7,
        nextDueDate: '2027-01-15',
        checklistTemplate: [],
      })
      .expect(403);

    await request(app.getHttpServer())
      .post('/maintenance/schedules/run')
      .set('Authorization', `Bearer ${tokens.manager}`)
      .expect(403);
  });

  it('rejects creating a schedule for a RETIRED asset with 409 ASSET_RETIRED', async () => {
    const res = await request(app.getHttpServer())
      .post('/maintenance/schedules')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        assetId: retiredAssetId,
        title: 'Should Fail Retired',
        priority: Priority.HIGH,
        intervalValue: 1,
        intervalUnit: IntervalUnit.MONTH,
        leadTimeDays: 7,
        nextDueDate: '2027-01-15',
        checklistTemplate: [],
      })
      .expect(409);

    expect(res.body.code).toBe('ASSET_RETIRED');
  });

  it('supports CRUD, soft delete, and idempotent double POST /run', async () => {
    const todayIso = DateTime.utc().toISODate()!;
    const createRes = await request(app.getHttpServer())
      .post('/maintenance/schedules')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        assetId: activeAssetId,
        title: `PM E2E Filter Check ${runId}`,
        description: 'Replace MERV-13 filters.',
        priority: Priority.MEDIUM,
        intervalValue: 1,
        intervalUnit: IntervalUnit.MONTH,
        leadTimeDays: 7,
        nextDueDate: todayIso,
        checklistTemplate: [
          { label: 'Inspect pre-filters', required: true },
          { label: 'Log reading', required: false },
        ],
      })
      .expect(201);

    const scheduleId = createRes.body.id as string;
    createdScheduleIds.push(scheduleId);
    expect(createRes.body.active).toBe(true);
    expect(createRes.body.assetName).toBe(`PM Active AHU ${runId}`);

    const getRes = await request(app.getHttpServer())
      .get(`/maintenance/schedules/${scheduleId}`)
      .set('Authorization', `Bearer ${tokens.manager}`)
      .expect(200);
    expect(getRes.body.id).toBe(scheduleId);

    const patchRes = await request(app.getHttpServer())
      .patch(`/maintenance/schedules/${scheduleId}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ leadTimeDays: 10 })
      .expect(200);
    expect(patchRes.body.leadTimeDays).toBe(10);

    // First manual run creates a work order for today's due schedule.
    const firstRun = await request(app.getHttpServer())
      .post('/maintenance/schedules/run')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .expect(200);
    expect(firstRun.body.created).toBeGreaterThanOrEqual(1);

    // Second run for the same date creates zero duplicates.
    const secondRun = await request(app.getHttpServer())
      .post('/maintenance/schedules/run')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .expect(200);
    expect(secondRun.body.created).toBe(0);

    // Soft-deactivate preserves the row with active = false.
    const deleteRes = await request(app.getHttpServer())
      .delete(`/maintenance/schedules/${scheduleId}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .expect(200);
    expect(deleteRes.body.active).toBe(false);

    // Missing schedule ID returns 404 SCHEDULE_NOT_FOUND.
    const missingRes = await request(app.getHttpServer())
      .get(`/maintenance/schedules/${randomUUID()}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .expect(404);
    expect(missingRes.body.code).toBe('SCHEDULE_NOT_FOUND');
  });
});
