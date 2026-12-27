import type { CalendarKind, Priority } from '@maintainly/contracts/enums';

export interface SlaPolicyRecord {
  priority: Priority;
  responseMinutes: number;
  resolutionMinutes: number;
  calendar: CalendarKind;
  atRiskThresholdPercent: number;
}

export interface BusinessCalendarRecord {
  id: number;
  workingDays: number[];
  startMinute: number;
  endMinute: number;
  timeZone: string;
  updatedAt: Date;
}

export abstract class SlaConfigRepository {
  abstract findPolicyByPriority(priority: Priority): Promise<SlaPolicyRecord | null>;
  abstract findCalendar(): Promise<BusinessCalendarRecord | null>;
}
