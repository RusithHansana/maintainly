import { IntervalUnit } from '@maintainly/contracts/enums';
import {
  advancePastOrEqual,
  computeNextDueDate,
  isScheduleDue,
  toBusinessDateString,
} from './schedule-calculator';

describe('schedule-calculator', () => {
  describe('toBusinessDateString', () => {
    it('converts a UTC instant to the local business date in the given timezone', () => {
      const utcInstant = new Date('2026-01-10T02:30:00.000Z');
      expect(toBusinessDateString(utcInstant, 'UTC')).toBe('2026-01-10');
      expect(toBusinessDateString(utcInstant, 'America/New_York')).toBe('2026-01-09');
      expect(toBusinessDateString(utcInstant, 'Asia/Tokyo')).toBe('2026-01-10');
    });

    it('throws on an invalid IANA timezone', () => {
      expect(() =>
        toBusinessDateString(new Date('2026-01-10T12:00:00.000Z'), 'Invalid/Zone'),
      ).toThrow(/Invalid timezone/);
    });
  });

  describe('isScheduleDue', () => {
    it('returns true when today is within leadTimeDays of nextDueDate', () => {
      const schedule = {
        active: true,
        nextDueDate: '2026-01-10',
        leadTimeDays: 7,
      };
      expect(isScheduleDue(schedule, '2026-01-03')).toBe(true);
      expect(isScheduleDue(schedule, '2026-01-10')).toBe(true);
      expect(isScheduleDue(schedule, '2026-01-15')).toBe(true);
    });

    it('returns false when today is before the lead time window', () => {
      const schedule = {
        active: true,
        nextDueDate: '2026-01-10',
        leadTimeDays: 7,
      };
      expect(isScheduleDue(schedule, '2026-01-02')).toBe(false);
    });

    it('returns false when schedule is inactive even if overdue', () => {
      const schedule = {
        active: false,
        nextDueDate: '2026-01-01',
        leadTimeDays: 7,
      };
      expect(isScheduleDue(schedule, '2026-01-10')).toBe(false);
    });

    it('handles zero lead time correctly', () => {
      const schedule = {
        active: true,
        nextDueDate: '2026-01-10',
        leadTimeDays: 0,
      };
      expect(isScheduleDue(schedule, '2026-01-09')).toBe(false);
      expect(isScheduleDue(schedule, '2026-01-10')).toBe(true);
    });

    it('throws on invalid date strings', () => {
      expect(() =>
        isScheduleDue(
          { active: true, nextDueDate: 'not-a-date', leadTimeDays: 0 },
          '2026-01-10',
        ),
      ).toThrow(/Invalid ISO date string/);
    });
  });

  describe('computeNextDueDate', () => {
    it('adds days correctly across month boundaries', () => {
      expect(computeNextDueDate('2026-01-29', 5, IntervalUnit.DAY)).toBe(
        '2026-02-03',
      );
    });

    it('clamps month-end dates in standard and leap years', () => {
      expect(computeNextDueDate('2026-01-31', 1, IntervalUnit.MONTH)).toBe(
        '2026-02-28',
      );
      expect(computeNextDueDate('2024-01-31', 1, IntervalUnit.MONTH)).toBe(
        '2024-02-29',
      );
    });

    it('adds multiple months correctly', () => {
      expect(computeNextDueDate('2026-01-15', 3, IntervalUnit.MONTH)).toBe(
        '2026-04-15',
      );
    });

    it('rejects intervalValue < 1 or non-integer', () => {
      expect(() => computeNextDueDate('2026-01-01', 0, IntervalUnit.DAY)).toThrow(
        /intervalValue/,
      );
      expect(() =>
        computeNextDueDate('2026-01-01', 1.5, IntervalUnit.MONTH),
      ).toThrow(/intervalValue/);
    });
  });

  describe('advancePastOrEqual', () => {
    it('catches up missed occurrences strictly past referenceDate without storms', () => {
      expect(
        advancePastOrEqual('2026-01-01', 1, IntervalUnit.MONTH, '2026-04-15'),
      ).toBe('2026-05-01');
    });

    it('advances one interval when nextDueDate is already after referenceDate', () => {
      expect(
        advancePastOrEqual('2026-05-01', 1, IntervalUnit.MONTH, '2026-04-25'),
      ).toBe('2026-06-01');
    });

    it('advances past when next interval equals referenceDate', () => {
      expect(
        advancePastOrEqual('2026-01-01', 1, IntervalUnit.MONTH, '2026-02-01'),
      ).toBe('2026-03-01');
    });

    it('works with daily intervals', () => {
      expect(
        advancePastOrEqual('2026-01-01', 7, IntervalUnit.DAY, '2026-01-15'),
      ).toBe('2026-01-22');
    });
  });
});
