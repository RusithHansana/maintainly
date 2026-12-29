import {
  CalendarKind,
  SlaStatus,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';
import {
  BusinessCalendar,
  type BusinessCalendarConfig,
  type SlaEvaluationSnapshot,
} from './business-calendar';

const UTC_WEEKDAY: BusinessCalendarConfig = {
  workingDays: [1, 2, 3, 4, 5],
  startMinute: 480, // 08:00
  endMinute: 1020, // 17:00
  timeZone: 'UTC',
};

const NY_WEEKDAY: BusinessCalendarConfig = {
  workingDays: [1, 2, 3, 4, 5],
  startMinute: 480, // 08:00
  endMinute: 1020, // 17:00
  timeZone: 'America/New_York',
};

function makeSnapshot(
  overrides: Partial<SlaEvaluationSnapshot> = {},
): SlaEvaluationSnapshot {
  return {
    slaCalendar: CalendarKind.BUSINESS_HOURS,
    responseTargetMinutes: 240,
    resolutionTargetMinutes: 540,
    atRiskThresholdPercent: 80,
    responseDueAt: new Date('2026-12-28T12:00:00.000Z'),
    resolutionDueAt: new Date('2026-12-28T17:00:00.000Z'),
    respondedAt: null,
    resolvedAt: null,
    holdStartedAt: null,
    pausedWorkingMinutes: 0,
    ...overrides,
  };
}

describe('BusinessCalendar', () => {
  describe('configuration validation', () => {
    it('throws for invalid BUSINESS_HOURS configuration', () => {
      expect(
        () =>
          new BusinessCalendar(
            { workingDays: [], startMinute: 480, endMinute: 1020, timeZone: 'UTC' },
            CalendarKind.BUSINESS_HOURS,
          ),
      ).toThrow();

      expect(
        () =>
          new BusinessCalendar(
            { workingDays: [1], startMinute: 600, endMinute: 600, timeZone: 'UTC' },
            CalendarKind.BUSINESS_HOURS,
          ),
      ).toThrow();

      expect(
        () =>
          new BusinessCalendar(
            { workingDays: [1, 2], startMinute: 480, endMinute: 1020, timeZone: 'Not/A_Zone' },
            CalendarKind.BUSINESS_HOURS,
          ),
      ).toThrow();

      expect(
        () =>
          new BusinessCalendar(
            { workingDays: [0, 1], startMinute: 480, endMinute: 1020, timeZone: 'UTC' },
            CalendarKind.BUSINESS_HOURS,
          ),
      ).toThrow();

      expect(
        () =>
          new BusinessCalendar(
            { workingDays: [1, 8], startMinute: 480, endMinute: 1020, timeZone: 'UTC' },
            CalendarKind.BUSINESS_HOURS,
          ),
      ).toThrow();

      expect(
        () =>
          new BusinessCalendar(
            { workingDays: [1.5], startMinute: 480, endMinute: 1020, timeZone: 'UTC' },
            CalendarKind.BUSINESS_HOURS,
          ),
      ).toThrow();

      expect(
        () =>
          new BusinessCalendar(
            { workingDays: [1], startMinute: -1, endMinute: 1020, timeZone: 'UTC' },
            CalendarKind.BUSINESS_HOURS,
          ),
      ).toThrow();

      expect(
        () =>
          new BusinessCalendar(
            { workingDays: [1], startMinute: 480, endMinute: 1441, timeZone: 'UTC' },
            CalendarKind.BUSINESS_HOURS,
          ),
      ).toThrow();

      expect(
        () =>
          new BusinessCalendar(
            { workingDays: [1], startMinute: 480.5, endMinute: 1020, timeZone: 'UTC' },
            CalendarKind.BUSINESS_HOURS,
          ),
      ).toThrow();
    });

    it('allows 00:00-24:00 (endMinute = 1440) windows', () => {
      const cal = new BusinessCalendar(
        { workingDays: [1, 2, 3, 4, 5], startMinute: 0, endMinute: 1440, timeZone: 'UTC' },
        CalendarKind.BUSINESS_HOURS,
      );
      const start = new Date('2026-12-25T23:30:00.000Z'); // Friday
      expect(cal.addWorkingMinutes(start, 60).toISOString()).toBe(
        '2026-12-28T00:30:00.000Z',
      );
    });
  });

  describe('ALWAYS_ON mode', () => {
    const cal = new BusinessCalendar(UTC_WEEKDAY, CalendarKind.ALWAYS_ON);

    it('adds exact wall-clock minutes across nights and weekends', () => {
      const fri = new Date('2026-12-25T23:30:00.000Z');
      expect(cal.addWorkingMinutes(fri, 90).toISOString()).toBe(
        '2026-12-26T01:00:00.000Z',
      );
    });

    it('subtracts exact wall-clock minutes', () => {
      const sat = new Date('2026-12-26T01:00:00.000Z');
      expect(cal.subtractWorkingMinutes(sat, 90).toISOString()).toBe(
        '2026-12-25T23:30:00.000Z',
      );
    });

    it('counts wall-clock minutes and guards non-positive intervals', () => {
      const a = new Date('2026-12-25T10:00:00.000Z');
      const b = new Date('2026-12-25T12:30:00.000Z');
      expect(cal.workingMinutesBetween(a, b)).toBe(150);
      expect(cal.workingMinutesBetween(a, a)).toBe(0);
      expect(cal.workingMinutesBetween(b, a)).toBe(0);
    });

    it('returns start unchanged when adding/subtracting <= 0 minutes', () => {
      const a = new Date('2026-12-25T10:00:00.000Z');
      expect(cal.addWorkingMinutes(a, 0).toISOString()).toBe(a.toISOString());
      expect(cal.addWorkingMinutes(a, -10).toISOString()).toBe(a.toISOString());
      expect(cal.subtractWorkingMinutes(a, 0).toISOString()).toBe(a.toISOString());
    });
  });

  describe('BUSINESS_HOURS mode', () => {
    const cal = new BusinessCalendar(UTC_WEEKDAY, CalendarKind.BUSINESS_HOURS);

    it('rolls Fri 16:30 + 60m to Mon 08:30 (E03-REQ-01)', () => {
      const fri = new Date('2026-12-25T16:30:00.000Z');
      expect(cal.addWorkingMinutes(fri, 60).toISOString()).toBe(
        '2026-12-28T08:30:00.000Z',
      );
    });

    it('starts counting from next window open when created after hours or on weekend', () => {
      const sat = new Date('2026-12-26T14:00:00.000Z');
      expect(cal.addWorkingMinutes(sat, 60).toISOString()).toBe(
        '2026-12-28T09:00:00.000Z',
      );

      const monEarly = new Date('2026-12-28T06:00:00.000Z');
      expect(cal.addWorkingMinutes(monEarly, 30).toISOString()).toBe(
        '2026-12-28T08:30:00.000Z',
      );
    });

    it('spans multiple days accurately', () => {
      const mon = new Date('2026-12-28T08:00:00.000Z');
      // 9h = 540m per day; 600m = Mon full day + 60m Tue
      expect(cal.addWorkingMinutes(mon, 600).toISOString()).toBe(
        '2026-12-29T09:00:00.000Z',
      );
    });

    it('subtracts working minutes backward across weekends and nights', () => {
      const mon = new Date('2026-12-28T08:30:00.000Z');
      expect(cal.subtractWorkingMinutes(mon, 60).toISOString()).toBe(
        '2026-12-25T16:30:00.000Z',
      );
    });

    it('counts working minutes between two instants and ignores nights/weekends', () => {
      const fri = new Date('2026-12-25T16:00:00.000Z');
      const mon = new Date('2026-12-28T09:30:00.000Z');
      expect(cal.workingMinutesBetween(fri, mon)).toBe(150);
    });

    it('returns 0 for equal or reversed intervals (E03-REQ-01a)', () => {
      const t1 = new Date('2026-12-28T10:00:00.000Z');
      const t2 = new Date('2026-12-28T12:00:00.000Z');
      expect(cal.workingMinutesBetween(t1, t1)).toBe(0);
      expect(cal.workingMinutesBetween(t2, t1)).toBe(0);
    });

    it('handles DST spring-forward and fall-back transitions without 60m drift (E03-REQ-01b)', () => {
      // 2026-03-08 is DST spring-forward in America/New_York (02:00 EST -> 03:00 EDT)
      const nyFullWeek = new BusinessCalendar(
        { workingDays: [1, 2, 3, 4, 5, 6, 7], startMinute: 0, endMinute: 300, timeZone: 'America/New_York' },
        CalendarKind.BUSINESS_HOURS,
      );
      const springStart = new Date('2026-03-08T05:00:00.000Z'); // 00:00 EST
      const springEnd = new Date('2026-03-08T09:00:00.000Z'); // 05:00 EDT
      expect(nyFullWeek.workingMinutesBetween(springStart, springEnd)).toBe(240);

      // 2026-11-01 is DST fall-back in America/New_York (02:00 EDT -> 01:00 EST)
      const fallStart = new Date('2026-11-01T04:00:00.000Z'); // 00:00 EDT
      const fallEnd = new Date('2026-11-01T10:00:00.000Z'); // 05:00 EST
      expect(nyFullWeek.workingMinutesBetween(fallStart, fallEnd)).toBe(360);
      expect(nyFullWeek.addWorkingMinutes(fallStart, 360).toISOString()).toBe(
        fallEnd.toISOString(),
      );
      expect(nyFullWeek.subtractWorkingMinutes(fallEnd, 360).toISOString()).toBe(
        fallStart.toISOString(),
      );

      // Weekday business hours spanning spring-forward weekend (Fri EST -> Mon EDT)
      const nyBiz = new BusinessCalendar(NY_WEEKDAY, CalendarKind.BUSINESS_HOURS);
      const fri = new Date('2026-03-06T21:30:00.000Z'); // Fri 16:30 EST
      const monResult = nyBiz.addWorkingMinutes(fri, 60);
      expect(monResult.toISOString()).toBe('2026-03-09T12:30:00.000Z'); // Mon 08:30 EDT
      expect(nyBiz.workingMinutesBetween(fri, monResult)).toBe(60);
    });
  });

  describe('evaluateStatus', () => {
    const cal = new BusinessCalendar(UTC_WEEKDAY, CalendarKind.BUSINESS_HOURS);

    it('reports ON_TRACK before threshold, AT_RISK at threshold, and BREACHED at dueAt', () => {
      // response: 240m due Mon 12:00 (80% -> buffer 48m -> atRisk 11:12)
      // resolution: 540m due Mon 17:00 (80% -> buffer 108m -> atRisk 15:12)
      const snapshot = makeSnapshot();

      const onTrack = cal.evaluateStatus(
        snapshot,
        WorkOrderStatus.ASSIGNED,
        new Date('2026-12-28T09:00:00.000Z'),
      );
      expect(onTrack.responseStatus).toBe(SlaStatus.ON_TRACK);
      expect(onTrack.status).toBe(SlaStatus.ON_TRACK);
      expect(onTrack.remainingWorkingMinutes).toBe(480);
      expect(onTrack.responseAtRiskAt.toISOString()).toBe('2026-12-28T11:12:00.000Z');
      expect(onTrack.resolutionAtRiskAt.toISOString()).toBe('2026-12-28T15:12:00.000Z');

      const atRisk = cal.evaluateStatus(
        snapshot,
        WorkOrderStatus.IN_PROGRESS,
        new Date('2026-12-28T15:30:00.000Z'),
      );
      expect(atRisk.responseStatus).toBe(SlaStatus.BREACHED);
      expect(atRisk.status).toBe(SlaStatus.AT_RISK);
      expect(atRisk.remainingWorkingMinutes).toBe(90);

      const breached = cal.evaluateStatus(
        snapshot,
        WorkOrderStatus.IN_PROGRESS,
        new Date('2026-12-28T17:30:00.000Z'),
      );
      expect(breached.status).toBe(SlaStatus.BREACHED);
      expect(breached.remainingWorkingMinutes).toBe(0);
    });

    it('returns negative remainingWorkingMinutes when overdue during working hours', () => {
      const snapshot = makeSnapshot({
        resolutionDueAt: new Date('2026-12-28T15:00:00.000Z'),
      });
      const evalResult = cal.evaluateStatus(
        snapshot,
        WorkOrderStatus.IN_PROGRESS,
        new Date('2026-12-28T16:30:00.000Z'),
      );
      expect(evalResult.status).toBe(SlaStatus.BREACHED);
      expect(evalResult.remainingWorkingMinutes).toBe(-90);
    });

    it('handles ON_HOLD, MET, late-completed BREACHED, and CANCELLED states', () => {
      const held = cal.evaluateStatus(
        makeSnapshot({
          respondedAt: new Date('2026-12-28T10:00:00.000Z'),
          holdStartedAt: new Date('2026-12-28T14:00:00.000Z'),
        }),
        WorkOrderStatus.ON_HOLD,
        new Date('2026-12-29T12:00:00.000Z'),
      );
      expect(held.responseStatus).toBe(SlaStatus.MET);
      expect(held.status).toBe(SlaStatus.ON_HOLD);
      expect(held.remainingWorkingMinutes).toBe(180);

      const met = cal.evaluateStatus(
        makeSnapshot({
          respondedAt: new Date('2026-12-28T12:00:00.000Z'),
          resolvedAt: new Date('2026-12-28T16:00:00.000Z'),
        }),
        WorkOrderStatus.COMPLETED,
        new Date('2026-12-29T12:00:00.000Z'),
      );
      expect(met.responseStatus).toBe(SlaStatus.MET);
      expect(met.status).toBe(SlaStatus.MET);
      expect(met.remainingWorkingMinutes).toBe(60);

      const lateCompleted = cal.evaluateStatus(
        makeSnapshot({
          respondedAt: new Date('2026-12-28T12:30:00.000Z'),
          resolvedAt: new Date('2026-12-29T09:00:00.000Z'),
        }),
        WorkOrderStatus.VERIFIED,
        new Date('2026-12-29T12:00:00.000Z'),
      );
      expect(lateCompleted.responseStatus).toBe(SlaStatus.BREACHED);
      expect(lateCompleted.status).toBe(SlaStatus.BREACHED);

      const cancelled = cal.evaluateStatus(
        makeSnapshot(),
        WorkOrderStatus.CANCELLED,
        new Date('2026-12-28T09:00:00.000Z'),
      );
      expect(cancelled.responseStatus).toBe(SlaStatus.CANCELLED);
      expect(cancelled.status).toBe(SlaStatus.CANCELLED);
    });

    it('uses snapshot.slaCalendar when it differs from constructor default', () => {
      const snapshot = makeSnapshot({
        slaCalendar: CalendarKind.ALWAYS_ON,
        responseTargetMinutes: 60,
        resolutionTargetMinutes: 240,
        responseDueAt: new Date('2026-12-26T01:00:00.000Z'),
        resolutionDueAt: new Date('2026-12-26T04:00:00.000Z'),
      });
      const result = cal.evaluateStatus(
        snapshot,
        WorkOrderStatus.IN_PROGRESS,
        new Date('2026-12-26T02:00:00.000Z'),
      );
      expect(result.remainingWorkingMinutes).toBe(120);
      expect(result.status).toBe(SlaStatus.ON_TRACK);
    });
  });
});
