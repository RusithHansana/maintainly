import { Injectable } from '@nestjs/common';
import type { WorkOrderDetailDto } from '@maintainly/contracts';
import { Clock } from '../../../../shared/domain/clock.port';
import {
  VersionConflictError,
  WorkOrderNotFoundError,
} from '../../domain/errors';
import type { WorkOrderActor } from '../../domain/work-order.aggregate';
import { WORK_ORDER_EVENTS } from '../domain-events';
import { SlaClockPort } from '../sla-clock.port';
import { WorkOrderEventPublisher } from '../work-order-event-publisher.port';
import { WorkOrderRepository } from '../work-order.repository';

export interface RejectWorkOrderInput {
  id: string;
  actor: WorkOrderActor;
  reason: string;
  expectedVersion: number;
}

@Injectable()
export class RejectWorkOrderUseCase {
  constructor(
    private readonly workOrders: WorkOrderRepository,
    private readonly slaClock: SlaClockPort,
    private readonly events: WorkOrderEventPublisher,
    private readonly clock: Clock,
  ) {}

  async execute(input: RejectWorkOrderInput): Promise<WorkOrderDetailDto> {
    const workOrder = await this.workOrders.findById(input.id);
    if (!workOrder) {
      throw new WorkOrderNotFoundError(input.id);
    }

    const currentVersion = workOrder.version;
    const now = this.clock.now();
    const result = workOrder.reject(input.actor, {
      reason: input.reason,
      now,
    });

    if (currentVersion !== input.expectedVersion) {
      throw new VersionConflictError();
    }

    const nextSla = await this.slaClock.onRejected(workOrder.sla, now);

    const updated = await this.workOrders.updateWithHistory({
      id: input.id,
      expectedVersion: input.expectedVersion,
      data: {
        status: workOrder.status,
        priority: workOrder.priority,
        assigneeId: workOrder.assigneeId,
        resolvedAt: nextSla.resolvedAt,
        pausedWorkingMinutes: nextSla.pausedWorkingMinutes,
        resolutionDueAt: nextSla.resolutionDueAt,
        updatedAt: now,
      },
      historyEntry: {
        fromStatus: result.fromStatus,
        toStatus: result.toStatus,
        actorId: input.actor.userId,
        reason: result.reason,
        createdAt: now,
      },
    });

    this.events.publish({
      name: WORK_ORDER_EVENTS.STATUS_CHANGED,
      payload: {
        workOrderId: updated.id,
        number: updated.number,
        fromStatus: result.fromStatus,
        toStatus: result.toStatus,
        actorId: input.actor.userId,
        reason: result.reason,
        assigneeId: workOrder.assigneeId,
        requesterId: workOrder.requesterId,
        occurredAt: now.toISOString(),
      },
    });

    return updated;
  }
}
