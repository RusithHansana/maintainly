import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  createMaintenanceScheduleSchema,
  listMaintenanceSchedulesQuerySchema,
  updateMaintenanceScheduleSchema,
  type CreateMaintenanceScheduleInput,
  type ListMaintenanceSchedulesQuery,
  type UpdateMaintenanceScheduleInput,
} from '@maintainly/contracts';
import { Role } from '@maintainly/contracts/enums';
import { z } from 'zod';
import { Roles } from '../../../shared/presentation/roles.decorator';
import {
  CreateScheduleUseCase,
  DeactivateScheduleUseCase,
  GetScheduleUseCase,
  ListSchedulesUseCase,
  UpdateScheduleUseCase,
} from '../application/use-cases/manage-schedules.use-cases';
import { RunPreventiveGenerationUseCase } from '../application/use-cases/run-preventive-generation.use-case';

const scheduleIdSchema = z.uuid();

@Controller('maintenance/schedules')
export class MaintenanceController {
  constructor(
    private readonly listSchedules: ListSchedulesUseCase,
    private readonly getSchedule: GetScheduleUseCase,
    private readonly createSchedule: CreateScheduleUseCase,
    private readonly updateSchedule: UpdateScheduleUseCase,
    private readonly deactivateSchedule: DeactivateScheduleUseCase,
    private readonly runGeneration: RunPreventiveGenerationUseCase,
  ) {}

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get()
  list(
    @Query({ schema: listMaintenanceSchedulesQuerySchema })
    query: ListMaintenanceSchedulesQuery,
  ) {
    return this.listSchedules.execute(query);
  }

  @Roles(Role.ADMIN)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body({ schema: createMaintenanceScheduleSchema })
    body: CreateMaintenanceScheduleInput,
  ) {
    return this.createSchedule.execute(body);
  }

  // Register static `run` route before `:id` so Nest never treats "run" as a UUID.
  @Roles(Role.ADMIN)
  @Post('run')
  @HttpCode(HttpStatus.OK)
  run() {
    return this.runGeneration.execute();
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get(':id')
  getById(@Param('id', { schema: scheduleIdSchema }) id: string) {
    return this.getSchedule.execute(id);
  }

  @Roles(Role.ADMIN)
  @Patch(':id')
  update(
    @Param('id', { schema: scheduleIdSchema }) id: string,
    @Body({ schema: updateMaintenanceScheduleSchema })
    body: UpdateMaintenanceScheduleInput,
  ) {
    return this.updateSchedule.execute(id, body);
  }

  @Roles(Role.ADMIN)
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  deactivate(@Param('id', { schema: scheduleIdSchema }) id: string) {
    return this.deactivateSchedule.execute(id);
  }
}
