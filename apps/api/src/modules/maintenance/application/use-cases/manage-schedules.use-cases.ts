import { Injectable } from '@nestjs/common';
import type {
  CreateMaintenanceScheduleInput,
  ListMaintenanceSchedulesQuery,
  MaintenanceScheduleDto,
  PaginatedMaintenanceSchedulesResponseDto,
  UpdateMaintenanceScheduleInput,
} from '@maintainly/contracts';
import { AssetStatus } from '@maintainly/contracts/enums';
import {
  AssetNotFoundError,
  AssetRetiredError,
  ScheduleNotFoundError,
} from '../errors';
import { MaintenanceScheduleRepository } from '../ports/maintenance-schedule.repository';

@Injectable()
export class ListSchedulesUseCase {
  constructor(private readonly schedules: MaintenanceScheduleRepository) {}

  execute(
    query: ListMaintenanceSchedulesQuery,
  ): Promise<PaginatedMaintenanceSchedulesResponseDto> {
    return this.schedules.list(query);
  }
}

@Injectable()
export class GetScheduleUseCase {
  constructor(private readonly schedules: MaintenanceScheduleRepository) {}

  async execute(id: string): Promise<MaintenanceScheduleDto> {
    const schedule = await this.schedules.findById(id);
    if (!schedule) {
      throw new ScheduleNotFoundError(id);
    }
    return schedule;
  }
}

@Injectable()
export class CreateScheduleUseCase {
  constructor(private readonly schedules: MaintenanceScheduleRepository) {}

  async execute(
    input: CreateMaintenanceScheduleInput,
  ): Promise<MaintenanceScheduleDto> {
    const asset = await this.schedules.findAssetForSchedule(input.assetId);
    if (!asset) {
      throw new AssetNotFoundError(input.assetId);
    }
    if (asset.status === AssetStatus.RETIRED) {
      throw new AssetRetiredError();
    }
    return this.schedules.create(input);
  }
}

@Injectable()
export class UpdateScheduleUseCase {
  constructor(private readonly schedules: MaintenanceScheduleRepository) {}

  async execute(
    id: string,
    input: UpdateMaintenanceScheduleInput,
  ): Promise<MaintenanceScheduleDto> {
    const updated = await this.schedules.update(id, input);
    if (!updated) {
      throw new ScheduleNotFoundError(id);
    }
    return updated;
  }
}

@Injectable()
export class DeactivateScheduleUseCase {
  constructor(private readonly schedules: MaintenanceScheduleRepository) {}

  async execute(id: string): Promise<MaintenanceScheduleDto> {
    const updated = await this.schedules.softDeactivate(id);
    if (!updated) {
      throw new ScheduleNotFoundError(id);
    }
    return updated;
  }
}
