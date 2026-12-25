import { z } from 'zod';
import { LocationType } from './enums';

export const locationTypeSchema = z.enum(LocationType);

export const locationSchema = z.object({
  id: z.uuid(),
  parentId: z.uuid().nullable(),
  type: locationTypeSchema,
  name: z.string(),
  code: z.string().nullable(),
});
export type LocationDto = z.infer<typeof locationSchema>;

export interface LocationTreeNodeDto extends LocationDto {
  children: LocationTreeNodeDto[];
}

export const locationTreeNodeSchema: z.ZodType<LocationTreeNodeDto> = z.lazy(() =>
  locationSchema.extend({
    children: z.array(locationTreeNodeSchema),
  }),
);

export const createLocationRequestSchema = z.object({
  parentId: z.uuid().nullable().optional(),
  type: locationTypeSchema,
  name: z.string().trim().min(1, 'Name is required').max(120),
  code: z.string().trim().min(1).max(50).nullable().optional(),
});
export type CreateLocationRequest = z.infer<typeof createLocationRequestSchema>;

export const updateLocationRequestSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120).optional(),
  code: z.string().trim().min(1).max(50).nullable().optional(),
});
export type UpdateLocationRequest = z.infer<typeof updateLocationRequestSchema>;
