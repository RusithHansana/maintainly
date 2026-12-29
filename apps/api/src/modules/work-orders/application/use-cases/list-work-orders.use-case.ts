import { Injectable } from '@nestjs/common';
import type {
  ListWorkOrdersQuery,
  PaginatedWorkOrdersResponseDto,
} from '@maintainly/contracts';
import { Role } from '@maintainly/contracts/enums';
import type { WorkOrderActor } from '../../domain/work-order.aggregate';
import {
  WorkOrderRepository,
  type ListWorkOrdersFilter,
} from '../work-order.repository';

@Injectable()
export class ListWorkOrdersUseCase {
  constructor(private readonly workOrders: WorkOrderRepository) {}

  execute(
    actor: WorkOrderActor,
    query: ListWorkOrdersQuery,
  ): Promise<PaginatedWorkOrdersResponseDto> {
    const filter: ListWorkOrdersFilter = {
      status: query.status,
      priority: query.priority,
      assigneeId: query.assigneeId,
      requesterId: query.requesterId,
      locationId: query.locationId,
      assetId: query.assetId,
      search: query.search,
      page: query.page,
      pageSize: query.pageSize,
    };

    if (actor.role === Role.REQUESTER) {
      filter.requesterId = actor.userId;
    } else if (actor.role === Role.TECHNICIAN) {
      filter.assigneeId = actor.userId;
    }

    return this.workOrders.list(filter);
  }
}
