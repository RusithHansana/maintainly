import type { CalendarKind } from '@maintainly/contracts/enums';

export interface SlaSnapshot {
  slaCalendar: CalendarKind;
  responseTargetMinutes: number;
  resolutionTargetMinutes: number;
  atRiskThresholdPercent: number;
  responseDueAt: Date;
  resolutionDueAt: Date;
  respondedAt: Date | null;
  resolvedAt: Date | null;
  holdStartedAt: Date | null;
  pausedWorkingMinutes: number;
}
