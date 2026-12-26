import { Injectable } from '@nestjs/common';
import { CalendarKind, Priority } from '@maintainly/contracts/enums';
import { SlaClockPort } from '../application/sla-clock.port';
import type { SlaSnapshot } from '../domain/sla-snapshot';

const FALLBACK_TARGETS_MINUTES: Record<
  Priority,
  { responseMinutes: number; resolutionMinutes: number }
> = {
  [Priority.CRITICAL]: { responseMinutes: 60, resolutionMinutes: 240 },
  [Priority.HIGH]: { responseMinutes: 240, resolutionMinutes: 1440 },
  [Priority.MEDIUM]: { responseMinutes: 480, resolutionMinutes: 2880 },
  [Priority.LOW]: { responseMinutes: 1440, resolutionMinutes: 7200 },
};

const MS_PER_MINUTE = 60_000;

@Injectable()
export class FallbackSlaClockAdapter extends SlaClockPort {
  computeInitialSnapshot(priority: Priority, createdAt: Date): SlaSnapshot {
    const target = FALLBACK_TARGETS_MINUTES[priority];
    return {
      slaCalendar: CalendarKind.ALWAYS_ON,
      responseTargetMinutes: target.responseMinutes,
      resolutionTargetMinutes: target.resolutionMinutes,
      atRiskThresholdPercent: 80,
      responseDueAt: new Date(
        createdAt.getTime() + target.responseMinutes * MS_PER_MINUTE,
      ),
      resolutionDueAt: new Date(
        createdAt.getTime() + target.resolutionMinutes * MS_PER_MINUTE,
      ),
      respondedAt: null,
      resolvedAt: null,
      holdStartedAt: null,
      pausedWorkingMinutes: 0,
    };
  }

  onStarted(snapshot: SlaSnapshot, startedAt: Date): SlaSnapshot {
    return {
      ...snapshot,
      respondedAt: snapshot.respondedAt ?? startedAt,
    };
  }

  onHeld(snapshot: SlaSnapshot, heldAt: Date): SlaSnapshot {
    return {
      ...snapshot,
      holdStartedAt: heldAt,
    };
  }

  onResumed(snapshot: SlaSnapshot, resumedAt: Date): SlaSnapshot {
    if (!snapshot.holdStartedAt) {
      return { ...snapshot };
    }
    const pausedMs = Math.max(0, resumedAt.getTime() - snapshot.holdStartedAt.getTime());
    const pausedMinutes = Math.round(pausedMs / MS_PER_MINUTE);
    return {
      ...snapshot,
      holdStartedAt: null,
      pausedWorkingMinutes: snapshot.pausedWorkingMinutes + pausedMinutes,
      resolutionDueAt: new Date(snapshot.resolutionDueAt.getTime() + pausedMs),
    };
  }

  onCompleted(snapshot: SlaSnapshot, completedAt: Date): SlaSnapshot {
    return {
      ...snapshot,
      resolvedAt: completedAt,
    };
  }

  onRejected(snapshot: SlaSnapshot, _rejectedAt: Date): SlaSnapshot {
    return {
      ...snapshot,
      resolvedAt: null,
    };
  }
}
