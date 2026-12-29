import type {
  WorkOrderAssignedEventPayload,
  WorkOrderCreatedEventPayload,
  WorkOrderStatusChangedEventPayload,
} from '@maintainly/contracts';

export const WORK_ORDER_EVENTS = {
  CREATED: 'work-order.created',
  ASSIGNED: 'work-order.assigned',
  STATUS_CHANGED: 'work-order.status-changed',
} as const;

export type WorkOrderDomainEvent =
  | { name: typeof WORK_ORDER_EVENTS.CREATED; payload: WorkOrderCreatedEventPayload }
  | { name: typeof WORK_ORDER_EVENTS.ASSIGNED; payload: WorkOrderAssignedEventPayload }
  | {
      name: typeof WORK_ORDER_EVENTS.STATUS_CHANGED;
      payload: WorkOrderStatusChangedEventPayload;
    };
