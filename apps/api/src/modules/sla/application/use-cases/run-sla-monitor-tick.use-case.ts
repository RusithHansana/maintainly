import { Injectable, Logger } from '@nestjs/common';
import { SlaStatus, WorkOrderStatus } from '@maintainly/contracts/enums';
import type { SlaEventKind } from '@maintainly/contracts';
import { Clock } from '../../../../shared/domain/clock.port';
import { BusinessCalendar } from '../../domain/business-calendar';
import { SlaConfigRepository } from '../ports/sla-config.repository';
import { SlaEventPublisherPort } from '../ports/sla-event-publisher.port';
import {
  SlaMonitorRepository,
  type SlaAlertFlag,
  type SlaMonitorCandidate,
} from '../ports/sla-monitor.repository';

const EXCLUDED_STATUSES: ReadonlySet<WorkOrderStatus> = new Set([
  WorkOrderStatus.ON_HOLD,
  WorkOrderStatus.COMPLETED,
  WorkOrderStatus.VERIFIED,
  WorkOrderStatus.CANCELLED,
]);

const RESPONSE_ELIGIBLE_STATUSES: ReadonlySet<WorkOrderStatus> = new Set([
  WorkOrderStatus.NEW,
  WorkOrderStatus.ASSIGNED,
]);

export interface SlaMonitorTickResult {
  claimed: number;
  emitted: number;
}

@Injectable()
export class RunSlaMonitorTickUseCase {
  private readonly logger = new Logger(RunSlaMonitorTickUseCase.name);

  constructor(
    private readonly clock: Clock,
    private readonly slaConfig: SlaConfigRepository,
    private readonly slaMonitor: SlaMonitorRepository,
    private readonly eventPublisher: SlaEventPublisherPort,
  ) {}

  async execute(): Promise<SlaMonitorTickResult> {
    const now = this.clock.now();
    const calendarSetting = await this.slaConfig.findCalendar();
    if (!calendarSetting) {
      this.logger.warn(
        'Business calendar setting (id = 1) is missing; skipping SLA monitor tick.',
      );
      return { claimed: 0, emitted: 0 };
    }

    const candidates = await this.slaMonitor.findOpenCandidates();
    let claimed = 0;
    let emitted = 0;

    for (const candidate of candidates) {
      if (EXCLUDED_STATUSES.has(candidate.status)) {
        continue;
      }

      const calendar = new BusinessCalendar(calendarSetting, candidate.slaCalendar);
      const evaluation = calendar.evaluateStatus(candidate, candidate.status, now);

      if (
        RESPONSE_ELIGIBLE_STATUSES.has(candidate.status) &&
        candidate.respondedAt === null
      ) {
        const res = await this.evaluateClockAlert({
          candidate,
          clockStatus: evaluation.responseStatus,
          kind: 'RESPONSE',
          dueAt: candidate.responseDueAt,
          atRiskFlag: 'responseAtRiskNotifiedAt',
          atRiskNotifiedAt: candidate.responseAtRiskNotifiedAt,
          breachedFlag: 'responseBreachedNotifiedAt',
          breachedNotifiedAt: candidate.responseBreachedNotifiedAt,
          now,
        });
        claimed += res.claimed;
        emitted += res.emitted;
      }

      const res = await this.evaluateClockAlert({
        candidate,
        clockStatus: evaluation.status,
        kind: 'RESOLUTION',
        dueAt: candidate.resolutionDueAt,
        atRiskFlag: 'resolutionAtRiskNotifiedAt',
        atRiskNotifiedAt: candidate.resolutionAtRiskNotifiedAt,
        breachedFlag: 'resolutionBreachedNotifiedAt',
        breachedNotifiedAt: candidate.resolutionBreachedNotifiedAt,
        now,
      });
      claimed += res.claimed;
      emitted += res.emitted;
    }

    return { claimed, emitted };
  }

  private async evaluateClockAlert(params: {
    candidate: SlaMonitorCandidate;
    clockStatus: SlaStatus;
    kind: SlaEventKind;
    dueAt: Date;
    atRiskFlag: SlaAlertFlag;
    atRiskNotifiedAt: Date | null;
    breachedFlag: SlaAlertFlag;
    breachedNotifiedAt: Date | null;
    now: Date;
  }): Promise<SlaMonitorTickResult> {
    const {
      candidate,
      clockStatus,
      kind,
      dueAt,
      atRiskFlag,
      atRiskNotifiedAt,
      breachedFlag,
      breachedNotifiedAt,
      now,
    } = params;

    const payload = {
      workOrderId: candidate.id,
      number: candidate.number,
      kind,
      priority: candidate.priority,
      dueAt: dueAt.toISOString(),
      assigneeId: candidate.assigneeId,
      requesterId: candidate.requesterId,
      occurredAt: now.toISOString(),
    };

    if (clockStatus === SlaStatus.BREACHED && breachedNotifiedAt === null) {
      const didClaim = await this.slaMonitor.claimAlertFlag(
        candidate.id,
        breachedFlag,
        now,
      );
      if (didClaim) {
        this.eventPublisher.publishBreached(payload);
        return { claimed: 1, emitted: 1 };
      }
      return { claimed: 0, emitted: 0 };
    }

    if (clockStatus === SlaStatus.AT_RISK && atRiskNotifiedAt === null) {
      const didClaim = await this.slaMonitor.claimAlertFlag(
        candidate.id,
        atRiskFlag,
        now,
      );
      if (didClaim) {
        this.eventPublisher.publishAtRisk(payload);
        return { claimed: 1, emitted: 1 };
      }
      return { claimed: 0, emitted: 0 };
    }

    return { claimed: 0, emitted: 0 };
  }
}
