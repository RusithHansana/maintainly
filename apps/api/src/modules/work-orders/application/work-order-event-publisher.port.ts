import type { WorkOrderDomainEvent } from './domain-events';

export abstract class WorkOrderEventPublisher {
  abstract publish(event: WorkOrderDomainEvent): void;
  abstract publishAll(events: readonly WorkOrderDomainEvent[]): void;
}
