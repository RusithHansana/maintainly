import { Injectable } from '@nestjs/common';
import { CalendarKind, type Priority } from '@maintainly/contracts/enums';
import { SlaClockPort } from '../../work-orders/application/sla-clock.port';
import type { SlaSnapshot } from '../../work-orders/domain/sla-snapshot';
import { SlaConfigRepository } from '../application/ports/sla-config.repository';
import {
  BusinessCalendar,
  type BusinessCalendarConfig,
} from '../domain/business-calendar';

const ALWAYS_ON_CONFIG: BusinessCalendarConfig = {
  workingDays: [1, 2, 3, 4, 5, 6, 7],
  startMinute: 0,
  endMinute: 1440,
  timeZone: 'UTC',
};

@Injectable()
export class DatabaseSlaClockAdapter extends SlaClockPort {
  constructor(private readonly slaConfig: SlaConfigRepository) {
    super();
  }

  async computeInitialSnapshot(
    priority: Priority,
    createdAt: Date,
  ): Promise<SlaSnapshot> {
    const [policy, calendarSetting] = await Promise.all([
      this.slaConfig.findPolicyByPriority(priority),
      this.slaConfig.findCalendar(),
    ]);

    if (!policy) {
      throw new Error(`SLA policy for priority ${priority} is not configured.`);
    }
    if (!calendarSetting) {
      throw new Error('Business calendar setting (id = 1) is not configured.');
    }

    const calendar = new BusinessCalendar(calendarSetting, policy.calendar);
    return {
      slaCalendar: policy.calendar,
      responseTargetMinutes: policy.responseMinutes,
      resolutionTargetMinutes: policy.resolutionMinutes,
      atRiskThresholdPercent: policy.atRiskThresholdPercent,
      responseDueAt: calendar.addWorkingMinutes(createdAt, policy.responseMinutes),
      resolutionDueAt: calendar.addWorkingMinutes(createdAt, policy.resolutionMinutes),
      respondedAt: null,
      resolvedAt: null,
      holdStartedAt: null,
      pausedWorkingMinutes: 0,
    };
  }

  async onStarted(snapshot: SlaSnapshot, startedAt: Date): Promise<SlaSnapshot> {
    return {
      ...snapshot,
      respondedAt: snapshot.respondedAt ?? startedAt,
    };
  }

  async onHeld(snapshot: SlaSnapshot, heldAt: Date): Promise<SlaSnapshot> {
    return {
      ...snapshot,
      holdStartedAt: snapshot.holdStartedAt ?? heldAt,
    };
  }

  async onResumed(snapshot: SlaSnapshot, resumedAt: Date): Promise<SlaSnapshot> {
    if (!snapshot.holdStartedAt) {
      return { ...snapshot };
    }

    const calendar = await this.loadCalendar(snapshot.slaCalendar);
    const pausedDelta = calendar.workingMinutesBetween(
      snapshot.holdStartedAt,
      resumedAt,
    );
    const resolutionDueAt = calendar.addWorkingMinutes(
      snapshot.resolutionDueAt,
      pausedDelta,
    );

    return {
      ...snapshot,
      holdStartedAt: null,
      pausedWorkingMinutes: snapshot.pausedWorkingMinutes + pausedDelta,
      resolutionDueAt,
    };
  }

  async onCompleted(snapshot: SlaSnapshot, completedAt: Date): Promise<SlaSnapshot> {
    return {
      ...snapshot,
      resolvedAt: completedAt,
    };
  }

  async onRejected(snapshot: SlaSnapshot, rejectedAt: Date): Promise<SlaSnapshot> {
    if (!snapshot.resolvedAt) {
      return { ...snapshot };
    }

    const calendar = await this.loadCalendar(snapshot.slaCalendar);
    const pausedDelta = calendar.workingMinutesBetween(
      snapshot.resolvedAt,
      rejectedAt,
    );
    const resolutionDueAt = calendar.addWorkingMinutes(
      snapshot.resolutionDueAt,
      pausedDelta,
    );

    return {
      ...snapshot,
      resolvedAt: null,
      pausedWorkingMinutes: snapshot.pausedWorkingMinutes + pausedDelta,
      resolutionDueAt,
    };
  }

  private async loadCalendar(kind: CalendarKind): Promise<BusinessCalendar> {
    if (kind === CalendarKind.ALWAYS_ON) {
      return new BusinessCalendar(ALWAYS_ON_CONFIG, CalendarKind.ALWAYS_ON);
    }

    const setting = await this.slaConfig.findCalendar();
    if (!setting) {
      throw new Error('Business calendar setting (id = 1) is not configured.');
    }
    return new BusinessCalendar(setting, kind);
  }
}
