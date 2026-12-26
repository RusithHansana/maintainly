import type {
  ChecklistItemDto,
  PaginatedWorkOrdersResponseDto,
  WorkOrderDetailDto,
} from '@maintainly/contracts';
import type { Priority, WorkOrderStatus } from '@maintainly/contracts/enums';
import type { WorkOrder } from '../domain/work-order.aggregate';

export interface ListWorkOrdersFilter {
  status?: WorkOrderStatus;
  priority?: Priority;
  assigneeId?: string;
  requesterId?: string;
  locationId?: string;
  assetId?: string;
  search?: string;
  page: number;
  pageSize: number;
}

export interface StatusHistoryWriteEntry {
  fromStatus: WorkOrderStatus | null;
  toStatus: WorkOrderStatus;
  actorId: string;
  reason?: string | null;
  createdAt: Date;
}

export interface UpdateWorkOrderWithHistoryInput {
  id: string;
  expectedVersion: number;
  data: {
    status: WorkOrderStatus;
    priority: Priority;
    assigneeId: string | null;
    holdReason?: string | null;
    completionNotes?: string | null;
    respondedAt?: Date | null;
    resolvedAt?: Date | null;
    holdStartedAt?: Date | null;
    pausedWorkingMinutes?: number;
    resolutionDueAt?: Date;
    updatedAt: Date;
  };
  historyEntry?: StatusHistoryWriteEntry;
}

export interface UpdateChecklistItemInput {
  workOrderId: string;
  itemId: string;
  done: boolean;
  doneAt: Date | null;
  doneById: string | null;
}

export abstract class WorkOrderRepository {
  abstract findById(id: string): Promise<WorkOrder | null>;
  abstract findDetailById(id: string): Promise<WorkOrderDetailDto | null>;
  abstract list(filter: ListWorkOrdersFilter): Promise<PaginatedWorkOrdersResponseDto>;
  abstract createWithHistory(
    workOrder: WorkOrder,
    historyEntry: StatusHistoryWriteEntry,
  ): Promise<WorkOrderDetailDto>;
  abstract updateWithHistory(
    input: UpdateWorkOrderWithHistoryInput,
  ): Promise<WorkOrderDetailDto>;
  abstract updateChecklistItem(
    input: UpdateChecklistItemInput,
  ): Promise<ChecklistItemDto>;
}
