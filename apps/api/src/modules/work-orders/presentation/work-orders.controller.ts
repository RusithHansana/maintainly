import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  assignWorkOrderRequestSchema,
  cancelWorkOrderRequestSchema,
  completeWorkOrderRequestSchema,
  createWorkOrderRequestSchema,
  holdWorkOrderRequestSchema,
  listWorkOrdersQuerySchema,
  rejectWorkOrderRequestSchema,
  resumeWorkOrderRequestSchema,
  startWorkOrderRequestSchema,
  toggleChecklistItemRequestSchema,
  verifyWorkOrderRequestSchema,
  type AssignWorkOrderRequest,
  type CancelWorkOrderRequest,
  type CompleteWorkOrderRequest,
  type CreateWorkOrderRequest,
  type HoldWorkOrderRequest,
  type ListWorkOrdersQuery,
  type RejectWorkOrderRequest,
  type ResumeWorkOrderRequest,
  type StartWorkOrderRequest,
  type ToggleChecklistItemRequest,
  type VerifyWorkOrderRequest,
} from '@maintainly/contracts';
import { Role } from '@maintainly/contracts/enums';
import { z } from 'zod';
import { Roles } from '../../../shared/presentation/roles.decorator';
import type { WorkOrderActor } from '../domain/work-order.aggregate';
import { AssignWorkOrderUseCase } from '../application/use-cases/assign-work-order.use-case';
import { CancelWorkOrderUseCase } from '../application/use-cases/cancel-work-order.use-case';
import { CompleteWorkOrderUseCase } from '../application/use-cases/complete-work-order.use-case';
import { CreateWorkOrderUseCase } from '../application/use-cases/create-work-order.use-case';
import { GetWorkOrderUseCase } from '../application/use-cases/get-work-order.use-case';
import { HoldWorkOrderUseCase } from '../application/use-cases/hold-work-order.use-case';
import { ListAssignableTechniciansUseCase } from '../application/use-cases/list-assignable-technicians.use-case';
import { ListWorkOrdersUseCase } from '../application/use-cases/list-work-orders.use-case';
import { RejectWorkOrderUseCase } from '../application/use-cases/reject-work-order.use-case';
import { ResumeWorkOrderUseCase } from '../application/use-cases/resume-work-order.use-case';
import { StartWorkOrderUseCase } from '../application/use-cases/start-work-order.use-case';
import { ToggleChecklistItemUseCase } from '../application/use-cases/toggle-checklist-item.use-case';
import { VerifyWorkOrderUseCase } from '../application/use-cases/verify-work-order.use-case';

const workOrderIdSchema = z.uuid();
const checklistItemIdSchema = z.uuid();

@Controller('work-orders')
export class WorkOrdersController {
  constructor(
    private readonly createWorkOrderUseCase: CreateWorkOrderUseCase,
    private readonly listWorkOrdersUseCase: ListWorkOrdersUseCase,
    private readonly getWorkOrderUseCase: GetWorkOrderUseCase,
    private readonly assignWorkOrderUseCase: AssignWorkOrderUseCase,
    private readonly cancelWorkOrderUseCase: CancelWorkOrderUseCase,
    private readonly startWorkOrderUseCase: StartWorkOrderUseCase,
    private readonly holdWorkOrderUseCase: HoldWorkOrderUseCase,
    private readonly resumeWorkOrderUseCase: ResumeWorkOrderUseCase,
    private readonly toggleChecklistItemUseCase: ToggleChecklistItemUseCase,
    private readonly completeWorkOrderUseCase: CompleteWorkOrderUseCase,
    private readonly verifyWorkOrderUseCase: VerifyWorkOrderUseCase,
    private readonly rejectWorkOrderUseCase: RejectWorkOrderUseCase,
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

  @Roles(Role.TECHNICIAN)
  @Post(':id/start')
  @HttpCode(HttpStatus.OK)
  start(
    @Req() req: { user: WorkOrderActor },
    @Param('id', { schema: workOrderIdSchema }) id: string,
    @Body({ schema: startWorkOrderRequestSchema }) body: StartWorkOrderRequest,
  ) {
    return this.startWorkOrderUseCase.execute({
      id,
      actor: req.user,
      ...body,
    });
  }

  @Roles(Role.TECHNICIAN, Role.MANAGER, Role.ADMIN)
  @Post(':id/hold')
  @HttpCode(HttpStatus.OK)
  hold(
    @Req() req: { user: WorkOrderActor },
    @Param('id', { schema: workOrderIdSchema }) id: string,
    @Body({ schema: holdWorkOrderRequestSchema }) body: HoldWorkOrderRequest,
  ) {
    return this.holdWorkOrderUseCase.execute({
      id,
      actor: req.user,
      ...body,
    });
  }

  @Roles(Role.TECHNICIAN, Role.MANAGER, Role.ADMIN)
  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  resume(
    @Req() req: { user: WorkOrderActor },
    @Param('id', { schema: workOrderIdSchema }) id: string,
    @Body({ schema: resumeWorkOrderRequestSchema }) body: ResumeWorkOrderRequest,
  ) {
    return this.resumeWorkOrderUseCase.execute({
      id,
      actor: req.user,
      ...body,
    });
  }

  @Roles(Role.TECHNICIAN, Role.MANAGER, Role.ADMIN)
  @Patch(':id/checklist/:itemId')
  toggleChecklistItem(
    @Req() req: { user: WorkOrderActor },
    @Param('id', { schema: workOrderIdSchema }) id: string,
    @Param('itemId', { schema: checklistItemIdSchema }) itemId: string,
    @Body({ schema: toggleChecklistItemRequestSchema })
    body: ToggleChecklistItemRequest,
  ) {
    return this.toggleChecklistItemUseCase.execute({
      workOrderId: id,
      itemId,
      actor: req.user,
      done: body.done,
    });
  }

  @Roles(Role.TECHNICIAN)
  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  complete(
    @Req() req: { user: WorkOrderActor },
    @Param('id', { schema: workOrderIdSchema }) id: string,
    @Body({ schema: completeWorkOrderRequestSchema })
    body: CompleteWorkOrderRequest,
  ) {
    return this.completeWorkOrderUseCase.execute({
      id,
      actor: req.user,
      ...body,
    });
  }

  @Roles(Role.MANAGER, Role.ADMIN)
  @Post(':id/verify')
  @HttpCode(HttpStatus.OK)
  verify(
    @Req() req: { user: WorkOrderActor },
    @Param('id', { schema: workOrderIdSchema }) id: string,
    @Body({ schema: verifyWorkOrderRequestSchema }) body: VerifyWorkOrderRequest,
  ) {
    return this.verifyWorkOrderUseCase.execute({
      id,
      actor: req.user,
      ...body,
    });
  }

  @Roles(Role.MANAGER, Role.ADMIN)
  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  reject(
    @Req() req: { user: WorkOrderActor },
    @Param('id', { schema: workOrderIdSchema }) id: string,
    @Body({ schema: rejectWorkOrderRequestSchema }) body: RejectWorkOrderRequest,
  ) {
    return this.rejectWorkOrderUseCase.execute({
      id,
      actor: req.user,
      ...body,
    });
  }
}
