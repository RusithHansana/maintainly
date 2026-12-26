import { Injectable } from '@nestjs/common';
import type { WorkOrderDetailDto } from '@maintainly/contracts';
import { Role } from '@maintainly/contracts/enums';
import {
  WorkOrderForbiddenError,
  WorkOrderNotFoundError,
} from '../../domain/errors';
import {
  isManagerOrAdmin,
  type WorkOrderActor,
} from '../../domain/work-order.aggregate';
import { WorkOrderRepository } from '../work-order.repository';

@Injectable()
export class GetWorkOrderUseCase {
  constructor(private readonly workOrders: WorkOrderRepository) {}

  async execute(actor: WorkOrderActor, id: string): Promise<WorkOrderDetailDto> {
    const detail = await this.workOrders.findDetailById(id);
    if (!detail) {
      throw new WorkOrderNotFoundError(id);
    }

    if (!isManagerOrAdmin(actor.role)) {
      const canView =
        (actor.role === Role.REQUESTER &&
          detail.requester?.id === actor.userId) ||
        (actor.role === Role.TECHNICIAN && detail.assignee?.id === actor.userId);
      if (!canView) {
        throw new WorkOrderForbiddenError();
      }
    }

    return detail;
  }
}
