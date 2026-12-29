import { DateTime, IANAZone } from 'luxon';
import {
  CalendarKind,
  SlaStatus,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_DAY = 1440;

export interface BusinessCalendarConfig {
  workingDays: readonly number[];
  startMinute: number;
  endMinute: number;
  timeZone: string;
}

export interface SlaEvaluationSnapshot {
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

export interface SlaEvaluation {
  status: SlaStatus;
  responseStatus: SlaStatus;
  remainingWorkingMinutes: number;
  responseAtRiskAt: Date;
  resolutionAtRiskAt: Date;
}

export class BusinessCalendar {
  private readonly workingDaySet: ReadonlySet<number>;

  constructor(
    private readonly config: BusinessCalendarConfig,
    private readonly kind: CalendarKind = CalendarKind.BUSINESS_HOURS,
  ) {
    if (this.kind === CalendarKind.BUSINESS_HOURS) {
      if (!IANAZone.isValidZone(config.timeZone)) {
        throw new Error(`Invalid IANA time zone: ${config.timeZone}`);
      }
      if (
        config.workingDays.length === 0 ||
        !config.workingDays.every(
          (day) => Number.isInteger(day) && day >= 1 && day <= 7,
        )
      ) {
        throw new Error('Working days must be integers between 1 and 7.');
      }
      if (
        !Number.isInteger(config.startMinute) ||
        !Number.isInteger(config.endMinute) ||
        config.startMinute < 0 ||
        config.endMinute > MINUTES_PER_DAY ||
        config.endMinute <= config.startMinute
      ) {
        throw new Error('Invalid business calendar working hours window.');
      }
    }
    this.workingDaySet = new Set(config.workingDays);
  }

  addWorkingMinutes(start: Date, minutes: number): Date {
    if (minutes <= 0) {
      return new Date(start.getTime());
    }
    if (this.kind === CalendarKind.ALWAYS_ON) {
      return new Date(start.getTime() + minutes * MS_PER_MINUTE);
    }

    let remainingMs = minutes * MS_PER_MINUTE;
    let cursorMs = start.getTime();
    let day = DateTime.fromJSDate(start, { zone: this.config.timeZone }).startOf('day');

    while (remainingMs > 0) {
      if (this.workingDaySet.has(day.weekday)) {
        const { startMs: winStartMs, endMs: winEndMs } = this.dayWindowMillis(day);
        if (winEndMs > winStartMs && cursorMs < winEndMs) {
          const effectiveStartMs = Math.max(cursorMs, winStartMs);
          const availableMs = winEndMs - effectiveStartMs;
          if (remainingMs <= availableMs) {
            return new Date(effectiveStartMs + remainingMs);
          }
          remainingMs -= availableMs;
          cursorMs = winEndMs;
        }
      }
      day = day.plus({ days: 1 });
    }

    return new Date(cursorMs);
  }

  subtractWorkingMinutes(end: Date, minutes: number): Date {
    if (minutes <= 0) {
      return new Date(end.getTime());
    }
    if (this.kind === CalendarKind.ALWAYS_ON) {
      return new Date(end.getTime() - minutes * MS_PER_MINUTE);
    }

    let remainingMs = minutes * MS_PER_MINUTE;
    let cursorMs = end.getTime();
    let day = DateTime.fromJSDate(end, { zone: this.config.timeZone }).startOf('day');

    while (remainingMs > 0) {
      if (this.workingDaySet.has(day.weekday)) {
        const { startMs: winStartMs, endMs: winEndMs } = this.dayWindowMillis(day);
        if (winEndMs > winStartMs && cursorMs > winStartMs) {
          const effectiveEndMs = Math.min(cursorMs, winEndMs);
          const availableMs = effectiveEndMs - winStartMs;
          if (remainingMs <= availableMs) {
            return new Date(effectiveEndMs - remainingMs);
          }
          remainingMs -= availableMs;
          cursorMs = winStartMs;
        }
      }
      day = day.minus({ days: 1 });
    }

    return new Date(cursorMs);
  }

  workingMinutesBetween(start: Date, end: Date): number {
    const startMs = start.getTime();
    const endMs = end.getTime();
    if (endMs <= startMs) {
      return 0;
    }
    if (this.kind === CalendarKind.ALWAYS_ON) {
      return Math.floor((endMs - startMs) / MS_PER_MINUTE);
    }

    let totalMs = 0;
    let day = DateTime.fromJSDate(start, { zone: this.config.timeZone }).startOf('day');
    const lastDay = DateTime.fromJSDate(end, { zone: this.config.timeZone }).startOf('day');

    while (day.toMillis() <= lastDay.toMillis()) {
      if (this.workingDaySet.has(day.weekday)) {
        const { startMs: winStartMs, endMs: winEndMs } = this.dayWindowMillis(day);
        const overlapStart = Math.max(startMs, winStartMs);
        const overlapEnd = Math.min(endMs, winEndMs);
        if (overlapEnd > overlapStart) {
          totalMs += overlapEnd - overlapStart;
        }
      }
      day = day.plus({ days: 1 });
    }

    return Math.floor(totalMs / MS_PER_MINUTE);
  }

  evaluateStatus(
    snapshot: SlaEvaluationSnapshot,
    workOrderStatus: WorkOrderStatus,
    now: Date,
  ): SlaEvaluation {
    const cal =
      snapshot.slaCalendar === this.kind
        ? this
        : new BusinessCalendar(this.config, snapshot.slaCalendar);

    const responseBufferMinutes = Math.max(
      0,
      snapshot.responseTargetMinutes -
        Math.floor(
          (snapshot.responseTargetMinutes * snapshot.atRiskThresholdPercent) / 100,
        ),
    );
    const resolutionBufferMinutes = Math.max(
      0,
      snapshot.resolutionTargetMinutes -
        Math.floor(
          (snapshot.resolutionTargetMinutes * snapshot.atRiskThresholdPercent) / 100,
        ),
    );

    const responseAtRiskAt = cal.subtractWorkingMinutes(
      snapshot.responseDueAt,
      responseBufferMinutes,
    );
    const resolutionAtRiskAt = cal.subtractWorkingMinutes(
      snapshot.resolutionDueAt,
      resolutionBufferMinutes,
    );

    const responseStatus = this.computeClockStatus({
      workOrderStatus,
      dueAt: snapshot.responseDueAt,
      atRiskAt: responseAtRiskAt,
      completedAt: snapshot.respondedAt,
      isPaused: false,
      now,
    });

    const status = this.computeClockStatus({
      workOrderStatus,
      dueAt: snapshot.resolutionDueAt,
      atRiskAt: resolutionAtRiskAt,
      completedAt: snapshot.resolvedAt,
      isPaused: workOrderStatus === WorkOrderStatus.ON_HOLD,
      now,
    });

    const referenceTime =
      workOrderStatus === WorkOrderStatus.ON_HOLD && snapshot.holdStartedAt
        ? snapshot.holdStartedAt
        : snapshot.resolvedAt ?? now;

    let remainingWorkingMinutes: number;
    if (referenceTime.getTime() <= snapshot.resolutionDueAt.getTime()) {
      remainingWorkingMinutes = cal.workingMinutesBetween(
        referenceTime,
        snapshot.resolutionDueAt,
      );
    } else {
      const overdueMinutes = cal.workingMinutesBetween(
        snapshot.resolutionDueAt,
        referenceTime,
      );
      remainingWorkingMinutes = overdueMinutes === 0 ? 0 : -overdueMinutes;
    }

    return {
      status,
      responseStatus,
      remainingWorkingMinutes,
      responseAtRiskAt,
      resolutionAtRiskAt,
    };
  }

  private computeClockStatus(params: {
    workOrderStatus: WorkOrderStatus;
    dueAt: Date;
    atRiskAt: Date;
    completedAt: Date | null;
    isPaused: boolean;
    now: Date;
  }): SlaStatus {
    if (params.workOrderStatus === WorkOrderStatus.CANCELLED) {
      return SlaStatus.CANCELLED;
    }
    if (params.isPaused) {
      return SlaStatus.ON_HOLD;
    }
    if (params.completedAt !== null) {
      return params.completedAt.getTime() <= params.dueAt.getTime()
        ? SlaStatus.MET
        : SlaStatus.BREACHED;
    }
    const nowMs = params.now.getTime();
    if (nowMs >= params.dueAt.getTime()) {
      return SlaStatus.BREACHED;
    }
    if (nowMs >= params.atRiskAt.getTime()) {
      return SlaStatus.AT_RISK;
    }
    return SlaStatus.ON_TRACK;
  }

  private dayWindowMillis(day: DateTime): { startMs: number; endMs: number } {
    const startDt = this.minuteOfDayToDateTime(day, this.config.startMinute);
    const endDt = this.minuteOfDayToDateTime(day, this.config.endMinute);
    return {
      startMs: startDt.toMillis(),
      endMs: endDt.toMillis(),
    };
  }

  private minuteOfDayToDateTime(day: DateTime, minuteOfDay: number): DateTime {
    if (minuteOfDay >= MINUTES_PER_DAY) {
      return day.plus({ days: 1 }).startOf('day');
    }
    const hour = Math.floor(minuteOfDay / 60);
    const minute = minuteOfDay % 60;
    return day.set({ hour, minute, second: 0, millisecond: 0 });
  }
}
