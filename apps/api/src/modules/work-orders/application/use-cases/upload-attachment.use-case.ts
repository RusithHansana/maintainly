import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENTS_PER_WORK_ORDER,
  MAX_ATTACHMENT_BYTES,
  type AttachmentDto,
} from '@maintainly/contracts';
import { Clock } from '../../../../shared/domain/clock.port';
import { FileStorage } from '../../../../shared/domain/file-storage.port';
import {
  AttachmentLimitReachedError,
  WorkOrderNotFoundError,
  WorkOrderValidationError,
} from '../../domain/errors';
import type { WorkOrderActor } from '../../domain/work-order.aggregate';
import { WorkOrderRepository } from '../work-order.repository';

export interface UploadAttachmentFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface UploadAttachmentInput {
  workOrderId: string;
  actor: WorkOrderActor;
  file: UploadAttachmentFile | undefined;
}

const ALLOWED_MIME_SET: ReadonlySet<string> = new Set(
  ALLOWED_ATTACHMENT_MIME_TYPES,
);

function sanitizeFileName(rawName: string): string {
  const baseName = rawName.split(/[/\\]/).pop() ?? 'photo';
  const cleaned = baseName
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^\.+/, '')
    .trim();
  const safe = cleaned || 'photo';
  return safe.slice(0, 120);
}

@Injectable()
export class UploadAttachmentUseCase {
  constructor(
    private readonly workOrders: WorkOrderRepository,
    private readonly fileStorage: FileStorage,
    private readonly clock: Clock,
  ) {}

  async execute(input: UploadAttachmentInput): Promise<AttachmentDto> {
    const workOrder = await this.workOrders.findById(input.workOrderId);
    if (!workOrder) {
      throw new WorkOrderNotFoundError(input.workOrderId);
    }

    workOrder.assertCanView(input.actor);

    const { file } = input;
    if (!file) {
      throw new WorkOrderValidationError(
        'A photo file is required.',
        'ATTACHMENT_REQUIRED',
      );
    }

    if (!ALLOWED_MIME_SET.has(file.mimetype)) {
      throw new WorkOrderValidationError(
        'Only JPEG, PNG, and WebP images are supported.',
        'INVALID_ATTACHMENT_TYPE',
      );
    }

    if (file.size <= 0 || file.buffer.length === 0) {
      throw new WorkOrderValidationError(
        'Photo file cannot be empty.',
        'ATTACHMENT_EMPTY',
      );
    }

    if (file.size > MAX_ATTACHMENT_BYTES || file.buffer.length > MAX_ATTACHMENT_BYTES) {
      throw new WorkOrderValidationError(
        'Photo exceeds the 10 MB size limit.',
        'ATTACHMENT_TOO_LARGE',
      );
    }

    const existingCount = await this.workOrders.countAttachments(input.workOrderId);
    if (existingCount >= MAX_ATTACHMENTS_PER_WORK_ORDER) {
      throw new AttachmentLimitReachedError(MAX_ATTACHMENTS_PER_WORK_ORDER);
    }

    const attachmentId = randomUUID();
    const fileName = sanitizeFileName(file.originalname);
    const storageKey = `work-orders/${input.workOrderId}/${attachmentId}-${fileName}`;

    await this.fileStorage.putObject({
      key: storageKey,
      body: file.buffer,
      contentType: file.mimetype,
    });

    try {
      return await this.workOrders.createAttachment({
        id: attachmentId,
        workOrderId: input.workOrderId,
        uploadedById: input.actor.userId,
        storageKey,
        fileName,
        contentType: file.mimetype,
        sizeBytes: file.size,
        createdAt: this.clock.now(),
      });
    } catch (error) {
      try {
        await this.fileStorage.deleteObject(storageKey);
      } catch {
        // Best-effort rollback: preserve the original database error.
      }
      throw error;
    }
  }
}
