import {
  formatWorkOrderNumber,
  type WorkOrderDetailDto,
} from '@maintainly/contracts';
import {
  AssetStatus,
  CalendarKind,
  LocationType,
  Priority,
  Role,
  WorkOrderSource,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';
import { Clock } from '../../../../shared/domain/clock.port';
import { NotFoundError, ValidationError } from '../../../../shared/domain/errors';
import type { FileStorage } from '../../../../shared/domain/file-storage.port';
import { Asset, Category } from '../../../assets/domain/asset';
import type { AssetRepository } from '../../../assets/application/ports/asset.repository';
import type { CategoryRepository } from '../../../assets/application/ports/category.repository';
import { User } from '../../../identity/domain/user';
import type { UserRepository } from '../../../identity/application/ports/user.repository';
import { Location } from '../../../locations/domain/location';
import type { LocationRepository } from '../../../locations/application/ports/location.repository';
import {
  AssetRetiredError,
  AttachmentLimitReachedError,
  AttachmentNotFoundError,
  ChecklistIncompleteError,
  InvalidWorkOrderTransitionError,
  VersionConflictError,
  WorkOrderForbiddenError,
  WorkOrderNotFoundError,
  WorkOrderValidationError,
} from '../../domain/errors';
import {
  WorkOrder,
  type ChecklistItemSnapshot,
} from '../../domain/work-order.aggregate';
import { WORK_ORDER_EVENTS, type WorkOrderDomainEvent } from '../domain-events';
import type { SlaClockPort } from '../sla-clock.port';
import type { WorkOrderEventPublisher } from '../work-order-event-publisher.port';
import type { WorkOrderRepository } from '../work-order.repository';
import { AddCommentUseCase } from './add-comment.use-case';
import { AssignWorkOrderUseCase } from './assign-work-order.use-case';
import { CancelWorkOrderUseCase } from './cancel-work-order.use-case';
import { CompleteWorkOrderUseCase } from './complete-work-order.use-case';
import { CreateWorkOrderUseCase } from './create-work-order.use-case';
import { DeleteAttachmentUseCase } from './delete-attachment.use-case';
import { GetAttachmentUseCase } from './get-attachment.use-case';
import { GetWorkOrderUseCase } from './get-work-order.use-case';
import { HoldWorkOrderUseCase } from './hold-work-order.use-case';
import { ListWorkOrdersUseCase } from './list-work-orders.use-case';
import { RejectWorkOrderUseCase } from './reject-work-order.use-case';
import { ResumeWorkOrderUseCase } from './resume-work-order.use-case';
import { StartWorkOrderUseCase } from './start-work-order.use-case';
import { ToggleChecklistItemUseCase } from './toggle-checklist-item.use-case';
import { UploadAttachmentUseCase } from './upload-attachment.use-case';
import { VerifyWorkOrderUseCase } from './verify-work-order.use-case';

const NOW = new Date('2026-12-26T10:00:00.000Z');

class FixedClock extends Clock {
  now(): Date {
    return NOW;
  }
}

function makeDetail(overrides: Partial<WorkOrderDetailDto> = {}): WorkOrderDetailDto {
  return {
    id: overrides.id ?? '00000000-0000-4000-8000-000000000001',
    number: overrides.number ?? 42,
    formattedNumber: formatWorkOrderNumber(overrides.number ?? 42),
    title: overrides.title ?? 'AC not cooling',
    description: overrides.description ?? 'Warm air blowing from vent',
    source: WorkOrderSource.REQUEST,
    priority: overrides.priority ?? Priority.MEDIUM,
    status: overrides.status ?? WorkOrderStatus.NEW,
    version: overrides.version ?? 0,
    holdReason: null,
    completionNotes: null,
    location: {
      id: '00000000-0000-4000-8000-000000000010',
      name: 'Room 101',
      code: 'RM-101',
      breadcrumb: 'Campus › Building A › Floor 1 › Room 101',
    },
    asset: null,
    category: null,
    requester: overrides.requester ?? {
      id: 'req-1',
      name: 'Maya',
      email: 'maya@example.com',
    },
    assignee: overrides.assignee ?? null,
    sla: {
      slaCalendar: CalendarKind.ALWAYS_ON,
      responseTargetMinutes: 480,
      resolutionTargetMinutes: 2880,
      atRiskThresholdPercent: 80,
      responseDueAt: new Date(NOW.getTime() + 480 * 60_000).toISOString(),
      resolutionDueAt: new Date(NOW.getTime() + 2880 * 60_000).toISOString(),
      respondedAt: null,
      resolvedAt: null,
      holdStartedAt: null,
      pausedWorkingMinutes: 0,
    },
    checklist: overrides.checklist ?? [],
    history: [],
    comments: overrides.comments ?? [],
    attachments: overrides.attachments ?? [],
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  };
}

const fakeSlaClock: SlaClockPort = {
  computeInitialSnapshot: async (_priority, createdAt) => ({
    slaCalendar: CalendarKind.ALWAYS_ON,
    responseTargetMinutes: 480,
    resolutionTargetMinutes: 2880,
    atRiskThresholdPercent: 80,
    responseDueAt: new Date(createdAt.getTime() + 480 * 60_000),
    resolutionDueAt: new Date(createdAt.getTime() + 2880 * 60_000),
    respondedAt: null,
    resolvedAt: null,
    holdStartedAt: null,
    pausedWorkingMinutes: 0,
  }),
  onStarted: async (s) => s,
  onHeld: async (s) => s,
  onResumed: async (s) => s,
  onCompleted: async (s) => s,
  onRejected: async (s) => s,
};

function makeSlaClock(overrides: Partial<SlaClockPort>): SlaClockPort {
  return {
    computeInitialSnapshot:
      overrides.computeInitialSnapshot ?? fakeSlaClock.computeInitialSnapshot,
    onStarted: overrides.onStarted ?? fakeSlaClock.onStarted,
    onHeld: overrides.onHeld ?? fakeSlaClock.onHeld,
    onResumed: overrides.onResumed ?? fakeSlaClock.onResumed,
    onCompleted: overrides.onCompleted ?? fakeSlaClock.onCompleted,
    onRejected: overrides.onRejected ?? fakeSlaClock.onRejected,
  };
}

function makeOrder(
  overrides: Partial<{
    status: WorkOrderStatus;
    version: number;
    requesterId: string;
    assigneeId: string | null;
    checklist: ChecklistItemSnapshot[];
  }> = {},
) {
  return new WorkOrder({
    id: '00000000-0000-4000-8000-000000000001',
    number: 42,
    title: 'AC not cooling',
    description: 'Warm air blowing from vent',
    source: WorkOrderSource.REQUEST,
    priority: Priority.MEDIUM,
    status: overrides.status ?? WorkOrderStatus.NEW,
    categoryId: null,
    locationId: '00000000-0000-4000-8000-000000000010',
    assetId: null,
    requesterId: overrides.requesterId ?? 'req-1',
    assigneeId: overrides.assigneeId ?? null,
    holdReason: null,
    completionNotes: null,
    sla: {
      slaCalendar: CalendarKind.ALWAYS_ON,
      responseTargetMinutes: 480,
      resolutionTargetMinutes: 2880,
      atRiskThresholdPercent: 80,
      responseDueAt: new Date(NOW.getTime() + 480 * 60_000),
      resolutionDueAt: new Date(NOW.getTime() + 2880 * 60_000),
      respondedAt: null,
      resolvedAt: null,
      holdStartedAt: null,
      pausedWorkingMinutes: 0,
    },
    checklist: overrides.checklist ?? [],
    version: overrides.version ?? 0,
    createdAt: NOW,
    updatedAt: NOW,
  });
}

function makePublisher() {
  const published: WorkOrderDomainEvent[] = [];
  const publisher: WorkOrderEventPublisher = {
    publish: (event) => {
      published.push(event);
    },
    publishAll: (events) => {
      published.push(...events);
    },
  };
  return { published, publisher };
}

describe('Work orders use cases', () => {
  const clock = new FixedClock();
  const slaClock = fakeSlaClock;

  const activeLocation = new Location({
    id: 'loc-1',
    parentId: null,
    type: LocationType.SITE,
    name: 'Campus',
    code: 'CAMP',
  });

  const makeAsset = (status: AssetStatus) =>
    new Asset({
      id: 'asset-1',
      name: 'Chiller 1',
      assetTypeId: 'at-1',
      locationId: 'loc-1',
      serialNumber: 'SN-1',
      installDate: null,
      status,
      createdAt: NOW,
      updatedAt: NOW,
    });

  const techUser = new User({
    id: 'tech-1',
    email: 'sam@example.com',
    name: 'Sam',
    role: Role.TECHNICIAN,
    active: true,
    passwordHash: 'hash',
  });

  describe('CreateWorkOrderUseCase', () => {
    it('creates a work order and emits work-order.created after commit', async () => {
      const { published, publisher } = makePublisher();
      const repo = {
        createWithHistory: jest.fn().mockResolvedValue(makeDetail()),
      } as unknown as WorkOrderRepository;
      const locations = {
        findById: jest.fn().mockResolvedValue(activeLocation),
      } as unknown as LocationRepository;
      const assets = {
        findById: jest.fn().mockResolvedValue(makeAsset(AssetStatus.ACTIVE)),
      } as unknown as AssetRepository;
      const categories = {
        findById: jest.fn().mockResolvedValue(new Category({ id: 'cat-1', name: 'HVAC' })),
      } as unknown as CategoryRepository;

      const useCase = new CreateWorkOrderUseCase(
        repo,
        locations,
        assets,
        categories,
        slaClock,
        publisher,
        clock,
      );

      const res = await useCase.execute({
        actor: { userId: 'req-1', role: Role.REQUESTER },
        title: 'AC not cooling',
        description: 'Warm air blowing from vent',
        locationId: 'loc-1',
        assetId: 'asset-1',
        categoryId: 'cat-1',
      });

      expect(res.formattedNumber).toBe('WO-0042');
      expect(published).toHaveLength(1);
      expect(published[0].name).toBe(WORK_ORDER_EVENTS.CREATED);
    });

    it('rejects RETIRED asset with AssetRetiredError and emits zero events', async () => {
      const { published, publisher } = makePublisher();
      const repo = { createWithHistory: jest.fn() } as unknown as WorkOrderRepository;
      const locations = {
        findById: jest.fn().mockResolvedValue(activeLocation),
      } as unknown as LocationRepository;
      const assets = {
        findById: jest.fn().mockResolvedValue(makeAsset(AssetStatus.RETIRED)),
      } as unknown as AssetRepository;
      const categories = { findById: jest.fn() } as unknown as CategoryRepository;

      const useCase = new CreateWorkOrderUseCase(
        repo,
        locations,
        assets,
        categories,
        slaClock,
        publisher,
        clock,
      );

      await expect(
        useCase.execute({
          actor: { userId: 'req-1', role: Role.REQUESTER },
          title: 'Fix retired unit',
          description: 'Desc',
          locationId: 'loc-1',
          assetId: 'asset-1',
        }),
      ).rejects.toThrow(AssetRetiredError);
      expect(published).toHaveLength(0);
    });

    it('emits zero events when create transaction rolls back (E02-REQ-12)', async () => {
      const { published, publisher } = makePublisher();
      const repo = {
        createWithHistory: jest.fn().mockRejectedValue(new Error('DB rollback')),
      } as unknown as WorkOrderRepository;
      const locations = {
        findById: jest.fn().mockResolvedValue(activeLocation),
      } as unknown as LocationRepository;
      const assets = { findById: jest.fn() } as unknown as AssetRepository;
      const categories = { findById: jest.fn() } as unknown as CategoryRepository;

      const useCase = new CreateWorkOrderUseCase(
        repo,
        locations,
        assets,
        categories,
        slaClock,
        publisher,
        clock,
      );

      await expect(
        useCase.execute({
          actor: { userId: 'req-1', role: Role.REQUESTER },
          title: 'AC',
          description: 'Broken',
          locationId: 'loc-1',
        }),
      ).rejects.toThrow('DB rollback');
      expect(published).toHaveLength(0);
    });

    it('throws NotFoundError when location/asset/category missing', async () => {
      const { publisher } = makePublisher();
      const repo = { createWithHistory: jest.fn() } as unknown as WorkOrderRepository;
      const useCase = new CreateWorkOrderUseCase(
        repo,
        { findById: jest.fn().mockResolvedValue(null) } as unknown as LocationRepository,
        { findById: jest.fn() } as unknown as AssetRepository,
        { findById: jest.fn() } as unknown as CategoryRepository,
        slaClock,
        publisher,
        clock,
      );

      await expect(
        useCase.execute({
          actor: { userId: 'req-1', role: Role.REQUESTER },
          title: 'AC',
          description: 'Broken',
          locationId: 'missing',
        }),
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('ListWorkOrdersUseCase & GetWorkOrderUseCase', () => {
    it('enforces role scoping in list filter', async () => {
      const list = jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
      const useCase = new ListWorkOrdersUseCase({ list } as unknown as WorkOrderRepository);

      await useCase.execute(
        { userId: 'req-1', role: Role.REQUESTER },
        { requesterId: 'someone-else', page: 1, pageSize: 20 },
      );
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ requesterId: 'req-1' }),
      );

      await useCase.execute(
        { userId: 'tech-1', role: Role.TECHNICIAN },
        { assigneeId: 'someone-else', page: 1, pageSize: 20 },
      );
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ assigneeId: 'tech-1' }),
      );

      await useCase.execute(
        { userId: 'mgr-1', role: Role.MANAGER },
        { page: 1, pageSize: 20 },
      );
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ requesterId: undefined, assigneeId: undefined }),
      );
    });

    it('denies out-of-scope detail read and throws 404 if missing', async () => {
      const useCase = new GetWorkOrderUseCase({
        findDetailById: jest.fn().mockResolvedValue(makeDetail({ requester: { id: 'req-1', name: 'M', email: 'm@x.com' } })),
      } as unknown as WorkOrderRepository);

      await expect(
        useCase.execute({ userId: 'req-2', role: Role.REQUESTER }, 'wo-1'),
      ).rejects.toThrow(WorkOrderForbiddenError);

      const missingUseCase = new GetWorkOrderUseCase({
        findDetailById: jest.fn().mockResolvedValue(null),
      } as unknown as WorkOrderRepository);
      await expect(
        missingUseCase.execute({ userId: 'mgr-1', role: Role.MANAGER }, 'wo-missing'),
      ).rejects.toThrow(WorkOrderNotFoundError);
    });
  });

  describe('AssignWorkOrderUseCase', () => {
    it('assigns NEW order and emits assigned + status-changed after commit', async () => {
      const { published, publisher } = makePublisher();
      const repo = {
        findById: jest.fn().mockResolvedValue(makeOrder({ status: WorkOrderStatus.NEW, version: 0 })),
        updateWithHistory: jest.fn().mockResolvedValue(makeDetail({ status: WorkOrderStatus.ASSIGNED, version: 1, priority: Priority.HIGH })),
      } as unknown as WorkOrderRepository;
      const users = {
        findById: jest.fn().mockResolvedValue(techUser),
      } as unknown as UserRepository;

      const useCase = new AssignWorkOrderUseCase(repo, users, publisher, clock);
      await useCase.execute({
        id: 'wo-1',
        actor: { userId: 'mgr-1', role: Role.MANAGER },
        priority: Priority.HIGH,
        assigneeId: 'tech-1',
        expectedVersion: 0,
      });

      expect(published.map((e) => e.name)).toEqual([
        WORK_ORDER_EVENTS.ASSIGNED,
        WORK_ORDER_EVENTS.STATUS_CHANGED,
      ]);
    });

    it('emits only assigned event on reassignment', async () => {
      const { published, publisher } = makePublisher();
      const repo = {
        findById: jest.fn().mockResolvedValue(makeOrder({ status: WorkOrderStatus.IN_PROGRESS, version: 2, assigneeId: 'tech-old' })),
        updateWithHistory: jest.fn().mockResolvedValue(makeDetail({ status: WorkOrderStatus.IN_PROGRESS, version: 3 })),
      } as unknown as WorkOrderRepository;
      const users = {
        findById: jest.fn().mockResolvedValue(techUser),
      } as unknown as UserRepository;

      const useCase = new AssignWorkOrderUseCase(repo, users, publisher, clock);
      await useCase.execute({
        id: 'wo-1',
        actor: { userId: 'adm-1', role: Role.ADMIN },
        priority: Priority.CRITICAL,
        assigneeId: 'tech-1',
        expectedVersion: 2,
      });

      expect(published.map((e) => e.name)).toEqual([WORK_ORDER_EVENTS.ASSIGNED]);
    });

    it('rejects inactive or non-technician assignee and stale version', async () => {
      const { published, publisher } = makePublisher();
      const inactiveTech = new User({
        id: 'tech-2',
        email: 'i@x.com',
        name: 'Inactive',
        role: Role.TECHNICIAN,
        active: false,
        passwordHash: 'hash',
      });
      const repo = {
        findById: jest.fn().mockResolvedValue(makeOrder({ status: WorkOrderStatus.NEW, version: 1 })),
        updateWithHistory: jest.fn(),
      } as unknown as WorkOrderRepository;

      const inactiveUseCase = new AssignWorkOrderUseCase(
        repo,
        { findById: jest.fn().mockResolvedValue(inactiveTech) } as unknown as UserRepository,
        publisher,
        clock,
      );
      await expect(
        inactiveUseCase.execute({
          id: 'wo-1',
          actor: { userId: 'mgr-1', role: Role.MANAGER },
          priority: Priority.HIGH,
          assigneeId: 'tech-2',
          expectedVersion: 1,
        }),
      ).rejects.toThrow(ValidationError);

      const staleUseCase = new AssignWorkOrderUseCase(
        repo,
        { findById: jest.fn().mockResolvedValue(techUser) } as unknown as UserRepository,
        publisher,
        clock,
      );
      await expect(
        staleUseCase.execute({
          id: 'wo-1',
          actor: { userId: 'mgr-1', role: Role.MANAGER },
          priority: Priority.HIGH,
          assigneeId: 'tech-1',
          expectedVersion: 0,
        }),
      ).rejects.toThrow(VersionConflictError);
      expect(published).toHaveLength(0);
    });

    it('emits zero events when assign transaction rolls back', async () => {
      const { published, publisher } = makePublisher();
      const repo = {
        findById: jest.fn().mockResolvedValue(makeOrder({ status: WorkOrderStatus.NEW, version: 0 })),
        updateWithHistory: jest.fn().mockRejectedValue(new Error('TX failed')),
      } as unknown as WorkOrderRepository;
      const users = {
        findById: jest.fn().mockResolvedValue(techUser),
      } as unknown as UserRepository;

      const useCase = new AssignWorkOrderUseCase(repo, users, publisher, clock);
      await expect(
        useCase.execute({
          id: 'wo-1',
          actor: { userId: 'mgr-1', role: Role.MANAGER },
          priority: Priority.HIGH,
          assigneeId: 'tech-1',
          expectedVersion: 0,
        }),
      ).rejects.toThrow('TX failed');
      expect(published).toHaveLength(0);
    });
  });

  describe('CancelWorkOrderUseCase', () => {
    it('cancels and emits status-changed after commit, zero events on rollback', async () => {
      const { published, publisher } = makePublisher();
      const repo = {
        findById: jest.fn().mockResolvedValue(makeOrder({ status: WorkOrderStatus.NEW, version: 0, requesterId: 'req-1' })),
        updateWithHistory: jest.fn().mockResolvedValue(makeDetail({ status: WorkOrderStatus.CANCELLED, version: 1 })),
      } as unknown as WorkOrderRepository;

      const useCase = new CancelWorkOrderUseCase(repo, publisher, clock);
      await useCase.execute({
        id: 'wo-1',
        actor: { userId: 'req-1', role: Role.REQUESTER },
        reason: 'Fixed already',
        expectedVersion: 0,
      });

      expect(published).toHaveLength(1);
      expect(published[0].name).toBe(WORK_ORDER_EVENTS.STATUS_CHANGED);

      const failRepo = {
        findById: jest.fn().mockResolvedValue(makeOrder({ status: WorkOrderStatus.NEW, version: 0, requesterId: 'req-1' })),
        updateWithHistory: jest.fn().mockRejectedValue(new Error('Cancel TX failed')),
      } as unknown as WorkOrderRepository;
      const { published: failEvents, publisher: failPublisher } = makePublisher();
      const failUseCase = new CancelWorkOrderUseCase(failRepo, failPublisher, clock);
      await expect(
        failUseCase.execute({
          id: 'wo-1',
          actor: { userId: 'req-1', role: Role.REQUESTER },
          reason: 'Fixed already',
          expectedVersion: 0,
        }),
      ).rejects.toThrow('Cancel TX failed');
      expect(failEvents).toHaveLength(0);
    });

    it('throws WorkOrderForbiddenError instead of VersionConflictError for unauthorized cancel with stale version', async () => {
      const { published, publisher } = makePublisher();
      const repo = {
        findById: jest.fn().mockResolvedValue(
          makeOrder({ status: WorkOrderStatus.ASSIGNED, version: 3, requesterId: 'req-1' }),
        ),
        updateWithHistory: jest.fn(),
      } as unknown as WorkOrderRepository;

      const useCase = new CancelWorkOrderUseCase(repo, publisher, clock);
      await expect(
        useCase.execute({
          id: 'wo-1',
          actor: { userId: 'req-1', role: Role.REQUESTER },
          reason: 'No longer needed',
          expectedVersion: 0,
        }),
      ).rejects.toThrow(WorkOrderForbiddenError);

      await expect(
        useCase.execute({
          id: 'wo-1',
          actor: { userId: 'req-2', role: Role.REQUESTER },
          reason: 'Not mine',
          expectedVersion: 0,
        }),
      ).rejects.toThrow(WorkOrderForbiddenError);

      expect(repo.updateWithHistory).not.toHaveBeenCalled();
      expect(published).toHaveLength(0);
    });
  });

  describe('Execution lifecycle use cases', () => {
    it('StartWorkOrderUseCase calls SlaClockPort.onStarted and emits event only after commit', async () => {
      const { published, publisher } = makePublisher();
      const onStarted = jest.fn(async (s) => ({ ...s, respondedAt: NOW }));
      const repo = {
        findById: jest.fn().mockResolvedValue(
          makeOrder({ status: WorkOrderStatus.ASSIGNED, assigneeId: 'tech-1', version: 1 }),
        ),
        updateWithHistory: jest.fn().mockResolvedValue(
          makeDetail({ status: WorkOrderStatus.IN_PROGRESS, version: 2 }),
        ),
      } as unknown as WorkOrderRepository;

      const useCase = new StartWorkOrderUseCase(
        repo,
        makeSlaClock({ onStarted }),
        publisher,
        clock,
      );
      await useCase.execute({
        id: 'wo-1',
        actor: { userId: 'tech-1', role: Role.TECHNICIAN },
        expectedVersion: 1,
      });

      expect(onStarted).toHaveBeenCalled();
      expect(repo.updateWithHistory).toHaveBeenCalledWith(
        expect.objectContaining({
          expectedVersion: 1,
          data: expect.objectContaining({
            status: WorkOrderStatus.IN_PROGRESS,
            respondedAt: NOW,
          }),
        }),
      );
      expect(published).toHaveLength(1);
      expect(published[0].name).toBe(WORK_ORDER_EVENTS.STATUS_CHANGED);
    });

    it('StartWorkOrderUseCase enforces guard precedence before VERSION_CONFLICT (E02-REQ-10a)', async () => {
      const { published, publisher } = makePublisher();
      const repo = {
        findById: jest.fn().mockResolvedValue(
          makeOrder({ status: WorkOrderStatus.NEW, assigneeId: 'tech-1', version: 5 }),
        ),
        updateWithHistory: jest.fn(),
      } as unknown as WorkOrderRepository;

      const useCase = new StartWorkOrderUseCase(repo, slaClock, publisher, clock);
      await expect(
        useCase.execute({
          id: 'wo-1',
          actor: { userId: 'tech-2', role: Role.TECHNICIAN },
          expectedVersion: 0,
        }),
      ).rejects.toThrow(WorkOrderForbiddenError);

      await expect(
        useCase.execute({
          id: 'wo-1',
          actor: { userId: 'tech-1', role: Role.TECHNICIAN },
          expectedVersion: 0,
        }),
      ).rejects.toThrow(InvalidWorkOrderTransitionError);

      expect(repo.updateWithHistory).not.toHaveBeenCalled();
      expect(published).toHaveLength(0);
    });

    it('Hold/Resume call SlaClockPort hooks and suppress events on rollback', async () => {
      const { published, publisher } = makePublisher();
      const onHeld = jest.fn(async (s) => ({ ...s, holdStartedAt: NOW }));
      const onResumed = jest.fn(async (s) => ({
        ...s,
        holdStartedAt: null,
        pausedWorkingMinutes: 15,
      }));
      const holdRepo = {
        findById: jest.fn().mockResolvedValue(
          makeOrder({ status: WorkOrderStatus.IN_PROGRESS, assigneeId: 'tech-1', version: 2 }),
        ),
        updateWithHistory: jest.fn().mockRejectedValue(new Error('DB down')),
      } as unknown as WorkOrderRepository;

      const holdUseCase = new HoldWorkOrderUseCase(
        holdRepo,
        makeSlaClock({ onHeld }),
        publisher,
        clock,
      );
      await expect(
        holdUseCase.execute({
          id: 'wo-1',
          actor: { userId: 'tech-1', role: Role.TECHNICIAN },
          reason: 'Awaiting valve',
          expectedVersion: 2,
        }),
      ).rejects.toThrow('DB down');
      expect(published).toHaveLength(0);

      const resumeRepo = {
        findById: jest.fn().mockResolvedValue(
          makeOrder({ status: WorkOrderStatus.ON_HOLD, assigneeId: 'tech-1', version: 3 }),
        ),
        updateWithHistory: jest.fn().mockResolvedValue(
          makeDetail({ status: WorkOrderStatus.IN_PROGRESS, version: 4 }),
        ),
      } as unknown as WorkOrderRepository;
      const resumeUseCase = new ResumeWorkOrderUseCase(
        resumeRepo,
        makeSlaClock({ onResumed }),
        publisher,
        clock,
      );
      await resumeUseCase.execute({
        id: 'wo-1',
        actor: { userId: 'mgr-1', role: Role.MANAGER },
        expectedVersion: 3,
      });
      expect(onResumed).toHaveBeenCalled();
      expect(resumeRepo.updateWithHistory).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            holdReason: null,
            pausedWorkingMinutes: 15,
          }),
        }),
      );
      expect(published).toHaveLength(1);
    });

    it('ToggleChecklistItemUseCase updates doneAt/doneById without version bump', async () => {
      const updateChecklistItem = jest.fn().mockResolvedValue({
        id: 'chk-1',
        position: 1,
        label: 'Safety check',
        required: true,
        done: true,
        doneAt: NOW.toISOString(),
        doneById: 'tech-1',
      });
      const repo = {
        findById: jest.fn().mockResolvedValue(
          makeOrder({ status: WorkOrderStatus.IN_PROGRESS, assigneeId: 'tech-1' }),
        ),
        updateChecklistItem,
      } as unknown as WorkOrderRepository;

      const useCase = new ToggleChecklistItemUseCase(repo, clock);
      await useCase.execute({
        workOrderId: 'wo-1',
        itemId: 'chk-1',
        actor: { userId: 'tech-1', role: Role.TECHNICIAN },
        done: true,
      });
      expect(updateChecklistItem).toHaveBeenCalledWith({
        workOrderId: 'wo-1',
        itemId: 'chk-1',
        done: true,
        doneAt: NOW,
        doneById: 'tech-1',
      });
    });

    it('CompleteWorkOrderUseCase blocks unchecked required checklist items and allows optional notes', async () => {
      const { published, publisher } = makePublisher();
      const blockedRepo = {
        findById: jest.fn().mockResolvedValue(
          makeOrder({
            status: WorkOrderStatus.IN_PROGRESS,
            assigneeId: 'tech-1',
            version: 2,
            checklist: [
              {
                id: 'chk-1',
                position: 1,
                label: 'Inspect coil',
                required: true,
                done: false,
                doneAt: null,
                doneById: null,
              },
            ],
          }),
        ),
        updateWithHistory: jest.fn(),
      } as unknown as WorkOrderRepository;

      const blockedUseCase = new CompleteWorkOrderUseCase(
        blockedRepo,
        slaClock,
        publisher,
        clock,
      );
      await expect(
        blockedUseCase.execute({
          id: 'wo-1',
          actor: { userId: 'tech-1', role: Role.TECHNICIAN },
          expectedVersion: 2,
        }),
      ).rejects.toThrow(ChecklistIncompleteError);
      expect(published).toHaveLength(0);

      const onCompleted = jest.fn(async (s) => ({ ...s, resolvedAt: NOW }));
      const okRepo = {
        findById: jest.fn().mockResolvedValue(
          makeOrder({ status: WorkOrderStatus.IN_PROGRESS, assigneeId: 'tech-1', version: 2 }),
        ),
        updateWithHistory: jest.fn().mockResolvedValue(
          makeDetail({ status: WorkOrderStatus.COMPLETED, version: 3 }),
        ),
      } as unknown as WorkOrderRepository;
      const okUseCase = new CompleteWorkOrderUseCase(
        okRepo,
        makeSlaClock({ onCompleted }),
        publisher,
        clock,
      );
      await okUseCase.execute({
        id: 'wo-1',
        actor: { userId: 'tech-1', role: Role.TECHNICIAN },
        expectedVersion: 2,
      });
      expect(onCompleted).toHaveBeenCalled();
      expect(okRepo.updateWithHistory).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            completionNotes: null,
            resolvedAt: NOW,
          }),
        }),
      );
    });

    it('Verify and Reject use cases call SlaClockPort.onRejected and emit events', async () => {
      const { published, publisher } = makePublisher();
      const shiftedDueAt = new Date(NOW.getTime() + 2925 * 60_000);
      const onRejected = jest.fn(async (s) => ({
        ...s,
        resolvedAt: null,
        pausedWorkingMinutes: 45,
        resolutionDueAt: shiftedDueAt,
      }));
      const rejectRepo = {
        findById: jest.fn().mockResolvedValue(
          makeOrder({ status: WorkOrderStatus.COMPLETED, assigneeId: 'tech-1', version: 4 }),
        ),
        updateWithHistory: jest.fn().mockResolvedValue(
          makeDetail({ status: WorkOrderStatus.IN_PROGRESS, version: 5 }),
        ),
      } as unknown as WorkOrderRepository;
      const rejectUseCase = new RejectWorkOrderUseCase(
        rejectRepo,
        makeSlaClock({ onRejected }),
        publisher,
        clock,
      );
      await rejectUseCase.execute({
        id: 'wo-1',
        actor: { userId: 'mgr-1', role: Role.MANAGER },
        reason: 'Still leaking',
        expectedVersion: 4,
      });
      expect(onRejected).toHaveBeenCalled();
      expect(rejectRepo.updateWithHistory).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: WorkOrderStatus.IN_PROGRESS,
            resolvedAt: null,
            pausedWorkingMinutes: 45,
            resolutionDueAt: shiftedDueAt,
          }),
        }),
      );

      const verifyRepo = {
        findById: jest.fn().mockResolvedValue(
          makeOrder({ status: WorkOrderStatus.COMPLETED, assigneeId: 'tech-1', version: 5 }),
        ),
        updateWithHistory: jest.fn().mockResolvedValue(
          makeDetail({ status: WorkOrderStatus.VERIFIED, version: 6 }),
        ),
      } as unknown as WorkOrderRepository;
      const verifyUseCase = new VerifyWorkOrderUseCase(verifyRepo, publisher, clock);
      await verifyUseCase.execute({
        id: 'wo-1',
        actor: { userId: 'adm-1', role: Role.ADMIN },
        expectedVersion: 5,
      });
      expect(published).toHaveLength(2);
    });
  });

  describe('Comments and attachments use cases', () => {
    it('AddCommentUseCase trims body, checks scope, and appends without version bump', async () => {
      const addComment = jest.fn().mockResolvedValue({
        id: 'c-1',
        workOrderId: 'wo-1',
        author: { id: 'req-1', name: 'Maya', email: 'maya@example.com' },
        body: 'Leak is getting worse',
        createdAt: NOW.toISOString(),
      });
      const repo = {
        findById: jest.fn().mockResolvedValue(makeOrder({ requesterId: 'req-1' })),
        addComment,
      } as unknown as WorkOrderRepository;

      const useCase = new AddCommentUseCase(repo, clock);
      const res = await useCase.execute({
        workOrderId: 'wo-1',
        actor: { userId: 'req-1', role: Role.REQUESTER },
        body: '  Leak is getting worse  ',
      });
      expect(res.body).toBe('Leak is getting worse');
      expect(addComment).toHaveBeenCalledWith({
        workOrderId: 'wo-1',
        authorId: 'req-1',
        body: 'Leak is getting worse',
        createdAt: NOW,
      });

      await expect(
        useCase.execute({
          workOrderId: 'wo-1',
          actor: { userId: 'req-2', role: Role.REQUESTER },
          body: 'Not my order',
        }),
      ).rejects.toThrow(WorkOrderForbiddenError);

      await expect(
        useCase.execute({
          workOrderId: 'wo-1',
          actor: { userId: 'req-1', role: Role.REQUESTER },
          body: '   ',
        }),
      ).rejects.toThrow(WorkOrderValidationError);
    });

    it('UploadAttachmentUseCase validates MIME, size, and 10-file cap', async () => {
      const putObject = jest.fn().mockResolvedValue(undefined);
      const fileStorage: FileStorage = {
        putObject,
        getObject: jest.fn(),
        deleteObject: jest.fn().mockResolvedValue(undefined),
      };
      const repo = {
        findById: jest.fn().mockResolvedValue(makeOrder({ requesterId: 'req-1' })),
        countAttachments: jest.fn().mockResolvedValue(0),
        createAttachment: jest.fn().mockResolvedValue({
          id: 'att-1',
          workOrderId: 'wo-1',
          fileName: 'photo.jpg',
          contentType: 'image/jpeg',
          sizeBytes: 4,
          uploadedBy: { id: 'req-1', name: 'Maya', email: 'maya@example.com' },
          downloadUrl: '/work-orders/wo-1/attachments/att-1',
          createdAt: NOW.toISOString(),
        }),
      } as unknown as WorkOrderRepository;

      const useCase = new UploadAttachmentUseCase(repo, fileStorage, clock);

      // Invalid MIME
      await expect(
        useCase.execute({
          workOrderId: 'wo-1',
          actor: { userId: 'req-1', role: Role.REQUESTER },
          file: {
            originalname: 'doc.pdf',
            mimetype: 'application/pdf',
            size: 100,
            buffer: Buffer.alloc(100),
          },
        }),
      ).rejects.toThrow(WorkOrderValidationError);

      // Exceeds 10 MB
      await expect(
        useCase.execute({
          workOrderId: 'wo-1',
          actor: { userId: 'req-1', role: Role.REQUESTER },
          file: {
            originalname: 'huge.jpg',
            mimetype: 'image/jpeg',
            size: 11 * 1024 * 1024,
            buffer: Buffer.alloc(11 * 1024 * 1024),
          },
        }),
      ).rejects.toThrow(WorkOrderValidationError);

      // 10-file cap reached
      (repo.countAttachments as jest.Mock).mockResolvedValueOnce(10);
      await expect(
        useCase.execute({
          workOrderId: 'wo-1',
          actor: { userId: 'req-1', role: Role.REQUESTER },
          file: {
            originalname: 'eleventh.png',
            mimetype: 'image/png',
            size: 4,
            buffer: Buffer.from('test'),
          },
        }),
      ).rejects.toThrow(AttachmentLimitReachedError);

      // Valid upload
      const ok = await useCase.execute({
        workOrderId: 'wo-1',
        actor: { userId: 'req-1', role: Role.REQUESTER },
        file: {
          originalname: '../my photo.jpg',
          mimetype: 'image/jpeg',
          size: 4,
          buffer: Buffer.from('test'),
        },
      });
      expect(ok.fileName).toBe('photo.jpg');
      expect(putObject).toHaveBeenCalledWith(
        expect.objectContaining({
          key: expect.stringMatching(/^work-orders\/wo-1\/[^/]+-my_photo\.jpg$/),
          contentType: 'image/jpeg',
        }),
      );
    });

    it('UploadAttachmentUseCase rolls back S3 object if DB insert fails (E02-REQ-14b)', async () => {
      const putObject = jest.fn().mockResolvedValue(undefined);
      const deleteObject = jest.fn().mockResolvedValue(undefined);
      const fileStorage: FileStorage = {
        putObject,
        getObject: jest.fn(),
        deleteObject,
      };
      const dbError = new Error('DB insert failed');
      const repo = {
        findById: jest.fn().mockResolvedValue(makeOrder({ requesterId: 'req-1' })),
        countAttachments: jest.fn().mockResolvedValue(0),
        createAttachment: jest.fn().mockRejectedValue(dbError),
      } as unknown as WorkOrderRepository;

      const useCase = new UploadAttachmentUseCase(repo, fileStorage, clock);
      await expect(
        useCase.execute({
          workOrderId: 'wo-1',
          actor: { userId: 'req-1', role: Role.REQUESTER },
          file: {
            originalname: 'leak.webp',
            mimetype: 'image/webp',
            size: 4,
            buffer: Buffer.from('webp'),
          },
        }),
      ).rejects.toThrow(dbError);

      const storedKey = (putObject.mock.calls[0][0] as { key: string }).key;
      expect(deleteObject).toHaveBeenCalledWith(storedKey);
    });

    it('GetAttachmentUseCase enforces scope and streams stored bytes and MIME type', async () => {
      const bytes = Buffer.from('png-bytes');
      const fileStorage: FileStorage = {
        putObject: jest.fn(),
        getObject: jest.fn().mockResolvedValue({ body: bytes, contentType: 'image/png' }),
        deleteObject: jest.fn(),
      };
      const repo = {
        findById: jest.fn().mockResolvedValue(makeOrder({ requesterId: 'req-1' })),
        findAttachmentById: jest.fn().mockResolvedValue({
          id: 'att-1',
          workOrderId: 'wo-1',
          uploadedById: 'req-1',
          storageKey: 'work-orders/wo-1/att-1-photo.png',
          fileName: 'photo.png',
          contentType: 'image/png',
          sizeBytes: bytes.length,
          createdAt: NOW,
        }),
      } as unknown as WorkOrderRepository;

      const useCase = new GetAttachmentUseCase(repo, fileStorage);
      await expect(
        useCase.execute({
          workOrderId: 'wo-1',
          attachmentId: 'att-1',
          actor: { userId: 'req-2', role: Role.REQUESTER },
        }),
      ).rejects.toThrow(WorkOrderForbiddenError);

      const res = await useCase.execute({
        workOrderId: 'wo-1',
        attachmentId: 'att-1',
        actor: { userId: 'req-1', role: Role.REQUESTER },
      });
      expect(res.body).toEqual(bytes);
      expect(res.contentType).toBe('image/png');
    });

    it('DeleteAttachmentUseCase checks authorization, deletes row then S3 best-effort', async () => {
      const deleteObject = jest.fn().mockRejectedValue(new Error('S3 glitch'));
      const fileStorage: FileStorage = {
        putObject: jest.fn(),
        getObject: jest.fn(),
        deleteObject,
      };
      const deleteAttachment = jest.fn().mockResolvedValue(undefined);
      const repo = {
        findById: jest.fn().mockResolvedValue(makeOrder({ status: WorkOrderStatus.IN_PROGRESS, requesterId: 'req-1' })),
        findAttachmentById: jest.fn().mockResolvedValue({
          id: 'att-1',
          workOrderId: 'wo-1',
          uploadedById: 'req-1',
          storageKey: 'work-orders/wo-1/att-1-photo.png',
          fileName: 'photo.png',
          contentType: 'image/png',
          sizeBytes: 10,
          createdAt: NOW,
        }),
        deleteAttachment,
      } as unknown as WorkOrderRepository;

      const useCase = new DeleteAttachmentUseCase(repo, fileStorage);

      // Out-of-scope actor is forbidden before attachment lookup (prevents probing)
      (repo.findAttachmentById as jest.Mock).mockClear();
      await expect(
        useCase.execute({
          workOrderId: 'wo-1',
          attachmentId: 'non-existent-id',
          actor: { userId: 'req-2', role: Role.REQUESTER },
        }),
      ).rejects.toThrow(WorkOrderForbiddenError);
      expect(repo.findAttachmentById).not.toHaveBeenCalled();

      // Uploader on non-terminal succeeds even if S3 delete fails
      await expect(
        useCase.execute({
          workOrderId: 'wo-1',
          attachmentId: 'att-1',
          actor: { userId: 'req-1', role: Role.REQUESTER },
        }),
      ).resolves.toBeUndefined();
      expect(deleteAttachment).toHaveBeenCalledWith('wo-1', 'att-1');
      expect(deleteObject).toHaveBeenCalledWith('work-orders/wo-1/att-1-photo.png');

      // Missing attachment returns 404
      (repo.findAttachmentById as jest.Mock).mockResolvedValueOnce(null);
      await expect(
        useCase.execute({
          workOrderId: 'wo-1',
          attachmentId: 'missing',
          actor: { userId: 'mgr-1', role: Role.MANAGER },
        }),
      ).rejects.toThrow(AttachmentNotFoundError);
    });
  });
});
