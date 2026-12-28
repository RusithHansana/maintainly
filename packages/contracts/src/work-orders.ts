import { z } from 'zod';
import { assetStatusSchema } from './assets';
import {
  CalendarKind,
  Priority,
  WorkOrderSource,
  WorkOrderStatus,
} from './enums';
import { slaStatusSchema } from './sla';

export const prioritySchema = z.enum(Priority);
export const workOrderStatusSchema = z.enum(WorkOrderStatus);
export const workOrderSourceSchema = z.enum(WorkOrderSource);
export const calendarKindSchema = z.enum(CalendarKind);

export function formatWorkOrderNumber(number: number): string {
  return `WO-${String(number).padStart(4, '0')}`;
}

export const createWorkOrderRequestSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().trim().min(1, 'Description is required').max(4000),
  locationId: z.uuid('Select a location'),
  assetId: z.uuid().nullable().optional(),
  categoryId: z.uuid().nullable().optional(),
  priority: prioritySchema.optional(),
});
export type CreateWorkOrderRequest = z.infer<typeof createWorkOrderRequestSchema>;

export const listWorkOrdersQuerySchema = z.object({
  status: workOrderStatusSchema.optional(),
  priority: prioritySchema.optional(),
  assigneeId: z.uuid().optional(),
  requesterId: z.uuid().optional(),
  locationId: z.uuid().optional(),
  assetId: z.uuid().optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListWorkOrdersQuery = z.infer<typeof listWorkOrdersQuerySchema>;

export const assignWorkOrderRequestSchema = z.object({
  priority: prioritySchema,
  assigneeId: z.uuid('Select an active technician'),
  expectedVersion: z.number().int().min(0),
});
export type AssignWorkOrderRequest = z.infer<typeof assignWorkOrderRequestSchema>;

export const cancelWorkOrderRequestSchema = z.object({
  reason: z.string().trim().min(1, 'Cancellation reason is required.').max(1000),
  expectedVersion: z.number().int().min(0),
});
export type CancelWorkOrderRequest = z.infer<typeof cancelWorkOrderRequestSchema>;

export const startWorkOrderRequestSchema = z.object({
  expectedVersion: z.number().int().min(0),
});
export type StartWorkOrderRequest = z.infer<typeof startWorkOrderRequestSchema>;

export const holdWorkOrderRequestSchema = z.object({
  reason: z.string().trim().min(1, 'Hold reason is required.').max(1000),
  expectedVersion: z.number().int().min(0),
});
export type HoldWorkOrderRequest = z.infer<typeof holdWorkOrderRequestSchema>;

export const resumeWorkOrderRequestSchema = z.object({
  expectedVersion: z.number().int().min(0),
});
export type ResumeWorkOrderRequest = z.infer<typeof resumeWorkOrderRequestSchema>;

export const completeWorkOrderRequestSchema = z.object({
  completionNotes: z.string().trim().max(4000).optional(),
  expectedVersion: z.number().int().min(0),
});
export type CompleteWorkOrderRequest = z.infer<
  typeof completeWorkOrderRequestSchema
>;

export const verifyWorkOrderRequestSchema = z.object({
  expectedVersion: z.number().int().min(0),
});
export type VerifyWorkOrderRequest = z.infer<typeof verifyWorkOrderRequestSchema>;

export const rejectWorkOrderRequestSchema = z.object({
  reason: z.string().trim().min(1, 'Rejection reason is required.').max(1000),
  expectedVersion: z.number().int().min(0),
});
export type RejectWorkOrderRequest = z.infer<typeof rejectWorkOrderRequestSchema>;

export const checklistItemSchema = z.object({
  id: z.uuid(),
  position: z.number().int(),
  label: z.string(),
  required: z.boolean(),
  done: z.boolean(),
  doneAt: z.string().nullable(),
  doneById: z.uuid().nullable(),
});
export type ChecklistItemDto = z.infer<typeof checklistItemSchema>;

export const toggleChecklistItemRequestSchema = z.object({
  done: z.boolean(),
});
export type ToggleChecklistItemRequest = z.infer<
  typeof toggleChecklistItemRequestSchema
>;

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export type AllowedAttachmentMimeType =
  (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number];
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_WORK_ORDER = 10;

export const workOrderActorRefSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
});
export type WorkOrderActorRef = z.infer<typeof workOrderActorRefSchema>;

export const commentSchema = z.object({
  id: z.uuid(),
  workOrderId: z.uuid(),
  author: workOrderActorRefSchema,
  body: z.string(),
  createdAt: z.string(),
});
export type CommentDto = z.infer<typeof commentSchema>;

export const createCommentRequestSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty.').max(2000),
});
export type CreateCommentRequest = z.infer<typeof createCommentRequestSchema>;

export const attachmentSchema = z.object({
  id: z.uuid(),
  workOrderId: z.uuid(),
  fileName: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int(),
  uploadedBy: workOrderActorRefSchema,
  downloadUrl: z.string(),
  createdAt: z.string(),
});
export type AttachmentDto = z.infer<typeof attachmentSchema>;

export const workOrderLocationRefSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  code: z.string().nullable(),
  breadcrumb: z.string(),
});
export type WorkOrderLocationRef = z.infer<typeof workOrderLocationRefSchema>;

