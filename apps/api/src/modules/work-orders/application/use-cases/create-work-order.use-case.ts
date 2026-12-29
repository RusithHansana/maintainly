import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { WorkOrderDetailDto } from '@maintainly/contracts';
import { Priority, WorkOrderStatus } from '@maintainly/contracts/enums';
import { Clock } from '../../../../shared/domain/clock.port';
import { NotFoundError } from '../../../../shared/domain/errors';
import { AssetRepository } from '../../../assets/application/ports/asset.repository';
import { CategoryRepository } from '../../../assets/application/ports/category.repository';
import { LocationRepository } from '../../../locations/application/ports/location.repository';
import {
  WorkOrder,
  assertAssetAssignable,
  assertCanCreateWorkOrder,
  type WorkOrderActor,
} from '../../domain/work-order.aggregate';
import { WORK_ORDER_EVENTS } from '../domain-events';
import { SlaClockPort } from '../sla-clock.port';
import { WorkOrderEventPublisher } from '../work-order-event-publisher.port';
import { WorkOrderRepository } from '../work-order.repository';

export interface CreateWorkOrderInput {
  actor: WorkOrderActor;
  title: string;
  description: string;
  locationId: string;
  assetId?: string | null;
  categoryId?: string | null;
  priority?: Priority;
}

@Injectable()
export class CreateWorkOrderUseCase {
  constructor(
    private readonly workOrders: WorkOrderRepository,
    private readonly locations: LocationRepository,
    private readonly assets: AssetRepository,
    private readonly categories: CategoryRepository,
    private readonly slaClock: SlaClockPort,
    private readonly events: WorkOrderEventPublisher,
    private readonly clock: Clock,
  ) {}

  async execute(input: CreateWorkOrderInput): Promise<WorkOrderDetailDto> {
    assertCanCreateWorkOrder(input.actor);

    const location = await this.locations.findById(input.locationId);
    if (!location) {
      throw new NotFoundError(
        `Location ${input.locationId} not found.`,
        'LOCATION_NOT_FOUND',
      );
    }

    const assetId = input.assetId ?? null;
    if (assetId !== null) {
      const asset = await this.assets.findById(assetId);
      if (!asset) {
        throw new NotFoundError(`Asset ${assetId} not found.`, 'ASSET_NOT_FOUND');
      }
      assertAssetAssignable(asset.status);
    }

    const categoryId = input.categoryId ?? null;
    if (categoryId !== null) {
      const category = await this.categories.findById(categoryId);
      if (!category) {
        throw new NotFoundError(
          `Category ${categoryId} not found.`,
          'CATEGORY_NOT_FOUND',
        );
      }
    }

    const now = this.clock.now();
    const priority = input.priority ?? Priority.MEDIUM;
    const sla = await this.slaClock.computeInitialSnapshot(priority, now);

    const workOrder = WorkOrder.createRequest({
      id: randomUUID(),
      actor: input.actor,
      title: input.title,
      description: input.description,
      locationId: input.locationId,
      assetId,
      categoryId,
      priority,
      sla,
      now,
    });

    const created = await this.workOrders.createWithHistory(workOrder, {
      fromStatus: null,
      toStatus: WorkOrderStatus.NEW,
      actorId: input.actor.userId,
      createdAt: now,
    });

    this.events.publish({
      name: WORK_ORDER_EVENTS.CREATED,
      payload: {
        workOrderId: created.id,
        number: created.number,
        priority: created.priority,
        status: created.status,
        actorId: input.actor.userId,
        occurredAt: now.toISOString(),
      },
    });

    return created;
  }
}
