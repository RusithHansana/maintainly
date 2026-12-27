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

export interface UpsertBusinessCalendarInput {
  workingDays: number[];
  startMinute: number;
  endMinute: number;
  timeZone: string;
}

export abstract class SlaConfigRepository {
  abstract findPolicyByPriority(priority: Priority): Promise<SlaPolicyRecord | null>;
  abstract findAllPolicies(): Promise<SlaPolicyRecord[]>;
  abstract upsertPolicy(data: SlaPolicyRecord): Promise<SlaPolicyRecord>;
  abstract findCalendar(): Promise<BusinessCalendarRecord | null>;
  abstract upsertCalendar(data: UpsertBusinessCalendarInput): Promise<BusinessCalendarRecord>;
}
