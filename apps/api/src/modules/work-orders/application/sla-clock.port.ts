import type { Priority } from '@maintainly/contracts/enums';
import type { SlaSnapshot } from '../domain/sla-snapshot';

export abstract class SlaClockPort {
  abstract computeInitialSnapshot(priority: Priority, createdAt: Date): SlaSnapshot;
  abstract onStarted(snapshot: SlaSnapshot, startedAt: Date): SlaSnapshot;
  abstract onHeld(snapshot: SlaSnapshot, heldAt: Date): SlaSnapshot;
  abstract onResumed(snapshot: SlaSnapshot, resumedAt: Date): SlaSnapshot;
  abstract onCompleted(snapshot: SlaSnapshot, completedAt: Date): SlaSnapshot;
  abstract onRejected(snapshot: SlaSnapshot, rejectedAt: Date): SlaSnapshot;
}
