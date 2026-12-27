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

export interface CompleteWorkOrderInput {
  id: string;
  actor: WorkOrderActor;
  completionNotes?: string | null;
  expectedVersion: number;
}

@Injectable()
export class CompleteWorkOrderUseCase {
  constructor(
    private readonly workOrders: WorkOrderRepository,
    private readonly slaClock: SlaClockPort,
    private readonly events: WorkOrderEventPublisher,
    private readonly clock: Clock,
  ) {}

  async execute(input: CompleteWorkOrderInput): Promise<WorkOrderDetailDto> {
    const workOrder = await this.workOrders.findById(input.id);
    if (!workOrder) {
      throw new WorkOrderNotFoundError(input.id);
    }

    const currentVersion = workOrder.version;
    const now = this.clock.now();
    const result = workOrder.complete(input.actor, {
      completionNotes: input.completionNotes,
      now,
    });

    if (currentVersion !== input.expectedVersion) {
      throw new VersionConflictError();
    }

    const nextSla = await this.slaClock.onCompleted(workOrder.sla, now);

    const updated = await this.workOrders.updateWithHistory({
      id: input.id,
      expectedVersion: input.expectedVersion,
      data: {
        status: workOrder.status,
        priority: workOrder.priority,
        assigneeId: workOrder.assigneeId,
        completionNotes: workOrder.completionNotes,
        resolvedAt: nextSla.resolvedAt,
        updatedAt: now,
      },
      historyEntry: {
        fromStatus: result.fromStatus,
        toStatus: result.toStatus,
        actorId: input.actor.userId,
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
        assigneeId: workOrder.assigneeId,
        requesterId: workOrder.requesterId,
        occurredAt: now.toISOString(),
      },
    });

    return updated;
  }
}
