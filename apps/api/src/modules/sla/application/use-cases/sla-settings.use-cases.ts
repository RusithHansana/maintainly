import { Injectable } from '@nestjs/common';
import type {
  BusinessCalendarSettingDto,
  SlaPolicyDto,
  UpdateBusinessCalendarRequest,
  UpdateSlaPolicyRequest,
} from '@maintainly/contracts';
import type { Priority } from '@maintainly/contracts/enums';
import { IANAZone } from 'luxon';
import { NotFoundError, ValidationError } from '../../../../shared/domain/errors';
import {
  SlaConfigRepository,
  type BusinessCalendarRecord,
  type SlaPolicyRecord,
} from '../ports/sla-config.repository';

function toPolicyDto(record: SlaPolicyRecord): SlaPolicyDto {
  return {
    priority: record.priority,
    responseMinutes: record.responseMinutes,
    resolutionMinutes: record.resolutionMinutes,
    calendar: record.calendar,
    atRiskThresholdPercent: record.atRiskThresholdPercent,
  };
}

function toCalendarDto(record: BusinessCalendarRecord): BusinessCalendarSettingDto {
  return {
    workingDays: [...record.workingDays].sort((a, b) => a - b),
    startMinute: record.startMinute,
    endMinute: record.endMinute,
    timeZone: record.timeZone,
    updatedAt: record.updatedAt.toISOString(),
  };
}

@Injectable()
export class ListSlaPoliciesUseCase {
  constructor(private readonly slaConfig: SlaConfigRepository) {}

  async execute(): Promise<SlaPolicyDto[]> {
    const policies = await this.slaConfig.findAllPolicies();
    return policies.map(toPolicyDto);
  }
}

@Injectable()
export class UpdateSlaPolicyUseCase {
  constructor(private readonly slaConfig: SlaConfigRepository) {}

  async execute(
    priority: Priority,
    input: UpdateSlaPolicyRequest,
  ): Promise<SlaPolicyDto> {
    if (input.resolutionMinutes < input.responseMinutes) {
      throw new ValidationError(
        'Resolution target must be at least the response target.',
        'INVALID_SLA_POLICY',
      );
    }

    const updated = await this.slaConfig.upsertPolicy({
      priority,
      responseMinutes: input.responseMinutes,
      resolutionMinutes: input.resolutionMinutes,
      calendar: input.calendar,
      atRiskThresholdPercent: input.atRiskThresholdPercent,
    });
    return toPolicyDto(updated);
  }
}

@Injectable()
export class GetBusinessCalendarUseCase {
  constructor(private readonly slaConfig: SlaConfigRepository) {}

  async execute(): Promise<BusinessCalendarSettingDto> {
    const calendar = await this.slaConfig.findCalendar();
    if (!calendar) {
      throw new NotFoundError(
        'Business calendar setting is not configured.',
        'BUSINESS_CALENDAR_NOT_FOUND',
      );
    }
    return toCalendarDto(calendar);
  }
}

@Injectable()
export class UpdateBusinessCalendarUseCase {
  constructor(private readonly slaConfig: SlaConfigRepository) {}

  async execute(
    input: UpdateBusinessCalendarRequest,
  ): Promise<BusinessCalendarSettingDto> {
    if (!IANAZone.isValidZone(input.timeZone)) {
      throw new ValidationError(
        'Enter a valid IANA timezone.',
        'INVALID_TIME_ZONE',
      );
    }
    if (input.endMinute <= input.startMinute) {
      throw new ValidationError(
        'End time must be after start time.',
        'INVALID_BUSINESS_HOURS',
      );
    }
    if (input.workingDays.length === 0) {
      throw new ValidationError(
        'Select at least one working day.',
        'INVALID_WORKING_DAYS',
      );
    }

    const updated = await this.slaConfig.upsertCalendar({
      workingDays: [...input.workingDays].sort((a, b) => a - b),
      startMinute: input.startMinute,
      endMinute: input.endMinute,
      timeZone: input.timeZone,
    });
    return toCalendarDto(updated);
  }
}
