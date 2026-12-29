export const Role = {
    REQUESTER: 'REQUESTER',
    MANAGER: 'MANAGER',
    TECHNICIAN: 'TECHNICIAN',
    ADMIN: 'ADMIN',
} as const;
export type Role = (typeof Role)[keyof typeof Role];

export const LocationType = {
    SITE: 'SITE',
    BUILDING: 'BUILDING',
    FLOOR: 'FLOOR',
    ROOM: 'ROOM',
} as const;
export type LocationType = (typeof LocationType)[keyof typeof LocationType];

export const AssetStatus = {
    ACTIVE: 'ACTIVE',
    UNDER_MAINTENANCE: 'UNDER_MAINTENANCE',
    OUT_OF_SERVICE: 'OUT_OF_SERVICE',
    RETIRED: 'RETIRED',
} as const;
export type AssetStatus = (typeof AssetStatus)[keyof typeof AssetStatus];

export const Priority = {
    CRITICAL: 'CRITICAL',
    HIGH: 'HIGH',
    MEDIUM: 'MEDIUM',
    LOW: 'LOW',
} as const;
export type Priority = (typeof Priority)[keyof typeof Priority];

export const WorkOrderStatus = {
    NEW: 'NEW',
    ASSIGNED: 'ASSIGNED',
    IN_PROGRESS: 'IN_PROGRESS',
    ON_HOLD: 'ON_HOLD',
    COMPLETED: 'COMPLETED',
    VERIFIED: 'VERIFIED',
    CANCELLED: 'CANCELLED',
} as const;
export type WorkOrderStatus = (typeof WorkOrderStatus)[keyof typeof WorkOrderStatus];

export const WorkOrderSource = {
    REQUEST: 'REQUEST',
    PREVENTIVE: 'PREVENTIVE',
} as const;
export type WorkOrderSource = (typeof WorkOrderSource)[keyof typeof WorkOrderSource];

export const CalendarKind = {
    BUSINESS_HOURS: 'BUSINESS_HOURS',
    ALWAYS_ON: 'ALWAYS_ON',
} as const;
export type CalendarKind = (typeof CalendarKind)[keyof typeof CalendarKind];

export const IntervalUnit = {
    DAY: 'DAY',
    MONTH: 'MONTH',
} as const;
export type IntervalUnit = (typeof IntervalUnit)[keyof typeof IntervalUnit];

export const NotificationType = {
    WORK_ORDER_ASSIGNED: 'WORK_ORDER_ASSIGNED',
    STATUS_CHANGED: 'STATUS_CHANGED',
    SLA_AT_RISK: 'SLA_AT_RISK',
    SLA_BREACHED: 'SLA_BREACHED',
} as const;
export type NotificationType = (typeof NotificationType)[keyof typeof NotificationType];

export const SlaStatus = {
    ON_TRACK: 'ON_TRACK',
    AT_RISK: 'AT_RISK',
    BREACHED: 'BREACHED',
    ON_HOLD: 'ON_HOLD',
    MET: 'MET',
    CANCELLED: 'CANCELLED',
} as const;
export type SlaStatus = (typeof SlaStatus)[keyof typeof SlaStatus];