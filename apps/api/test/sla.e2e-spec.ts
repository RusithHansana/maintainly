import { randomUUID } from 'node:crypto';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  CalendarKind,
  LocationType,
  Priority,
  Role,
  SlaStatus,
} from '@maintainly/contracts/enums';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PasswordHasher } from '../src/modules/identity/application/ports/password-hasher';
import { DomainExceptionFilter } from '../src/shared/infrastructure/domain-exception.filter';
import { PrismaService } from '../src/shared/infrastructure/prisma.service';

describe('SlaController (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let passwordHasher: PasswordHasher;

  const runId = randomUUID().slice(0, 8);
  const password = 'TestPassword123!';

  const emails = {
    admin: `sla-e2e-admin-${runId}@maintainly.local`,
    manager: `sla-e2e-manager-${runId}@maintainly.local`,
    technician: `sla-e2e-tech-${runId}@maintainly.local`,
    requester: `sla-e2e-req-${runId}@maintainly.local`,
  };

  let tokens: Record<keyof typeof emails, string>;
  let userIds: Record<keyof typeof emails, string>;
  let locationId: string;
  const createdWorkOrderIds: string[] = [];

  let originalCalendar: {
    workingDays: number[];
    startMinute: number;
    endMinute: number;
    timeZone: string;
  } | null = null;
  let originalPolicies: {
    priority: string;
    responseMinutes: number;
    resolutionMinutes: number;
    calendar: string;
    atRiskThresholdPercent: number;
  }[] = [];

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

    const calRow = await prisma.businessCalendarSetting.findUnique({
      where: { id: 1 },
    });
    if (calRow) {
      originalCalendar = {
        workingDays: [...calRow.workingDays],
        startMinute: calRow.startMinute,
        endMinute: calRow.endMinute,
        timeZone: calRow.timeZone,
      };
    }

    const policyRows = await prisma.slaPolicy.findMany();
    originalPolicies = policyRows.map((p) => ({
      priority: p.priority,
      responseMinutes: p.responseMinutes,
      resolutionMinutes: p.resolutionMinutes,
      calendar: p.calendar,
      atRiskThresholdPercent: p.atRiskThresholdPercent,
    }));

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
          name: `SLA E2E ${key}`,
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
        name: `SLA E2E Site ${runId}`,
        code: `SLA-${runId.toUpperCase()}`,
        type: LocationType.SITE,
      },
    });
    locationId = location.id;
  });

  afterAll(async () => {
    if (createdWorkOrderIds.length > 0) {
      await prisma.workOrderStatusHistory.deleteMany({
        where: { workOrderId: { in: createdWorkOrderIds } },
      });
      await prisma.workOrder.deleteMany({
        where: { id: { in: createdWorkOrderIds } },
      });
    }

    if (originalCalendar) {
      await prisma.businessCalendarSetting.upsert({
        where: { id: 1 },
        update: originalCalendar,
        create: { id: 1, ...originalCalendar },
      });
    }

    for (const policy of originalPolicies) {
      await prisma.slaPolicy.upsert({
        where: { priority: policy.priority as Priority },
        update: {
          responseMinutes: policy.responseMinutes,
          resolutionMinutes: policy.resolutionMinutes,
          calendar: policy.calendar as CalendarKind,
          atRiskThresholdPercent: policy.atRiskThresholdPercent,
        },
        create: {
          priority: policy.priority as Priority,
          responseMinutes: policy.responseMinutes,
          resolutionMinutes: policy.resolutionMinutes,
          calendar: policy.calendar as CalendarKind,
          atRiskThresholdPercent: policy.atRiskThresholdPercent,
        },
      });
    }

    if (locationId) {
      await prisma.location.deleteMany({ where: { id: locationId } });
    }
    const ids = Object.values(userIds ?? {}).filter(Boolean);
    if (ids.length > 0) {
      await prisma.refreshToken.deleteMany({ where: { userId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    await app.close();
  });

  it('enforces RBAC on GET /sla/policies and GET /sla/calendar', async () => {
    const adminPolicies = await request(app.getHttpServer())
      .get('/sla/policies')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .expect(200);

    expect(adminPolicies.body.map((p: { priority: string }) => p.priority)).toEqual([
      Priority.CRITICAL,
      Priority.HIGH,
      Priority.MEDIUM,
      Priority.LOW,
    ]);

    await request(app.getHttpServer())
      .get('/sla/policies')
      .set('Authorization', `Bearer ${tokens.manager}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/sla/calendar')
      .set('Authorization', `Bearer ${tokens.manager}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/sla/policies')
      .set('Authorization', `Bearer ${tokens.technician}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/sla/policies')
      .set('Authorization', `Bearer ${tokens.requester}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/sla/calendar')
      .set('Authorization', `Bearer ${tokens.technician}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/sla/calendar')
      .set('Authorization', `Bearer ${tokens.requester}`)
      .expect(403);
  });

  it('enforces ADMIN-only writes on PUT /sla/policies/:priority and PUT /sla/calendar', async () => {
    const policyPayload = {
      responseMinutes: 120,
      resolutionMinutes: 960,
      calendar: CalendarKind.BUSINESS_HOURS,
      atRiskThresholdPercent: 80,
    };
    const calendarPayload = {
      workingDays: [1, 2, 3, 4, 5],
      startMinute: 480,
      endMinute: 1020,
      timeZone: 'UTC',
    };

    for (const role of ['manager', 'technician', 'requester'] as const) {
      await request(app.getHttpServer())
        .put(`/sla/policies/${Priority.HIGH}`)
        .set('Authorization', `Bearer ${tokens[role]}`)
        .send(policyPayload)
        .expect(403);

      await request(app.getHttpServer())
        .put('/sla/calendar')
        .set('Authorization', `Bearer ${tokens[role]}`)
        .send(calendarPayload)
        .expect(403);
    }
  });

  it('rejects invalid calendar and policy payloads with 400 without mutating rows', async () => {
    const beforeCal = await request(app.getHttpServer())
      .get('/sla/calendar')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .expect(200);

    const beforePolicies = await request(app.getHttpServer())
      .get('/sla/policies')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .expect(200);
    const beforeHigh = beforePolicies.body.find(
      (p: { priority: string }) => p.priority === Priority.HIGH,
    );

    await request(app.getHttpServer())
      .put('/sla/calendar')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        workingDays: [1, 2, 3, 4, 5],
        startMinute: 480,
        endMinute: 1020,
        timeZone: 'Not/Zone',
      })
      .expect(400);

    await request(app.getHttpServer())
      .put('/sla/calendar')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        workingDays: [1, 2, 3, 4, 5],
        startMinute: 1020,
        endMinute: 480,
        timeZone: 'UTC',
      })
      .expect(400);

    await request(app.getHttpServer())
      .put('/sla/calendar')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        workingDays: [],
        startMinute: 480,
        endMinute: 1020,
        timeZone: 'UTC',
      })
      .expect(400);

    await request(app.getHttpServer())
      .put(`/sla/policies/${Priority.HIGH}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        responseMinutes: 300,
        resolutionMinutes: 120,
        calendar: CalendarKind.BUSINESS_HOURS,
        atRiskThresholdPercent: 80,
      })
      .expect(400);

    const afterCal = await request(app.getHttpServer())
      .get('/sla/calendar')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .expect(200);
    expect(afterCal.body.timeZone).toBe(beforeCal.body.timeZone);
    expect(afterCal.body.startMinute).toBe(beforeCal.body.startMinute);
    expect(afterCal.body.endMinute).toBe(beforeCal.body.endMinute);

    const afterPolicies = await request(app.getHttpServer())
      .get('/sla/policies')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .expect(200);
    const afterHigh = afterPolicies.body.find(
      (p: { priority: string }) => p.priority === Priority.HIGH,
    );
    expect(afterHigh).toEqual(beforeHigh);
  });

  it('preserves existing WorkOrder SLA snapshot after policy and calendar updates and returns server-computed fields', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/work-orders')
      .set('Authorization', `Bearer ${tokens.requester}`)
      .send({
        title: `SLA snapshot check ${runId}`,
        description: 'Verify snapshot isolation and computed SLA fields.',
        locationId,
        priority: Priority.HIGH,
      })
      .expect(201);

    const workOrderId = createRes.body.id as string;
    createdWorkOrderIds.push(workOrderId);

    const originalSla = createRes.body.sla;
    expect(Object.values(SlaStatus)).toContain(originalSla.status);
    expect(Object.values(SlaStatus)).toContain(originalSla.responseStatus);
    expect(typeof originalSla.remainingWorkingMinutes).toBe('number');
    expect(typeof originalSla.responseAtRiskAt).toBe('string');
    expect(typeof originalSla.resolutionAtRiskAt).toBe('string');
    expect(originalSla.responseAtRiskNotifiedAt).toBeNull();
    expect(originalSla.responseBreachedNotifiedAt).toBeNull();
    expect(originalSla.resolutionAtRiskNotifiedAt).toBeNull();
    expect(originalSla.resolutionBreachedNotifiedAt).toBeNull();

    // Update HIGH policy and calendar
    await request(app.getHttpServer())
      .put(`/sla/policies/${Priority.HIGH}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        responseMinutes: 30,
        resolutionMinutes: 180,
        calendar: CalendarKind.ALWAYS_ON,
        atRiskThresholdPercent: 75,
      })
      .expect(200);

    await request(app.getHttpServer())
      .put('/sla/calendar')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        workingDays: [1, 2, 3, 4],
        startMinute: 540,
        endMinute: 960,
        timeZone: 'America/New_York',
      })
      .expect(200);

    const detailRes = await request(app.getHttpServer())
      .get(`/work-orders/${workOrderId}`)
      .set('Authorization', `Bearer ${tokens.manager}`)
      .expect(200);

    expect(detailRes.body.sla.responseTargetMinutes).toBe(
      originalSla.responseTargetMinutes,
    );
    expect(detailRes.body.sla.resolutionTargetMinutes).toBe(
      originalSla.resolutionTargetMinutes,
    );
    expect(detailRes.body.sla.slaCalendar).toBe(originalSla.slaCalendar);
    expect(detailRes.body.sla.responseDueAt).toBe(originalSla.responseDueAt);
    expect(detailRes.body.sla.resolutionDueAt).toBe(originalSla.resolutionDueAt);
    expect(Object.values(SlaStatus)).toContain(detailRes.body.sla.status);
    expect(typeof detailRes.body.sla.remainingWorkingMinutes).toBe('number');

    const listRes = await request(app.getHttpServer())
      .get('/work-orders')
      .set('Authorization', `Bearer ${tokens.manager}`)
      .expect(200);
    const listed = listRes.body.items.find(
      (item: { id: string }) => item.id === workOrderId,
    );
    expect(listed).toBeDefined();
    expect(Object.values(SlaStatus)).toContain(listed.sla.status);
    expect(typeof listed.sla.remainingWorkingMinutes).toBe('number');
  });
});
