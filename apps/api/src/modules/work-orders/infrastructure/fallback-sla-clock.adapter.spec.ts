import { CalendarKind, Priority } from '@maintainly/contracts/enums';
import { FallbackSlaClockAdapter } from './fallback-sla-clock.adapter';

describe('FallbackSlaClockAdapter', () => {
  const adapter = new FallbackSlaClockAdapter();
  const t0 = new Date('2026-12-26T00:00:00.000Z');

  it.each([
    [Priority.CRITICAL, 60, 240],
    [Priority.HIGH, 240, 1440],
    [Priority.MEDIUM, 480, 2880],
    [Priority.LOW, 1440, 7200],
  ])(
    'computes 24x7 ALWAYS_ON snapshot for %s (%im / %im)',
    async (priority, responseMinutes, resolutionMinutes) => {
      const snapshot = await adapter.computeInitialSnapshot(priority, t0);

      expect(snapshot.slaCalendar).toBe(CalendarKind.ALWAYS_ON);
      expect(snapshot.responseTargetMinutes).toBe(responseMinutes);
      expect(snapshot.resolutionTargetMinutes).toBe(resolutionMinutes);
      expect(snapshot.atRiskThresholdPercent).toBe(80);
      expect(snapshot.responseDueAt.getTime()).toBe(
        t0.getTime() + responseMinutes * 60_000,
      );
      expect(snapshot.resolutionDueAt.getTime()).toBe(
        t0.getTime() + resolutionMinutes * 60_000,
      );
      expect(snapshot.respondedAt).toBeNull();
      expect(snapshot.resolvedAt).toBeNull();
      expect(snapshot.holdStartedAt).toBeNull();
      expect(snapshot.pausedWorkingMinutes).toBe(0);
    },
  );
});
