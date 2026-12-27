import { Injectable } from '@nestjs/common';
import {
  WorkOrderStatus,
  type CalendarKind,
  type Priority,
} from '@maintainly/contracts/enums';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import {
  SlaMonitorRepository,
  type SlaAlertFlag,
  type SlaMonitorCandidate,
} from '../application/ports/sla-monitor.repository';

const EXCLUDED_STATUSES: WorkOrderStatus[] = [
  WorkOrderStatus.ON_HOLD,
  WorkOrderStatus.COMPLETED,
  WorkOrderStatus.VERIFIED,
  WorkOrderStatus.CANCELLED,
];

@Injectable()
export class PrismaSlaMonitorRepository extends SlaMonitorRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findOpenCandidates(): Promise<SlaMonitorCandidate[]> {
    const rows = await this.prisma.workOrder.findMany({
      where: {
        status: {
          notIn: EXCLUDED_STATUSES,
        },
      },
      select: {
        id: true,
        number: true,
        priority: true,
        status: true,
        assigneeId: true,
        requesterId: true,
        slaCalendar: true,
        responseTargetMinutes: true,
        resolutionTargetMinutes: true,
        atRiskThresholdPercent: true,
        responseDueAt: true,
        resolutionDueAt: true,
        respondedAt: true,
        resolvedAt: true,
        holdStartedAt: true,
        pausedWorkingMinutes: true,
        responseAtRiskNotifiedAt: true,
        responseBreachedNotifiedAt: true,
        resolutionAtRiskNotifiedAt: true,
        resolutionBreachedNotifiedAt: true,
      },
    });

    return rows.map((row) => ({
      ...row,
      priority: row.priority as Priority,
      status: row.status as WorkOrderStatus,
      slaCalendar: row.slaCalendar as CalendarKind,
    }));
  }

  async claimAlertFlag(
    id: string,
    flag: SlaAlertFlag,
    claimedAt: Date,
  ): Promise<boolean> {
    const result = await this.prisma.workOrder.updateMany({
      where: {
        id,
        [flag]: null,
      },
      data: {
        [flag]: claimedAt,
      },
    });
    return result.count === 1;
  }
}
