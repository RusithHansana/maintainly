import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { RunPreventiveGenerationResultDto } from '@maintainly/contracts';
import { AssetStatus, WorkOrderStatus } from '@maintainly/contracts/enums';
import { DateTime } from 'luxon';
import { Logger } from 'nestjs-pino';
import { Clock } from '../../../../shared/domain/clock.port';
import { SlaConfigRepository } from '../../../sla/application/ports/sla-config.repository';
import { WORK_ORDER_EVENTS } from '../../../work-orders/application/domain-events';
import { SlaClockPort } from '../../../work-orders/application/sla-clock.port';
import { WorkOrderEventPublisher } from '../../../work-orders/application/work-order-event-publisher.port';
import { WorkOrderRepository } from '../../../work-orders/application/work-order.repository';
import { WorkOrder } from '../../../work-orders/domain/work-order.aggregate';
import {
  advancePastOrEqual,
  toBusinessDateString,
} from '../../domain/schedule-calculator';
import { MaintenanceScheduleRepository } from '../ports/maintenance-schedule.repository';

@Injectable()
export class RunPreventiveGenerationUseCase {
  constructor(
    private readonly schedules: MaintenanceScheduleRepository,
    private readonly workOrders: WorkOrderRepository,
    private readonly events: WorkOrderEventPublisher,
    private readonly slaClock: SlaClockPort,
    private readonly slaConfig: SlaConfigRepository,
    private readonly clock: Clock,
    private readonly logger: Logger,
  ) {}

  async execute(): Promise<RunPreventiveGenerationResultDto> {
    const now = this.clock.now();
    const calendar = await this.slaConfig.findCalendar();
    let timeZone = 'UTC';
    if (calendar?.timeZone) {
      timeZone = calendar.timeZone;
    } else {
      this.logger.warn(
        'Business calendar setting not found; falling back to UTC for PM generation.',
      );
    }

    const businessDate = toBusinessDateString(now, timeZone);
    const dueSchedules = await this.schedules.findDueActiveSchedules(businessDate);

    let created = 0;
    let skippedExisting = 0;
    let skippedRetired = 0;
    let errors = 0;

    for (const schedule of dueSchedules) {
      try {
        if (schedule.assetStatus === AssetStatus.RETIRED) {
          this.logger.warn(
            { scheduleId: schedule.id, assetId: schedule.assetId },
            'Skipping preventive schedule because linked asset is RETIRED.',
          );
          skippedRetired += 1;
          continue;
        }

        const sla = await this.slaClock.computeInitialSnapshot(
          schedule.priority,
          now,
        );
        const scheduledFor = DateTime.fromISO(schedule.nextDueDate, {
          zone: 'utc',
        })
          .startOf('day')
          .toJSDate();

        const checklist = schedule.checklistTemplate.map((item, position) => ({
          id: randomUUID(),
          position,
          label: item.label,
          required: item.required,
          done: false,
          doneAt: null,
          doneById: null,
        }));

        const workOrder = WorkOrder.createPreventive({
          id: randomUUID(),
          title: schedule.title,
          description: schedule.description ?? '',
          locationId: schedule.locationId,
          assetId: schedule.assetId,
          priority: schedule.priority,
          scheduleId: schedule.id,
          scheduledFor,
          sla,
          checklist,
          now,
        });

        const result = await this.workOrders.createPreventiveIfAbsent(workOrder, {
          fromStatus: null,
          toStatus: WorkOrderStatus.NEW,
          actorId: null,
          reason: 'Generated from preventive maintenance schedule',
          createdAt: now,
        });

        if (result.created) {
          created += 1;
          this.events.publish({
            name: WORK_ORDER_EVENTS.CREATED,
            payload: {
              workOrderId: result.workOrder.id,
              number: result.workOrder.number,
              priority: result.workOrder.priority,
              status: result.workOrder.status,
              actorId: null,
              occurredAt: now.toISOString(),
            },
          });
        } else {
          skippedExisting += 1;
        }

        const nextDueDate = advancePastOrEqual(
          schedule.nextDueDate,
          schedule.intervalValue,
          schedule.intervalUnit,
          businessDate,
        );
        await this.schedules.advanceNextDueDate(schedule.id, nextDueDate);
      } catch (error) {
        errors += 1;
        this.logger.error(
          { err: error, scheduleId: schedule.id },
          'Failed to generate preventive work order for schedule.',
        );
      }
    }

    return {
      runAt: now.toISOString(),
      businessDate,
      evaluated: dueSchedules.length,
      created,
      skippedExisting,
      skippedRetired,
      errors,
    };
  }
}
