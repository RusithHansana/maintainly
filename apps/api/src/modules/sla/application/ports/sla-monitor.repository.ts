import type {
  CalendarKind,
  Priority,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';

export type SlaAlertFlag =
  | 'responseAtRiskNotifiedAt'
  | 'responseBreachedNotifiedAt'
  | 'resolutionAtRiskNotifiedAt'
  | 'resolutionBreachedNotifiedAt';

export interface SlaMonitorCandidate {
  id: string;
  number: number;
  priority: Priority;
  status: WorkOrderStatus;
  assigneeId: string | null;
  requesterId: string | null;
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
  responseAtRiskNotifiedAt: Date | null;
  responseBreachedNotifiedAt: Date | null;
  resolutionAtRiskNotifiedAt: Date | null;
  resolutionBreachedNotifiedAt: Date | null;
}

export abstract class SlaMonitorRepository {
  abstract findOpenCandidates(): Promise<SlaMonitorCandidate[]>;
  abstract claimAlertFlag(
    id: string,
    flag: SlaAlertFlag,
    claimedAt: Date,
  ): Promise<boolean>;
}
