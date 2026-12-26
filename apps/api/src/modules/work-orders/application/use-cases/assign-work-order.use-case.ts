import { Injectable } from '@nestjs/common';
import type { WorkOrderDetailDto } from '@maintainly/contracts';
import { Role, type Priority } from '@maintainly/contracts/enums';
import { Clock } from '../../../../shared/domain/clock.port';
import { NotFoundError, ValidationError } from '../../../../shared/domain/errors';
import { UserRepository } from '../../../identity/application/ports/user.repository';
import {
  VersionConflictError,
  WorkOrderNotFoundError,
} from '../../domain/errors';
import {
  assertCanAssignWorkOrder,
  type WorkOrderActor,
} from '../../domain/work-order.aggregate';
import { WORK_ORDER_EVENTS, type WorkOrderDomainEvent } from '../domain-events';
import { WorkOrderEventPublisher } from '../work-order-event-publisher.port';
import { WorkOrderRepository } from '../work-order.repository';

export interface AssignWorkOrderInput {
  id: string;
  actor: WorkOrderActor;
  priority: Priority;
  assigneeId: string;
  expectedVersion: number;
}

@Injectable()
export class AssignWorkOrderUseCase {
  constructor(
    private readonly workOrders: WorkOrderRepository,
    private readonly users: UserRepository,
    private readonly events: WorkOrderEventPublisher,
    private readonly clock: Clock,
  ) {}

  async execute(input: AssignWorkOrderInput): Promise<WorkOrderDetailDto> {
    assertCanAssignWorkOrder(input.actor);

    const workOrder = await this.workOrders.findById(input.id);
    if (!workOrder) {
      throw new WorkOrderNotFoundError(input.id);
    }

    const assignee = await this.users.findById(input.assigneeId);
    if (!assignee) {
      throw new NotFoundError(
        `Assignee ${input.assigneeId} not found.`,
        'USER_NOT_FOUND',
      );
    }
    if (!assignee.active || assignee.role !== Role.TECHNICIAN) {
      throw new ValidationError(
        'Assignee must be an active technician.',
        'INVALID_ASSIGNEE',
      );
    }

    if (workOrder.version !== input.expectedVersion) {
      throw new VersionConflictError();
    }

    const now = this.clock.now();
    const result = workOrder.assign(input.actor, {
      assigneeId: input.assigneeId,
      priority: input.priority,
      now,
    });

    const updated = await this.workOrders.updateWithHistory({
      id: input.id,
      expectedVersion: input.expectedVersion,
      data: {
        status: workOrder.status,
        priority: workOrder.priority,
        assigneeId: workOrder.assigneeId,
        updatedAt: now,
      },
      historyEntry: result.statusChanged
        ? {
            fromStatus: result.fromStatus,
            toStatus: result.toStatus,
            actorId: input.actor.userId,
            createdAt: now,
          }
        : undefined,
    });

    const eventsToPublish: WorkOrderDomainEvent[] = [
      {
        name: WORK_ORDER_EVENTS.ASSIGNED,
        payload: {
          workOrderId: updated.id,
          number: updated.number,
          assigneeId: input.assigneeId,
          previousAssigneeId: result.previousAssigneeId,
          priority: updated.priority,
          actorId: input.actor.userId,
          occurredAt: now.toISOString(),
        },
      },
    ];

    if (result.statusChanged) {
      eventsToPublish.push({
        name: WORK_ORDER_EVENTS.STATUS_CHANGED,
        payload: {
          workOrderId: updated.id,
          number: updated.number,
          fromStatus: result.fromStatus,
          toStatus: result.toStatus,
          actorId: input.actor.userId,
          assigneeId: input.assigneeId,
          requesterId: workOrder.requesterId,
          occurredAt: now.toISOString(),
        },
      });
    }

    this.events.publishAll(eventsToPublish);

    return updated;
  }
}
