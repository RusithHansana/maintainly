'use client';

import type { SlaSnapshotDto } from '@maintainly/contracts';
import {
  Priority,
  SlaStatus,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';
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

export function formatSlaDuration(minutes: number): string {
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

export type SlaBadgeTone = 'track' | 'risk' | 'breach' | 'hold';

const SLA_URGENCY_RANK: Record<SlaStatus, number> = {
  [SlaStatus.CANCELLED]: 0,
  [SlaStatus.ON_HOLD]: 0,
  [SlaStatus.MET]: 0,
  [SlaStatus.ON_TRACK]: 1,
  [SlaStatus.AT_RISK]: 2,
  [SlaStatus.BREACHED]: 3,
};

export function computeSlaBadge(
  status: WorkOrderStatus,
  sla: SlaSnapshotDto,
): { label: string; tone: SlaBadgeTone } {
  if (status === WorkOrderStatus.ON_HOLD) {
    return { label: 'On Hold · Paused', tone: 'hold' };
  }
  if (status === WorkOrderStatus.CANCELLED) {
    return { label: 'Cancelled', tone: 'hold' };
  }

  if (!sla.status) {
    return { label: 'Pending', tone: 'hold' };
  }

  if (status === WorkOrderStatus.VERIFIED || status === WorkOrderStatus.COMPLETED) {
    if (sla.status === SlaStatus.MET) {
      return { label: 'Met', tone: 'track' };
    }
    if (sla.status === SlaStatus.BREACHED) {
      return { label: 'Breached', tone: 'breach' };
    }
    return { label: 'Pending', tone: 'hold' };
  }

  if (
    (status === WorkOrderStatus.NEW || status === WorkOrderStatus.ASSIGNED) &&
    sla.responseStatus &&
    (sla.responseStatus === SlaStatus.BREACHED ||
      sla.responseStatus === SlaStatus.AT_RISK) &&
    SLA_URGENCY_RANK[sla.responseStatus] > SLA_URGENCY_RANK[sla.status]
  ) {
    return sla.responseStatus === SlaStatus.BREACHED
      ? { label: 'Response · Breached', tone: 'breach' }
      : { label: 'Response · At Risk', tone: 'risk' };
  }

  const remainingSuffix =
    typeof sla.remainingWorkingMinutes === 'number'
      ? ` · ${formatSlaDuration(sla.remainingWorkingMinutes)}`
      : '';

  switch (sla.status) {
    case SlaStatus.BREACHED:
      return { label: `Breached${remainingSuffix}`, tone: 'breach' };
    case SlaStatus.AT_RISK:
      return { label: `At Risk${remainingSuffix}`, tone: 'risk' };
    case SlaStatus.ON_TRACK:
      return { label: `On Track${remainingSuffix}`, tone: 'track' };
    case SlaStatus.ON_HOLD:
      return { label: 'On Hold · Paused', tone: 'hold' };
    case SlaStatus.CANCELLED:
      return { label: 'Cancelled', tone: 'hold' };
    case SlaStatus.MET:
      return { label: 'Met', tone: 'track' };
    default:
      return { label: 'Pending', tone: 'hold' };
  }
}

export const SLA_TONE_STYLE = {
  track: 'bg-sla-track-bg text-sla-track-text border-sla-track-border',
  risk: 'bg-sla-risk-bg text-sla-risk-text border-sla-risk-border',
  breach: 'bg-sla-breach-bg text-sla-breach-text border-sla-breach-border',
  hold: 'bg-hold-bg text-hold-text border-hold-border',
} as const;

export function SlaPill({
  status,
  sla,
  className,
}: {
  status: WorkOrderStatus;
  sla: SlaSnapshotDto;
  nowMs?: number;
  className?: string;
}) {
  const { label, tone } = computeSlaBadge(status, sla);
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

export function PreventivePill({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border border-sla-track-border bg-sla-track-bg px-2 py-0.5 text-[11px] font-semibold text-sla-track-text whitespace-nowrap',
        className,
      )}
    >
      Preventive
    </span>
  );
}

export function SlaClockBadge({
  status,
  label,
  className,
}: {
  status?: SlaStatus;
  label?: string;
  className?: string;
}) {
  const resolved: { text: string; tone: SlaBadgeTone } = (() => {
    switch (status) {
      case SlaStatus.ON_TRACK:
        return { text: label ?? 'On Track', tone: 'track' };
      case SlaStatus.AT_RISK:
        return { text: label ?? 'At Risk', tone: 'risk' };
      case SlaStatus.BREACHED:
        return { text: label ?? 'Breached', tone: 'breach' };
      case SlaStatus.ON_HOLD:
        return { text: label ?? 'On Hold · Paused', tone: 'hold' };
      case SlaStatus.MET:
        return { text: label ?? 'Met', tone: 'track' };
      case SlaStatus.CANCELLED:
        return { text: label ?? 'Cancelled', tone: 'hold' };
      default:
        return { text: label ?? 'Pending', tone: 'hold' };
    }
  })();

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap tabular-nums',
        SLA_TONE_STYLE[resolved.tone],
        className,
      )}
    >
      {resolved.text}
    </span>
  );
}
