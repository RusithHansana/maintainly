import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import {
  prioritySchema,
  updateBusinessCalendarRequestSchema,
  updateSlaPolicyRequestSchema,
  type UpdateBusinessCalendarRequest,
  type UpdateSlaPolicyRequest,
} from '@maintainly/contracts';
import { Role, type Priority } from '@maintainly/contracts/enums';
import { Roles } from '../../../shared/presentation/roles.decorator';
import {
  GetBusinessCalendarUseCase,
  ListSlaPoliciesUseCase,
  UpdateBusinessCalendarUseCase,
  UpdateSlaPolicyUseCase,
} from '../application/use-cases/sla-settings.use-cases';

@Controller('sla')
export class SlaController {
  constructor(
    private readonly listPoliciesUseCase: ListSlaPoliciesUseCase,
    private readonly updatePolicyUseCase: UpdateSlaPolicyUseCase,
    private readonly getCalendarUseCase: GetBusinessCalendarUseCase,
    private readonly updateCalendarUseCase: UpdateBusinessCalendarUseCase,
  ) {}

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('policies')
  listPolicies() {
    return this.listPoliciesUseCase.execute();
  }

  @Roles(Role.ADMIN)
  @Put('policies/:priority')
  updatePolicy(
    @Param('priority', { schema: prioritySchema }) priority: Priority,
    @Body({ schema: updateSlaPolicyRequestSchema }) body: UpdateSlaPolicyRequest,
  ) {
    return this.updatePolicyUseCase.execute(priority, body);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('calendar')
  getCalendar() {
    return this.getCalendarUseCase.execute();
  }

  @Roles(Role.ADMIN)
  @Put('calendar')
  updateCalendar(
    @Body({ schema: updateBusinessCalendarRequestSchema })
    body: UpdateBusinessCalendarRequest,
  ) {
    return this.updateCalendarUseCase.execute(body);
  }
}
