import { Injectable } from '@nestjs/common';
import { FileStorage } from '../../../../shared/domain/file-storage.port';
import {
  AttachmentNotFoundError,
  WorkOrderNotFoundError,
} from '../../domain/errors';
import type { WorkOrderActor } from '../../domain/work-order.aggregate';
import { WorkOrderRepository } from '../work-order.repository';

export interface DeleteAttachmentInput {
  workOrderId: string;
  attachmentId: string;
  actor: WorkOrderActor;
}

@Injectable()
export class DeleteAttachmentUseCase {
  constructor(
    private readonly workOrders: WorkOrderRepository,
    private readonly fileStorage: FileStorage,
  ) {}

  async execute(input: DeleteAttachmentInput): Promise<void> {
    const workOrder = await this.workOrders.findById(input.workOrderId);
    if (!workOrder) {
      throw new WorkOrderNotFoundError(input.workOrderId);
    }

    workOrder.assertCanView(input.actor);

    const record = await this.workOrders.findAttachmentById(
      input.workOrderId,
      input.attachmentId,
    );
    if (!record) {
      throw new AttachmentNotFoundError(input.attachmentId);
    }

    workOrder.assertCanDeleteAttachment(input.actor, record.uploadedById);

    await this.workOrders.deleteAttachment(input.workOrderId, input.attachmentId);

    try {
      await this.fileStorage.deleteObject(record.storageKey);
    } catch {
      // Best-effort object cleanup after the DB row is removed.
    }
  }
}
