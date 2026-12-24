import { z } from 'zod';
import { Role } from './enums';

export const roleSchema = z.enum(Role);

export const userSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  role: roleSchema,
  active: z.boolean(),
});
export type UserDto = z.infer<typeof userSchema>;

export const createUserRequestSchema = z.object({
  email: z.email(),
  name: z.string().min(1).max(100),
  role: roleSchema,
  password: z.string().min(8).max(128),
});
export type CreateUserRequest = z.infer<typeof createUserRequestSchema>;

export const updateUserRequestSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  role: roleSchema.optional(),
  active: z.boolean().optional(),
});
export type UpdateUserRequest = z.infer<typeof updateUserRequestSchema>;
