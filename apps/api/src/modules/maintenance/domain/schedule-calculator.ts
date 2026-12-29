import { DateTime } from 'luxon';
import { IntervalUnit } from '@maintainly/contracts/enums';

export interface ScheduleDueCheckInput {
  active: boolean;
  nextDueDate: string;
  leadTimeDays: number;
}

function parseIsoDate(dateStr: string): DateTime {
  const dt = DateTime.fromISO(dateStr, { zone: 'utc' }).startOf('day');
  if (!dt.isValid) {
    throw new Error(`Invalid ISO date string: ${dateStr}`);
  }
  return dt;
}

/**
 * Converts a UTC instant into a YYYY-MM-DD local calendar date string
 * in the provided IANA timezone.
 */
export function toBusinessDateString(nowUtc: Date, timeZone: string): string {
  const dt = DateTime.fromJSDate(nowUtc, { zone: 'utc' }).setZone(timeZone);
  if (!dt.isValid) {
    throw new Error(
      `Invalid timezone "${timeZone}": ${dt.invalidReason ?? 'unknown error'}`,
    );
  }
  const isoDate = dt.toISODate();
  if (!isoDate) {
    throw new Error(`Failed to format business date for timezone "${timeZone}"`);
  }
  return isoDate;
}

/**
 * Returns true when an active schedule's due date is within `leadTimeDays`
 * of `todayBusinessDate` (or already overdue).
 */
export function isScheduleDue(
  schedule: ScheduleDueCheckInput,
  todayBusinessDate: string,
): boolean {
  if (!schedule.active) {
    return false;
  }
  parseIsoDate(todayBusinessDate);
  const dueDate = parseIsoDate(schedule.nextDueDate);
  const triggerDate = dueDate.minus({ days: schedule.leadTimeDays }).toISODate();
  if (!triggerDate) {
    throw new Error(`Failed to compute trigger date from ${schedule.nextDueDate}`);
  }
  return todayBusinessDate >= triggerDate;
}

/**
 * Advances a YYYY-MM-DD date by `intervalValue` days or months using Luxon
 * calendar math (preserving month-end clamping, e.g. Jan 31 + 1 month -> Feb 28/29).
 */
export function computeNextDueDate(
  currentDueDate: string,
  intervalValue: number,
  intervalUnit: IntervalUnit,
): string {
  if (!Number.isInteger(intervalValue) || intervalValue < 1) {
    throw new Error(`intervalValue must be an integer >= 1, got ${intervalValue}`);
  }
  const dt = parseIsoDate(currentDueDate);
  const next =
    intervalUnit === IntervalUnit.MONTH
      ? dt.plus({ months: intervalValue })
      : dt.plus({ days: intervalValue });
  const isoDate = next.toISODate();
  if (!isoDate) {
    throw new Error(`Failed to compute next due date from ${currentDueDate}`);
  }
  return isoDate;
}

/**
 * Advances `currentDueDate` by at least one interval until the resulting date
 * is strictly after `referenceDate`, preventing historical catch-up storms.
 */
export function advancePastOrEqual(
  currentDueDate: string,
  intervalValue: number,
  intervalUnit: IntervalUnit,
  referenceDate: string,
): string {
  parseIsoDate(referenceDate);
  let next = computeNextDueDate(currentDueDate, intervalValue, intervalUnit);
  while (next <= referenceDate) {
    next = computeNextDueDate(next, intervalValue, intervalUnit);
  }
  return next;
}
