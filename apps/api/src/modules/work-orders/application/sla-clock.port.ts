import type { Priority } from '@maintainly/contracts/enums';
import type { SlaSnapshot } from '../domain/sla-snapshot';

export abstract class SlaClockPort {
  abstract computeInitialSnapshot(
    priority: Priority,
    createdAt: Date,
  ): Promise<SlaSnapshot>;
  abstract onStarted(snapshot: SlaSnapshot, startedAt: Date): Promise<SlaSnapshot>;
  abstract onHeld(snapshot: SlaSnapshot, heldAt: Date): Promise<SlaSnapshot>;
  abstract onResumed(snapshot: SlaSnapshot, resumedAt: Date): Promise<SlaSnapshot>;
  abstract onCompleted(
    snapshot: SlaSnapshot,
    completedAt: Date,
  ): Promise<SlaSnapshot>;
  abstract onRejected(
    snapshot: SlaSnapshot,
    rejectedAt: Date,
  ): Promise<SlaSnapshot>;
}
