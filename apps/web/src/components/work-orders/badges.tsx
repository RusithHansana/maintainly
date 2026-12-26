'use client';

import type { SlaSnapshotDto } from '@maintainly/contracts';
import { Priority, WorkOrderStatus } from '@maintainly/contracts/enums';
import { cn } from 'cn';

export const STATUS_LABEL: Record<WorkOrderStatus, string> = {
  NEW: 'New',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In Progress',
  ON_HOLD: 'On Hold',
  COMPLETED: 'Completed',
  VERIFIED: 'Verified',
  CANCELLED: 'Cancelled',
};

const STATUS_STYLE: Record<WorkOrderStatus, string> = {
  NEW: 'bg-surface-muted text-text-primary border-border-default',
  ASSIGNED: 'bg-sla-track-bg text-sla-track-text border-sla-track-border',
  IN_PROGRESS: 'bg-sla-track-bg text-sla-track-text border-sla-track-border',
  ON_HOLD: 'bg-hold-bg text-hold-text border-hold-border',
  COMPLETED: 'bg-surface-muted text-text-primary border-border-default',
  VERIFIED: 'bg-sla-track-bg text-sla-track-text border-sla-track-border',
  CANCELLED: 'bg-hold-bg text-text-muted border-border-default',
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  CRITICAL: 'Critical',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
};

const PRIORITY_STYLE: Record<Priority, string> = {
  CRITICAL: 'bg-sla-breach-bg text-sla-breach-text border-sla-breach-border',
  HIGH: 'bg-sla-risk-bg text-sla-risk-text border-sla-risk-border',
  MEDIUM: 'bg-surface-muted text-text-primary border-border-default',
  LOW: 'bg-surface-card text-text-secondary border-border-default',
};

export function StatusPill({
  status,
  className,
}: {
  status: WorkOrderStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        STATUS_STYLE[status],
        className,
      )}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

export function PriorityPill({
  priority,
  className,
}: {
  priority: Priority;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        PRIORITY_STYLE[priority],
        className,
      )}
    >
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

function formatDuration(minutes: number): string {
  const abs = Math.abs(Math.round(minutes));
  const sign = minutes < 0 ? '-' : '';
  if (abs < 60) return `${sign}${abs}m`;
  const hours = Math.floor(abs / 60);
  if (hours < 48) {
    const rem = abs % 60;
    return rem > 0 ? `${sign}${hours}h ${rem}m` : `${sign}${hours}h`;
  }
  const days = Math.floor(hours / 24);
  return `${sign}${days}d`;
}

export function computeSlaBadge(
  status: WorkOrderStatus,
  sla: SlaSnapshotDto,
  nowMs: number,
): { label: string; tone: 'track' | 'risk' | 'breach' | 'hold' } {
  if (status === WorkOrderStatus.ON_HOLD) {
    return { label: 'On Hold · Paused', tone: 'hold' };
  }
  if (status === WorkOrderStatus.CANCELLED) {
    return { label: 'Cancelled', tone: 'hold' };
  }
  if (status === WorkOrderStatus.VERIFIED || status === WorkOrderStatus.COMPLETED) {
    return { label: 'SLA Closed', tone: 'track' };
  }

  const dueMs = new Date(sla.resolutionDueAt).getTime();
  const remainingMinutes = (dueMs - nowMs) / 60_000;
  if (remainingMinutes < 0) {
    return {
      label: `Breached · ${formatDuration(remainingMinutes)}`,
      tone: 'breach',
    };
  }

  const atRiskMinutes =
    sla.resolutionTargetMinutes * (1 - sla.atRiskThresholdPercent / 100);
  if (remainingMinutes <= atRiskMinutes) {
    return {
      label: `At Risk · ${formatDuration(remainingMinutes)}`,
      tone: 'risk',
    };
  }

  return {
    label: `On Track · ${formatDuration(remainingMinutes)}`,
    tone: 'track',
  };
}

const SLA_TONE_STYLE = {
  track: 'bg-sla-track-bg text-sla-track-text border-sla-track-border',
  risk: 'bg-sla-risk-bg text-sla-risk-text border-sla-risk-border',
  breach: 'bg-sla-breach-bg text-sla-breach-text border-sla-breach-border',
  hold: 'bg-hold-bg text-hold-text border-hold-border',
} as const;

export function SlaPill({
  status,
  sla,
  nowMs,
  className,
}: {
  status: WorkOrderStatus;
  sla: SlaSnapshotDto;
  nowMs: number;
  className?: string;
}) {
  const { label, tone } = computeSlaBadge(status, sla, nowMs);
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold whitespace-nowrap tabular-nums',
        SLA_TONE_STYLE[tone],
        className,
      )}
    >
      {label}
    </span>
  );
}
