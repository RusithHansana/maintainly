import { z } from 'zod';
import { CalendarKind, Priority, SlaStatus } from './enums';

export const slaStatusSchema = z.enum(SlaStatus);

const slaPolicyFields = {
  responseMinutes: z.number().int().positive('Response target must be greater than 0'),
  resolutionMinutes: z.number().int().positive('Resolution target must be greater than 0'),
  calendar: z.enum(CalendarKind),
  atRiskThresholdPercent: z.number().int().min(1).max(99),
};

export const slaPolicySchema = z
  .object({
    priority: z.enum(Priority),
    ...slaPolicyFields,
  })
  .refine((data) => data.resolutionMinutes >= data.responseMinutes, {
    message: 'Resolution target must be greater than or equal to response target',
    path: ['resolutionMinutes'],
  });
export type SlaPolicyDto = z.infer<typeof slaPolicySchema>;

export const updateSlaPolicyRequestSchema = z
  .object(slaPolicyFields)
  .refine((data) => data.resolutionMinutes >= data.responseMinutes, {
    message: 'Resolution target must be greater than or equal to response target',
    path: ['resolutionMinutes'],
  });
export type UpdateSlaPolicyRequest = z.infer<typeof updateSlaPolicyRequestSchema>;

const businessCalendarFields = {
  workingDays: z
    .array(z.number().int().min(1).max(7))
    .min(1, 'At least one working day is required')
    .refine((days) => new Set(days).size === days.length, {
      message: 'Working days must be unique',
    }),
  startMinute: z.number().int().min(0).max(1439),
  endMinute: z.number().int().min(1).max(1440),
  timeZone: z.string().trim().min(1, 'Time zone is required'),
};

export const businessCalendarSettingSchema = z
  .object({
    ...businessCalendarFields,
    updatedAt: z.string(),
  })
  .refine((data) => data.endMinute > data.startMinute, {
    message: 'End time must be after start time',
    path: ['endMinute'],
  });
export type BusinessCalendarSettingDto = z.infer<typeof businessCalendarSettingSchema>;

export const updateBusinessCalendarRequestSchema = z
  .object(businessCalendarFields)
  .refine((data) => data.endMinute > data.startMinute, {
    message: 'End time must be after start time',
    path: ['endMinute'],
  });
export type UpdateBusinessCalendarRequest = z.infer<
  typeof updateBusinessCalendarRequestSchema
>;

export const slaEventKindSchema = z.enum(['RESPONSE', 'RESOLUTION']);
export type SlaEventKind = z.infer<typeof slaEventKindSchema>;

const slaAlertEventBaseSchema = z.object({
  workOrderId: z.uuid(),
  number: z.number().int(),
  kind: slaEventKindSchema,
  priority: z.enum(Priority),
  dueAt: z.string(),
  assigneeId: z.uuid().nullable(),
  requesterId: z.uuid().nullable(),
  occurredAt: z.string(),
});

export const slaAtRiskEventSchema = slaAlertEventBaseSchema;
export type SlaAtRiskEventPayload = z.infer<typeof slaAtRiskEventSchema>;

export const slaBreachedEventSchema = slaAlertEventBaseSchema;
export type SlaBreachedEventPayload = z.infer<typeof slaBreachedEventSchema>;
