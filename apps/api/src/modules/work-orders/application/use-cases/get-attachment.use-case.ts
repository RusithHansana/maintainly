import { Injectable } from '@nestjs/common';
import { FileStorage } from '../../../../shared/domain/file-storage.port';
import {
  AttachmentNotFoundError,
  WorkOrderNotFoundError,
} from '../../domain/errors';
import type { WorkOrderActor } from '../../domain/work-order.aggregate';
import { WorkOrderRepository } from '../work-order.repository';

export interface GetAttachmentInput {
  workOrderId: string;
  attachmentId: string;
  actor: WorkOrderActor;
}

export interface GetAttachmentResult {
  body: Buffer;
  contentType: string;
  fileName: string;
}

@Injectable()
export class GetAttachmentUseCase {
  constructor(
    private readonly workOrders: WorkOrderRepository,
    private readonly fileStorage: FileStorage,
  ) {}

  async execute(input: GetAttachmentInput): Promise<GetAttachmentResult> {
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

    const stored = await this.fileStorage.getObject(record.storageKey);
    return {
      body: stored.body,
      contentType: record.contentType,
      fileName: record.fileName,
    };
  }
}