export const workOrderAssetRefSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  serialNumber: z.string().nullable(),
  status: assetStatusSchema,
});
export type WorkOrderAssetRef = z.infer<typeof workOrderAssetRefSchema>;

export const workOrderCategoryRefSchema = z.object({
  id: z.uuid(),
  name: z.string(),
});
export type WorkOrderCategoryRef = z.infer<typeof workOrderCategoryRefSchema>;

export const slaSnapshotDtoSchema = z.object({
  slaCalendar: calendarKindSchema,
  responseTargetMinutes: z.number().int(),
  resolutionTargetMinutes: z.number().int(),
  atRiskThresholdPercent: z.number().int(),
  responseDueAt: z.string(),
  resolutionDueAt: z.string(),
  respondedAt: z.string().nullable(),
  resolvedAt: z.string().nullable(),
  holdStartedAt: z.string().nullable(),
  pausedWorkingMinutes: z.number().int(),
  status: slaStatusSchema.optional(),
  responseStatus: slaStatusSchema.optional(),
  remainingWorkingMinutes: z.number().int().optional(),
  responseAtRiskAt: z.string().optional(),
  resolutionAtRiskAt: z.string().optional(),
  responseAtRiskNotifiedAt: z.string().nullable().optional(),
  responseBreachedNotifiedAt: z.string().nullable().optional(),
  resolutionAtRiskNotifiedAt: z.string().nullable().optional(),
  resolutionBreachedNotifiedAt: z.string().nullable().optional(),
});
export type SlaSnapshotDto = z.infer<typeof slaSnapshotDtoSchema>;

export const workOrderStatusHistoryEntrySchema = z.object({
  id: z.uuid(),
  fromStatus: workOrderStatusSchema.nullable(),
  toStatus: workOrderStatusSchema,
  actorId: z.uuid().nullable(),
  actorName: z.string(),
  reason: z.string().nullable(),
  createdAt: z.string(),
});
export type WorkOrderStatusHistoryEntryDto = z.infer<
  typeof workOrderStatusHistoryEntrySchema
>;

export const workOrderSummarySchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  formattedNumber: z.string(),
  title: z.string(),
  source: workOrderSourceSchema,
  priority: prioritySchema,
  status: workOrderStatusSchema,
  version: z.number().int(),
  location: workOrderLocationRefSchema,
  asset: workOrderAssetRefSchema.nullable(),
  category: workOrderCategoryRefSchema.nullable(),
  requester: workOrderActorRefSchema.nullable(),
  assignee: workOrderActorRefSchema.nullable(),
  sla: slaSnapshotDtoSchema,
  scheduleId: z.uuid().nullable().optional(),
  scheduledFor: z.string().nullable().optional(),
  checklistRequiredDone: z.number().int().min(0).optional(),
  checklistRequiredTotal: z.number().int().min(0).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type WorkOrderSummaryDto = z.infer<typeof workOrderSummarySchema>;

export const workOrderDetailSchema = workOrderSummarySchema.extend({
  description: z.string(),
  holdReason: z.string().nullable(),
  completionNotes: z.string().nullable(),
  scheduleTitle: z.string().nullable().optional(),
  checklist: z.array(checklistItemSchema),
  history: z.array(workOrderStatusHistoryEntrySchema),
  comments: z.array(commentSchema),
  attachments: z.array(attachmentSchema),
});
export type WorkOrderDetailDto = z.infer<typeof workOrderDetailSchema>;

export const paginatedWorkOrdersResponseSchema = z.object({
  items: z.array(workOrderSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type PaginatedWorkOrdersResponseDto = z.infer<
  typeof paginatedWorkOrdersResponseSchema
>;

export const assignableTechnicianSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
});
export type AssignableTechnicianDto = z.infer<typeof assignableTechnicianSchema>;

export const workOrderCreatedEventSchema = z.object({
  workOrderId: z.uuid(),
  number: z.number().int(),
  priority: prioritySchema,
  status: workOrderStatusSchema,
  actorId: z.uuid().nullable(),
  occurredAt: z.string(),
});
export type WorkOrderCreatedEventPayload = z.infer<
  typeof workOrderCreatedEventSchema
>;

export const workOrderAssignedEventSchema = z.object({
  workOrderId: z.uuid(),
  number: z.number().int(),
  assigneeId: z.uuid(),
  previousAssigneeId: z.uuid().nullable(),
  priority: prioritySchema,
  actorId: z.uuid(),
  occurredAt: z.string(),
});
export type WorkOrderAssignedEventPayload = z.infer<
  typeof workOrderAssignedEventSchema
>;

export const workOrderStatusChangedEventSchema = z.object({
  workOrderId: z.uuid(),
  number: z.number().int(),
  fromStatus: workOrderStatusSchema.nullable(),
  toStatus: workOrderStatusSchema,
  actorId: z.uuid(),
  reason: z.string().optional(),
  assigneeId: z.uuid().nullable().optional(),
  requesterId: z.uuid().nullable().optional(),
  occurredAt: z.string(),
});
export type WorkOrderStatusChangedEventPayload = z.infer<
  typeof workOrderStatusChangedEventSchema
>;
