import type {
  SlaAtRiskEventPayload,
  SlaBreachedEventPayload,
} from '@maintainly/contracts';

export abstract class SlaEventPublisherPort {
  abstract publishAtRisk(payload: SlaAtRiskEventPayload): void;
  abstract publishBreached(payload: SlaBreachedEventPayload): void;
}
