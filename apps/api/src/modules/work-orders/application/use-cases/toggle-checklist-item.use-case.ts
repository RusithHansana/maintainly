import { Injectable } from '@nestjs/common';
import type { ChecklistItemDto } from '@maintainly/contracts';
import { Clock } from '../../../../shared/domain/clock.port';
import { WorkOrderNotFoundError } from '../../domain/errors';
import type { WorkOrderActor } from '../../domain/work-order.aggregate';
import { WorkOrderRepository } from '../work-order.repository';

export interface ToggleChecklistItemInput {
  workOrderId: string;
  itemId: string;
  actor: WorkOrderActor;
  done: boolean;
}

@Injectable()
export class ToggleChecklistItemUseCase {
  constructor(
    private readonly workOrders: WorkOrderRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: ToggleChecklistItemInput): Promise<ChecklistItemDto> {
    const workOrder = await this.workOrders.findById(input.workOrderId);
    if (!workOrder) {
      throw new WorkOrderNotFoundError(input.workOrderId);
    }

    workOrder.assertCanToggleChecklistItem(input.actor);

    const now = this.clock.now();
    return this.workOrders.updateChecklistItem({
      workOrderId: input.workOrderId,
      itemId: input.itemId,
      done: input.done,
      doneAt: input.done ? now : null,
      doneById: input.done ? input.actor.userId : null,
    });
  }
}
