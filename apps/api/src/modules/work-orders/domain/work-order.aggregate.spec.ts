import {
  AssetStatus,
  CalendarKind,
  Priority,
  Role,
  WorkOrderSource,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';
import {
  AssetRetiredError,
  InvalidWorkOrderTransitionError,
  WorkOrderForbiddenError,
  WorkOrderValidationError,
} from './errors';
import type { SlaSnapshot } from './sla-snapshot';
import {
  WorkOrder,
  assertAssetAssignable,
  assertCanCreateWorkOrder,
  isTerminalStatus,
} from './work-order.aggregate';

const NOW = new Date('2026-12-26T10:00:00.000Z');

const SAMPLE_SLA: SlaSnapshot = {
  slaCalendar: CalendarKind.ALWAYS_ON,
  responseTargetMinutes: 240,
  resolutionTargetMinutes: 1440,
  atRiskThresholdPercent: 80,
  responseDueAt: new Date('2026-12-26T14:00:00.000Z'),
  resolutionDueAt: new Date('2026-12-27T10:00:00.000Z'),
  respondedAt: null,
  resolvedAt: null,
  holdStartedAt: null,
  pausedWorkingMinutes: 0,
};

function makeOrder(overrides: Partial<{ status: WorkOrderStatus; requesterId: string; assigneeId: string | null }> = {}) {
  return new WorkOrder({
    id: 'wo-1',
    number: 1,
    title: 'HVAC leaking water',
    description: 'Dripping near ceiling vent',
    source: WorkOrderSource.REQUEST,
    priority: Priority.MEDIUM,
    status: overrides.status ?? WorkOrderStatus.NEW,
    categoryId: null,
    locationId: 'loc-1',
    assetId: 'asset-1',
    requesterId: overrides.requesterId ?? 'req-1',
    assigneeId: overrides.assigneeId ?? null,
    holdReason: null,
    completionNotes: null,
    sla: SAMPLE_SLA,
    version: 0,
    createdAt: NOW,
    updatedAt: NOW,
  });
}

describe('WorkOrder aggregate', () => {
  describe('creation guards', () => {
    it('allows REQUESTER, MANAGER, and ADMIN to create', () => {
      for (const role of [Role.REQUESTER, Role.MANAGER, Role.ADMIN]) {
        expect(() => assertCanCreateWorkOrder({ userId: 'u1', role })).not.toThrow();
      }
    });

    it('forbids TECHNICIAN from creating', () => {
      expect(() =>
        assertCanCreateWorkOrder({ userId: 't1', role: Role.TECHNICIAN }),
      ).toThrow(WorkOrderForbiddenError);
    });

    it('creates a NEW REQUEST work order with version 0', () => {
      const wo = WorkOrder.createRequest({
        id: 'wo-1',
        actor: { userId: 'req-1', role: Role.REQUESTER },
        title: '  Broken light  ',
        description: '  Flickering in hallway  ',
        locationId: 'loc-1',
        assetId: null,
        categoryId: null,
        sla: SAMPLE_SLA,
        now: NOW,
      });

      expect(wo.title).toBe('Broken light');
      expect(wo.description).toBe('Flickering in hallway');
      expect(wo.status).toBe(WorkOrderStatus.NEW);
      expect(wo.source).toBe(WorkOrderSource.REQUEST);
      expect(wo.priority).toBe(Priority.MEDIUM);
      expect(wo.version).toBe(0);
      expect(wo.requesterId).toBe('req-1');
    });

    it('rejects RETIRED assets with AssetRetiredError', () => {
      expect(() => assertAssetAssignable(AssetStatus.RETIRED)).toThrow(AssetRetiredError);
      for (const status of [
        AssetStatus.ACTIVE,
        AssetStatus.UNDER_MAINTENANCE,
        AssetStatus.OUT_OF_SERVICE,
      ]) {
        expect(() => assertAssetAssignable(status)).not.toThrow();
      }
    });

    it('rejects empty title or description', () => {
      expect(() =>
        WorkOrder.createRequest({
          id: 'wo-1',
          actor: { userId: 'req-1', role: Role.REQUESTER },
          title: '   ',
          description: 'desc',
          locationId: 'loc-1',
          assetId: null,
          categoryId: null,
          sla: SAMPLE_SLA,
          now: NOW,
        }),
      ).toThrow(WorkOrderValidationError);
    });
  });

  describe('view scoping', () => {
    it('allows MANAGER and ADMIN to view any order', () => {
      const wo = makeOrder({ requesterId: 'req-1', assigneeId: 'tech-1' });
      expect(() => wo.assertCanView({ userId: 'm1', role: Role.MANAGER })).not.toThrow();
      expect(() => wo.assertCanView({ userId: 'a1', role: Role.ADMIN })).not.toThrow();
    });

    it('scopes REQUESTER to own requested orders', () => {
      const wo = makeOrder({ requesterId: 'req-1' });
      expect(() => wo.assertCanView({ userId: 'req-1', role: Role.REQUESTER })).not.toThrow();
      expect(() => wo.assertCanView({ userId: 'req-2', role: Role.REQUESTER })).toThrow(
        WorkOrderForbiddenError,
      );
    });

    it('scopes TECHNICIAN to assigned orders', () => {
      const wo = makeOrder({ assigneeId: 'tech-1' });
      expect(() => wo.assertCanView({ userId: 'tech-1', role: Role.TECHNICIAN })).not.toThrow();
      expect(() => wo.assertCanView({ userId: 'tech-2', role: Role.TECHNICIAN })).toThrow(
        WorkOrderForbiddenError,
      );
    });
  });

  describe('assign and reassign', () => {
    it('transitions NEW -> ASSIGNED and increments version', () => {
      const wo = makeOrder({ status: WorkOrderStatus.NEW });
      const result = wo.assign(
        { userId: 'mgr-1', role: Role.MANAGER },
        { assigneeId: 'tech-1', priority: Priority.HIGH, now: NOW },
      );

      expect(result).toEqual({
        previousAssigneeId: null,
        fromStatus: WorkOrderStatus.NEW,
        toStatus: WorkOrderStatus.ASSIGNED,
        statusChanged: true,
      });
      expect(wo.status).toBe(WorkOrderStatus.ASSIGNED);
      expect(wo.assigneeId).toBe('tech-1');
      expect(wo.priority).toBe(Priority.HIGH);
      expect(wo.version).toBe(1);
    });

    it('reassigns ASSIGNED, IN_PROGRESS, and ON_HOLD without changing status', () => {
      for (const status of [
        WorkOrderStatus.ASSIGNED,
        WorkOrderStatus.IN_PROGRESS,
        WorkOrderStatus.ON_HOLD,
      ]) {
        const wo = makeOrder({ status, assigneeId: 'tech-1' });
        const result = wo.assign(
          { userId: 'adm-1', role: Role.ADMIN },
          { assigneeId: 'tech-2', priority: Priority.CRITICAL, now: NOW },
        );
        expect(result.statusChanged).toBe(false);
        expect(result.previousAssigneeId).toBe('tech-1');
        expect(wo.status).toBe(status);
        expect(wo.assigneeId).toBe('tech-2');
        expect(wo.priority).toBe(Priority.CRITICAL);
        expect(wo.version).toBe(1);
      }
    });

    it('forbids non-manager/admin from assigning', () => {
      const wo = makeOrder({ status: WorkOrderStatus.NEW });
      expect(() =>
        wo.assign(
          { userId: 'req-1', role: Role.REQUESTER },
          { assigneeId: 'tech-1', priority: Priority.HIGH, now: NOW },
        ),
      ).toThrow(WorkOrderForbiddenError);
    });

    it('rejects assigning terminal or completed orders', () => {
      for (const status of [
        WorkOrderStatus.COMPLETED,
        WorkOrderStatus.VERIFIED,
        WorkOrderStatus.CANCELLED,
      ]) {
        const wo = makeOrder({ status });
        expect(() =>
          wo.assign(
            { userId: 'mgr-1', role: Role.MANAGER },
            { assigneeId: 'tech-1', priority: Priority.HIGH, now: NOW },
          ),
        ).toThrow(InvalidWorkOrderTransitionError);
      }
    });
  });

  describe('cancel', () => {
    it('allows REQUESTER to cancel own NEW order with trimmed reason', () => {
      const wo = makeOrder({ status: WorkOrderStatus.NEW, requesterId: 'req-1' });
      const result = wo.cancel(
        { userId: 'req-1', role: Role.REQUESTER },
        { reason: '  Duplicate request  ', now: NOW },
      );

      expect(result).toEqual({
        fromStatus: WorkOrderStatus.NEW,
        toStatus: WorkOrderStatus.CANCELLED,
        reason: 'Duplicate request',
      });
      expect(wo.status).toBe(WorkOrderStatus.CANCELLED);
      expect(wo.version).toBe(1);
    });

    it('forbids REQUESTER from cancelling non-NEW or another user order', () => {
      const assigned = makeOrder({ status: WorkOrderStatus.ASSIGNED, requesterId: 'req-1' });
      expect(() =>
        assigned.cancel(
          { userId: 'req-1', role: Role.REQUESTER },
          { reason: 'No longer needed', now: NOW },
        ),
      ).toThrow(WorkOrderForbiddenError);

      const other = makeOrder({ status: WorkOrderStatus.NEW, requesterId: 'req-1' });
      expect(() =>
        other.cancel(
          { userId: 'req-2', role: Role.REQUESTER },
          { reason: 'Oops', now: NOW },
        ),
      ).toThrow(WorkOrderForbiddenError);
    });

    it('allows MANAGER/ADMIN to cancel any non-terminal order', () => {
      for (const status of [
        WorkOrderStatus.NEW,
        WorkOrderStatus.ASSIGNED,
        WorkOrderStatus.IN_PROGRESS,
        WorkOrderStatus.ON_HOLD,
        WorkOrderStatus.COMPLETED,
      ]) {
        const wo = makeOrder({ status });
        wo.cancel({ userId: 'mgr-1', role: Role.MANAGER }, { reason: 'Cancelled', now: NOW });
        expect(wo.status).toBe(WorkOrderStatus.CANCELLED);
      }
    });

    it('forbids TECHNICIAN from cancelling', () => {
      const wo = makeOrder({ status: WorkOrderStatus.ASSIGNED, assigneeId: 'tech-1' });
      expect(() =>
        wo.cancel(
          { userId: 'tech-1', role: Role.TECHNICIAN },
          { reason: 'Cannot fix', now: NOW },
        ),
      ).toThrow(WorkOrderForbiddenError);
    });

    it('rejects blank reason and terminal orders', () => {
      const wo = makeOrder({ status: WorkOrderStatus.NEW });
      expect(() =>
        wo.cancel({ userId: 'mgr-1', role: Role.MANAGER }, { reason: '   ', now: NOW }),
      ).toThrow(WorkOrderValidationError);

      expect(isTerminalStatus(WorkOrderStatus.VERIFIED)).toBe(true);
      expect(isTerminalStatus(WorkOrderStatus.CANCELLED)).toBe(true);

      const verified = makeOrder({ status: WorkOrderStatus.VERIFIED });
      expect(() =>
        verified.cancel({ userId: 'mgr-1', role: Role.MANAGER }, { reason: 'Too late', now: NOW }),
      ).toThrow(InvalidWorkOrderTransitionError);
    });
  });
});
