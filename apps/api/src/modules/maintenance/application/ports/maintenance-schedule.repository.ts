import type {
  ChecklistTemplateItem,
  CreateMaintenanceScheduleInput,
  ListMaintenanceSchedulesQuery,
  MaintenanceScheduleDto,
  PaginatedMaintenanceSchedulesResponseDto,
  UpdateMaintenanceScheduleInput,
} from '@maintainly/contracts';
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

export interface ScheduleAssetRef {
  id: string;
  status: AssetStatus;
}

export abstract class MaintenanceScheduleRepository {
  abstract findDueActiveSchedules(
    businessDate: string,
  ): Promise<DueMaintenanceSchedule[]>;
  abstract advanceNextDueDate(
    scheduleId: string,
    nextDueDate: string,
  ): Promise<void>;
  abstract list(
    query: ListMaintenanceSchedulesQuery,
  ): Promise<PaginatedMaintenanceSchedulesResponseDto>;
  abstract findById(id: string): Promise<MaintenanceScheduleDto | null>;
  abstract findAssetForSchedule(
    assetId: string,
  ): Promise<ScheduleAssetRef | null>;
  abstract create(
    input: CreateMaintenanceScheduleInput,
  ): Promise<MaintenanceScheduleDto>;
  abstract update(
    id: string,
    input: UpdateMaintenanceScheduleInput,
  ): Promise<MaintenanceScheduleDto | null>;
  abstract softDeactivate(id: string): Promise<MaintenanceScheduleDto | null>;
}
