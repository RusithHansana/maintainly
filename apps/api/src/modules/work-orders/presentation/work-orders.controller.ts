import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  assignWorkOrderRequestSchema,
  cancelWorkOrderRequestSchema,
  createWorkOrderRequestSchema,
  listWorkOrdersQuerySchema,
  type AssignWorkOrderRequest,
  type CancelWorkOrderRequest,
  type CreateWorkOrderRequest,
  type ListWorkOrdersQuery,
} from '@maintainly/contracts';
import { Role } from '@maintainly/contracts/enums';
import { z } from 'zod';
import { Roles } from '../../../shared/presentation/roles.decorator';
import type { WorkOrderActor } from '../domain/work-order.aggregate';
import { AssignWorkOrderUseCase } from '../application/use-cases/assign-work-order.use-case';
import { CancelWorkOrderUseCase } from '../application/use-cases/cancel-work-order.use-case';
import { CreateWorkOrderUseCase } from '../application/use-cases/create-work-order.use-case';
import { GetWorkOrderUseCase } from '../application/use-cases/get-work-order.use-case';
import { ListAssignableTechniciansUseCase } from '../application/use-cases/list-assignable-technicians.use-case';
import { ListWorkOrdersUseCase } from '../application/use-cases/list-work-orders.use-case';

const workOrderIdSchema = z.uuid();

@Controller('work-orders')
export class WorkOrdersController {
  constructor(
    private readonly createWorkOrderUseCase: CreateWorkOrderUseCase,
    private readonly listWorkOrdersUseCase: ListWorkOrdersUseCase,
    private readonly getWorkOrderUseCase: GetWorkOrderUseCase,
    private readonly assignWorkOrderUseCase: AssignWorkOrderUseCase,
    private readonly cancelWorkOrderUseCase: CancelWorkOrderUseCase,
    private readonly listAssignableTechniciansUseCase: ListAssignableTechniciansUseCase,
  ) {}

  @Roles(Role.REQUESTER, Role.MANAGER, Role.ADMIN)
  @Post()
  create(
    @Req() req: { user: WorkOrderActor },
    @Body({ schema: createWorkOrderRequestSchema }) body: CreateWorkOrderRequest,
  ) {
    return this.createWorkOrderUseCase.execute({
      actor: req.user,
      ...body,
    });
  }

  @Get()
  list(
    @Req() req: { user: WorkOrderActor },
    @Query({ schema: listWorkOrdersQuerySchema }) query: ListWorkOrdersQuery,
  ) {
    return this.listWorkOrdersUseCase.execute(req.user, query);
  }

  @Roles(Role.MANAGER, Role.ADMIN)
  @Get('technicians')
  listTechnicians() {
    return this.listAssignableTechniciansUseCase.execute();
  }

  @Get(':id')
  getById(
    @Req() req: { user: WorkOrderActor },
    @Param('id', { schema: workOrderIdSchema }) id: string,
  ) {
    return this.getWorkOrderUseCase.execute(req.user, id);
  }

  @Roles(Role.MANAGER, Role.ADMIN)
  @Post(':id/assign')
  @HttpCode(HttpStatus.OK)
  assign(
    @Req() req: { user: WorkOrderActor },
    @Param('id', { schema: workOrderIdSchema }) id: string,
    @Body({ schema: assignWorkOrderRequestSchema }) body: AssignWorkOrderRequest,
  ) {
    return this.assignWorkOrderUseCase.execute({
      id,
      actor: req.user,
      ...body,
    });
  }

  @Roles(Role.REQUESTER, Role.MANAGER, Role.ADMIN)
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(
    @Req() req: { user: WorkOrderActor },
    @Param('id', { schema: workOrderIdSchema }) id: string,
    @Body({ schema: cancelWorkOrderRequestSchema }) body: CancelWorkOrderRequest,
  ) {
    return this.cancelWorkOrderUseCase.execute({
      id,
      actor: req.user,
      ...body,
    });
  }
}
