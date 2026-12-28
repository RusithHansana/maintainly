import type { ChecklistTemplateItem } from '@maintainly/contracts';
import type {
  AssetStatus,
  IntervalUnit,
  Priority,
} from '@maintainly/contracts/enums';

export interface DueMaintenanceSchedule {
  id: string;
  assetId: string;
  assetStatus: AssetStatus;
  locationId: string;
  title: string;
  description: string | null;
  priority: Priority;
  intervalValue: number;
  intervalUnit: IntervalUnit;
  leadTimeDays: number;
  nextDueDate: string;
  checklistTemplate: readonly ChecklistTemplateItem[];
  active: boolean;
}

export abstract class MaintenanceScheduleRepository {
  abstract findDueActiveSchedules(
    businessDate: string,
  ): Promise<DueMaintenanceSchedule[]>;
  abstract advanceNextDueDate(
    scheduleId: string,
    nextDueDate: string,
  ): Promise<void>;
}
