import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { WorkOrderDomainEvent } from '../application/domain-events';
import { WorkOrderEventPublisher } from '../application/work-order-event-publisher.port';

@Injectable()
export class EventEmitterWorkOrderPublisher extends WorkOrderEventPublisher {
  constructor(private readonly eventEmitter: EventEmitter2) {
    super();
  }

  publish(event: WorkOrderDomainEvent): void {
    this.eventEmitter.emit(event.name, event.payload);
  }

  publishAll(events: readonly WorkOrderDomainEvent[]): void {
    for (const event of events) {
      this.publish(event);
    }
  }
}
