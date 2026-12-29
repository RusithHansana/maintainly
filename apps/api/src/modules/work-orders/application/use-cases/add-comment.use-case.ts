import { Injectable } from '@nestjs/common';
import type { CommentDto } from '@maintainly/contracts';
import { Clock } from '../../../../shared/domain/clock.port';
import {
  WorkOrderNotFoundError,
  WorkOrderValidationError,
} from '../../domain/errors';
import type { WorkOrderActor } from '../../domain/work-order.aggregate';
import { WorkOrderRepository } from '../work-order.repository';

export interface AddCommentInput {
  workOrderId: string;
  actor: WorkOrderActor;
  body: string;
}

@Injectable()
export class AddCommentUseCase {
  constructor(
    private readonly workOrders: WorkOrderRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: AddCommentInput): Promise<CommentDto> {
    const workOrder = await this.workOrders.findById(input.workOrderId);
    if (!workOrder) {
      throw new WorkOrderNotFoundError(input.workOrderId);
    }

    workOrder.assertCanView(input.actor);

    const trimmedBody = input.body.trim();
    if (!trimmedBody) {
      throw new WorkOrderValidationError(
        'Comment cannot be empty.',
        'COMMENT_EMPTY',
      );
    }

    return this.workOrders.addComment({
      workOrderId: input.workOrderId,
      authorId: input.actor.userId,
      body: trimmedBody,
      createdAt: this.clock.now(),
    });
  }
}
