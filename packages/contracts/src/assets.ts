import { z } from 'zod';
import { AssetStatus } from './enums';
import { locationTypeSchema } from './locations';

export const assetStatusSchema = z.enum(AssetStatus);

export const assetTypeSchema = z.object({
  id: z.uuid(),
  name: z.string(),
});
export type AssetTypeDto = z.infer<typeof assetTypeSchema>;

export const createAssetTypeRequestSchema = z.object({
  name: z.string().trim().min(1, 'Asset type name is required').max(100),
});
export type CreateAssetTypeRequest = z.infer<typeof createAssetTypeRequestSchema>;

export const categorySchema = z.object({
  id: z.uuid(),
  name: z.string(),
});
export type CategoryDto = z.infer<typeof categorySchema>;

export const createCategoryRequestSchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(100),
});
export type CreateCategoryRequest = z.infer<typeof createCategoryRequestSchema>;

export const assetSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  assetTypeId: z.uuid(),
  assetTypeName: z.string(),
  locationId: z.uuid(),
  locationName: z.string(),
  locationType: locationTypeSchema,
  serialNumber: z.string().nullable(),
  installDate: z.string().nullable(),
  status: assetStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AssetDto = z.infer<typeof assetSchema>;

export const listAssetsQuerySchema = z.object({
  locationId: z.uuid().optional(),
  status: assetStatusSchema.optional(),
  search: z.string().trim().max(120).optional(),
});
export type ListAssetsQuery = z.infer<typeof listAssetsQuerySchema>;

const installDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format')
  .nullable()
  .optional();

export const createAssetRequestSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  assetTypeId: z.uuid('Select an asset type'),
  locationId: z.uuid('Select a location'),
  serialNumber: z.string().trim().min(1).max(100).nullable().optional(),
  installDate: installDateSchema,
  status: assetStatusSchema.optional(),
});
export type CreateAssetRequest = z.infer<typeof createAssetRequestSchema>;

export const updateAssetRequestSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120).optional(),
  assetTypeId: z.uuid().optional(),
  locationId: z.uuid().optional(),
  serialNumber: z.string().trim().min(1).max(100).nullable().optional(),
  installDate: installDateSchema,
  status: assetStatusSchema.optional(),
});
export type UpdateAssetRequest = z.infer<typeof updateAssetRequestSchema>;
