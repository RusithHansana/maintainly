import {
  AssetStatus,
  Priority,
  Role,
  WorkOrderSource,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';
import {
  AssetRetiredError,
  InvalidWorkOrderTransitionError,
  WorkOrderForbiddenError,
  WorkOrderValidationError,
} from './errors';
import type { SlaSnapshot } from './sla-snapshot';

export interface WorkOrderActor {
  userId: string;
  role: Role;
}

export interface WorkOrderProps {
  id: string;
  number: number;
  title: string;
  description: string;
  source: WorkOrderSource;
  priority: Priority;
  status: WorkOrderStatus;
  categoryId: string | null;
  locationId: string;
  assetId: string | null;
  requesterId: string | null;
  assigneeId: string | null;
  holdReason: string | null;
  completionNotes: string | null;
  sla: SlaSnapshot;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface AssignResult {
  previousAssigneeId: string | null;
  fromStatus: WorkOrderStatus;
  toStatus: WorkOrderStatus;
  statusChanged: boolean;
}

export interface CancelResult {
  fromStatus: WorkOrderStatus;
  toStatus: WorkOrderStatus;
  reason: string;
}

const TERMINAL_STATUSES: ReadonlySet<WorkOrderStatus> = new Set([
  WorkOrderStatus.VERIFIED,
  WorkOrderStatus.CANCELLED,
]);

const REASSIGNABLE_STATUSES: ReadonlySet<WorkOrderStatus> = new Set([
  WorkOrderStatus.ASSIGNED,
  WorkOrderStatus.IN_PROGRESS,
  WorkOrderStatus.ON_HOLD,
]);

export function isTerminalStatus(status: WorkOrderStatus): boolean {
  return TERMINAL_STATUSES.has(status);
}

export function isManagerOrAdmin(role: Role): boolean {
  return role === Role.MANAGER || role === Role.ADMIN;
}

export function assertCanCreateWorkOrder(actor: WorkOrderActor): void {
  if (actor.role === Role.TECHNICIAN) {
    throw new WorkOrderForbiddenError(
      'Technicians cannot create new work order requests.',
    );
  }
}

export function assertAssetAssignable(status: AssetStatus): void {
  if (status === AssetStatus.RETIRED) {
    throw new AssetRetiredError();
  }
}

export function assertCanAssignWorkOrder(actor: WorkOrderActor): void {
  if (!isManagerOrAdmin(actor.role)) {
    throw new WorkOrderForbiddenError(
      'Only managers and administrators can triage or assign work orders.',
    );
  }
}

export class WorkOrder {
  readonly id: string;
  readonly number: number;
  private _title: string;
  private _description: string;
  readonly source: WorkOrderSource;
  private _priority: Priority;
  private _status: WorkOrderStatus;
  readonly categoryId: string | null;
  readonly locationId: string;
  readonly assetId: string | null;
  readonly requesterId: string | null;
  private _assigneeId: string | null;
  private _holdReason: string | null;
  private _completionNotes: string | null;
  private _sla: SlaSnapshot;
  private _version: number;
  readonly createdAt: Date;
  private _updatedAt: Date;

  constructor(props: WorkOrderProps) {
    this.id = props.id;
    this.number = props.number;
    this._title = props.title;
    this._description = props.description;
    this.source = props.source;
    this._priority = props.priority;
    this._status = props.status;
    this.categoryId = props.categoryId;
    this.locationId = props.locationId;
    this.assetId = props.assetId;
    this.requesterId = props.requesterId;
    this._assigneeId = props.assigneeId;
    this._holdReason = props.holdReason;
    this._completionNotes = props.completionNotes;
    this._sla = { ...props.sla };
    this._version = props.version;
    this.createdAt = props.createdAt;
    this._updatedAt = props.updatedAt;
  }

  static createRequest(params: {
    id: string;
    actor: WorkOrderActor;
    title: string;
    description: string;
    locationId: string;
    assetId: string | null;
    categoryId: string | null;
    priority?: Priority;
    sla: SlaSnapshot;
    now: Date;
  }): WorkOrder {
    assertCanCreateWorkOrder(params.actor);

    const title = params.title.trim();
    const description = params.description.trim();
    if (!title) {
      throw new WorkOrderValidationError('Title is required.');
    }
    if (!description) {
      throw new WorkOrderValidationError('Description is required.');
    }

    return new WorkOrder({
      id: params.id,
      number: 0,
      title,
      description,
      source: WorkOrderSource.REQUEST,
      priority: params.priority ?? Priority.MEDIUM,
      status: WorkOrderStatus.NEW,
      categoryId: params.categoryId,
      locationId: params.locationId,
      assetId: params.assetId,
      requesterId: params.actor.userId,
      assigneeId: null,
      holdReason: null,
      completionNotes: null,
      sla: params.sla,
      version: 0,
      createdAt: params.now,
      updatedAt: params.now,
    });
  }

  get title(): string {
    return this._title;
  }

  get description(): string {
    return this._description;
  }

  get priority(): Priority {
    return this._priority;
  }

  get status(): WorkOrderStatus {
    return this._status;
  }

  get assigneeId(): string | null {
    return this._assigneeId;
  }

  get holdReason(): string | null {
    return this._holdReason;
  }

  get completionNotes(): string | null {
    return this._completionNotes;
  }

  get sla(): SlaSnapshot {
    return { ...this._sla };
  }

  get version(): number {
    return this._version;
  }

  get updatedAt(): Date {
    return this._updatedAt;
  }

  isTerminal(): boolean {
    return isTerminalStatus(this._status);
  }

  assertCanView(actor: WorkOrderActor): void {
    if (isManagerOrAdmin(actor.role)) {
      return;
    }
    if (actor.role === Role.REQUESTER && this.requesterId === actor.userId) {
      return;
    }
    if (actor.role === Role.TECHNICIAN && this._assigneeId === actor.userId) {
      return;
    }
    throw new WorkOrderForbiddenError();
  }

  assign(
    actor: WorkOrderActor,
    params: { assigneeId: string; priority: Priority; now: Date },
  ): AssignResult {
    assertCanAssignWorkOrder(actor);

    if (this.isTerminal()) {
      throw new InvalidWorkOrderTransitionError(
        `Cannot assign a work order in ${this._status} status.`,
      );
    }

    const fromStatus = this._status;
    const previousAssigneeId = this._assigneeId;

    if (fromStatus === WorkOrderStatus.NEW) {
      this._status = WorkOrderStatus.ASSIGNED;
      this._assigneeId = params.assigneeId;
      this._priority = params.priority;
      this._updatedAt = params.now;
      this._version += 1;
      return {
        previousAssigneeId,
        fromStatus,
        toStatus: WorkOrderStatus.ASSIGNED,
        statusChanged: true,
      };
    }

    if (REASSIGNABLE_STATUSES.has(fromStatus)) {
      this._assigneeId = params.assigneeId;
      this._priority = params.priority;
      this._updatedAt = params.now;
      this._version += 1;
      return {
        previousAssigneeId,
        fromStatus,
        toStatus: fromStatus,
        statusChanged: false,
      };
    }

    throw new InvalidWorkOrderTransitionError(
      `Cannot assign a work order in ${fromStatus} status.`,
    );
  }

  cancel(
    actor: WorkOrderActor,
    params: { reason: string; now: Date },
  ): CancelResult {
    if (this.isTerminal()) {
      throw new InvalidWorkOrderTransitionError(
        `Work order is already ${this._status.toLowerCase()}.`,
      );
    }

    if (!isManagerOrAdmin(actor.role)) {
      const isOwnNewRequest =
        actor.role === Role.REQUESTER &&
        this.requesterId === actor.userId &&
        this._status === WorkOrderStatus.NEW;
      if (!isOwnNewRequest) {
        throw new WorkOrderForbiddenError(
          'You are not allowed to cancel this work order.',
        );
      }
    }

    const trimmedReason = params.reason.trim();
    if (!trimmedReason) {
      throw new WorkOrderValidationError(
        'Cancellation reason is required.',
        'REASON_REQUIRED',
      );
    }

    const fromStatus = this._status;
    this._status = WorkOrderStatus.CANCELLED;
    this._updatedAt = params.now;
    this._version += 1;

    return {
      fromStatus,
      toStatus: WorkOrderStatus.CANCELLED,
      reason: trimmedReason,
    };
  }
}
