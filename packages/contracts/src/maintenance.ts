import { z } from 'zod';
import { assetStatusSchema } from './assets';
import { IntervalUnit } from './enums';
import { prioritySchema } from './work-orders';

export const intervalUnitSchema = z.enum(IntervalUnit);

export const isoDateStringSchema = z.iso.date(
  'Date must be a valid YYYY-MM-DD calendar date',
);

export const checklistTemplateItemSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, 'Checklist item label is required')
    .max(200, 'Checklist item label must be 200 characters or fewer'),
  required: z.boolean().default(true),
});
export type ChecklistTemplateItem = z.infer<typeof checklistTemplateItemSchema>;

export const createMaintenanceScheduleSchema = z.object({
  assetId: z.uuid('Select an asset'),
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().trim().max(4000).nullable().optional(),
  priority: prioritySchema,
  intervalValue: z.number().int().min(1, 'Interval must be at least 1'),
  intervalUnit: intervalUnitSchema,
  leadTimeDays: z.number().int().min(0).max(365).default(7),
  nextDueDate: isoDateStringSchema,
  checklistTemplate: z.array(checklistTemplateItemSchema).default([]),
  active: z.boolean().default(true),
});
export type CreateMaintenanceScheduleInput = z.infer<
  typeof createMaintenanceScheduleSchema
>;

export const updateMaintenanceScheduleSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  priority: prioritySchema.optional(),
  intervalValue: z.number().int().min(1, 'Interval must be at least 1').optional(),
  intervalUnit: intervalUnitSchema.optional(),
  leadTimeDays: z.number().int().min(0).max(365).optional(),
  nextDueDate: isoDateStringSchema.optional(),
  checklistTemplate: z.array(checklistTemplateItemSchema).optional(),
  active: z.boolean().optional(),
});
export type UpdateMaintenanceScheduleInput = z.infer<
  typeof updateMaintenanceScheduleSchema
>;

export const maintenanceScheduleDtoSchema = z.object({
  id: z.uuid(),
  assetId: z.uuid(),
  assetName: z.string(),
  assetStatus: assetStatusSchema,
  locationId: z.uuid(),
  locationName: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  priority: prioritySchema,
  intervalValue: z.number().int(),
  intervalUnit: intervalUnitSchema,
  leadTimeDays: z.number().int(),
  nextDueDate: isoDateStringSchema,
  checklistTemplate: z.array(checklistTemplateItemSchema),
  active: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MaintenanceScheduleDto = z.infer<
  typeof maintenanceScheduleDtoSchema
>;

export const listMaintenanceSchedulesQuerySchema = z.object({
  assetId: z.uuid().optional(),
  active: z
    .preprocess((val) => {
      if (val === 'true') return true;
      if (val === 'false') return false;
      return val;
    }, z.boolean())
    .optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListMaintenanceSchedulesQuery = z.infer<
  typeof listMaintenanceSchedulesQuerySchema
>;

export const paginatedMaintenanceSchedulesResponseSchema = z.object({
  items: z.array(maintenanceScheduleDtoSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type PaginatedMaintenanceSchedulesResponseDto = z.infer<
  typeof paginatedMaintenanceSchedulesResponseSchema
>;

export const runPreventiveGenerationResultSchema = z.object({
  runAt: z.string(),
  businessDate: isoDateStringSchema,
  evaluated: z.number().int().min(0),
  created: z.number().int().min(0),
  skippedExisting: z.number().int().min(0),
  skippedRetired: z.number().int().min(0),
  errors: z.number().int().min(0),
});
export type RunPreventiveGenerationResultDto = z.infer<
  typeof runPreventiveGenerationResultSchema
>;
