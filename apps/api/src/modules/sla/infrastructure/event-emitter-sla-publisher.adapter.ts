import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type {
  SlaAtRiskEventPayload,
  SlaBreachedEventPayload,
} from '@maintainly/contracts';
import { SlaEventPublisherPort } from '../application/ports/sla-event-publisher.port';

@Injectable()
export class EventEmitterSlaPublisherAdapter extends SlaEventPublisherPort {
  constructor(private readonly eventEmitter: EventEmitter2) {
    super();
  }

  publishAtRisk(payload: SlaAtRiskEventPayload): void {
    this.eventEmitter.emit('sla.at-risk', payload);
  }

  publishBreached(payload: SlaBreachedEventPayload): void {
    this.eventEmitter.emit('sla.breached', payload);
  }
}
