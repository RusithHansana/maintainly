'use client';

import type {
  AssetDto,
  MaintenanceScheduleDto,
  PaginatedMaintenanceSchedulesResponseDto,
  RunPreventiveGenerationResultDto,
} from '@maintainly/contracts';
import {
  AssetStatus,
  IntervalUnit,
  Role,
} from '@maintainly/contracts/enums';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Loader2,
  Pencil,
  Play,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PriorityPill } from '@/components/work-orders/badges';
import { computeGenerationDate, ScheduleSheet } from './schedule-sheet';

interface SchedulesWorkspaceProps {
  role: Role;
}

function formatCadence(value: number, unit: IntervalUnit): string {
  const unitLabel =
    unit === IntervalUnit.MONTH
      ? value === 1
        ? 'month'
        : 'months'
      : value === 1
        ? 'day'
        : 'days';
  return `Every ${value} ${unitLabel}`;
}

function isWithinLeadTime(schedule: MaintenanceScheduleDto): boolean {
  if (!schedule.active) return false;
  const triggerDate = computeGenerationDate(
    schedule.nextDueDate,
    schedule.leadTimeDays,
  );
  if (!triggerDate) return false;
  const todayIso = new Date().toISOString().slice(0, 10);
  return todayIso >= triggerDate;
}

async function fetchAssets(): Promise<AssetDto[]> {
  const res = await fetch('/api/assets');
  if (!res.ok) throw new Error('Could not load assets.');
  return (await res.json()) as AssetDto[];
}

export function SchedulesWorkspace({ role }: SchedulesWorkspaceProps) {
  const queryClient = useQueryClient();
  const isAdmin = role === Role.ADMIN;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'PAUSED'>(
    'ALL',
  );
  const [assetFilter, setAssetFilter] = useState('');

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetMode, setSheetMode] = useState<'create' | 'edit' | 'view'>(
    'create',
  );
  const [selectedSchedule, setSelectedSchedule] =
    useState<MaintenanceScheduleDto | null>(null);

  const [runResult, setRunResult] =
    useState<RunPreventiveGenerationResultDto | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (statusFilter === 'ACTIVE') params.set('active', 'true');
    if (statusFilter === 'PAUSED') params.set('active', 'false');
    if (assetFilter) params.set('assetId', assetFilter);
    params.set('page', '1');
    params.set('pageSize', '100');
    return params.toString();
  }, [search, statusFilter, assetFilter]);

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['maintenance-schedules', queryParams],
    queryFn: async (): Promise<PaginatedMaintenanceSchedulesResponseDto> => {
      const res = await fetch(`/api/maintenance/schedules?${queryParams}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { message?: string }
          | null;
        throw new Error(
          body?.message ?? 'Could not load maintenance schedules.',
        );
      }
      return res.json() as Promise<PaginatedMaintenanceSchedulesResponseDto>;
    },
  });

  const { data: assets = [] } = useQuery({
    queryKey: ['assets', 'all-for-schedules'],
    queryFn: fetchAssets,
  });

  const runMutation = useMutation({
    mutationFn: async (): Promise<RunPreventiveGenerationResultDto> => {
      const res = await fetch('/api/maintenance/schedules/run', {
        method: 'POST',
      });
      const body = (await res.json().catch(() => null)) as
        | (RunPreventiveGenerationResultDto & { message?: string })
        | null;
      if (!res.ok) {
        throw new Error(
          body?.message ?? 'Could not run preventive generation. Try again.',
        );
      }
      return body as RunPreventiveGenerationResultDto;
    },
    onSuccess: (result) => {
      setRunError(null);
      setRunResult(result);
      void queryClient.invalidateQueries({
        queryKey: ['maintenance-schedules'],
      });
      void queryClient.invalidateQueries({ queryKey: ['work-orders'] });
    },
    onError: (err: Error) => {
      setRunError(err.message);
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(
        `/api/maintenance/schedules/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { message?: string }
          | null;
        throw new Error(body?.message ?? 'Could not pause schedule.');
      }
      return res.json() as Promise<MaintenanceScheduleDto>;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['maintenance-schedules'],
      });
    },
    onError: (err: Error) => {
      setRunError(err.message);
    },
  });

  const schedules = useMemo(() => data?.items ?? [], [data]);
  const activeCount = schedules.filter((s) => s.active).length;
  const dueSoonCount = schedules.filter(isWithinLeadTime).length;
  const retiredWarningCount = schedules.filter(
    (s) => s.active && s.assetStatus === AssetStatus.RETIRED,
  ).length;
  const pausedCount = schedules.filter((s) => !s.active).length;

  const openCreateSheet = () => {
    setSelectedSchedule(null);
    setSheetMode('create');
    setSheetOpen(true);
  };

  const openScheduleSheet = (schedule: MaintenanceScheduleDto) => {
    setSelectedSchedule(schedule);
    setSheetMode(isAdmin ? 'edit' : 'view');
    setSheetOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-text-primary">
            Preventive Schedules
          </h1>
          <p className="text-sm text-text-secondary">
            Recurring asset rules and checklists that generate preventive work
            orders nightly at 01:00.
          </p>
        </div>

        {isAdmin ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={runMutation.isPending}
              onClick={() => runMutation.mutate()}
              className="h-11 bg-surface-card sm:h-10"
            >
              {runMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              Generate due now
            </Button>
            <Button
              type="button"
              onClick={openCreateSheet}
              className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover sm:h-10"
            >
              <Plus className="h-4 w-4" />
              New schedule
            </Button>
          </div>
        ) : (
          <span className="inline-flex items-center rounded-full border border-hold-border bg-hold-bg px-2.5 py-1 text-xs font-semibold text-hold-text">
            Read-only access
          </span>
        )}
      </div>

      {/* Generate due now summary banner */}
      {runResult && (
        <Alert
          className="border-sla-track-border bg-sla-track-bg text-sla-track-text"
          data-testid="pm-run-banner"
        >
          <AlertDescription className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <strong>Generation complete</strong> · Business date{' '}
              <span className="font-mono font-semibold tabular-nums">
                {runResult.businessDate}
              </span>
              <br />
              Created <strong>{runResult.created}</strong>{' '}
              {runResult.created === 1 ? 'work order' : 'work orders'} · Skipped{' '}
              <strong>{runResult.skippedExisting}</strong> existing · Skipped{' '}
              <strong>{runResult.skippedRetired}</strong> retired ·{' '}
              <strong>{runResult.errors}</strong>{' '}
              {runResult.errors === 1 ? 'error' : 'errors'}.
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setRunResult(null)}
              className="h-8 text-sla-track-text hover:bg-sla-track-border/30"
            >
              <X className="h-3.5 w-3.5" />
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Action error banner */}
      {runError && (
        <Alert
          variant="destructive"
          className="border-sla-breach-border bg-sla-breach-bg text-sla-breach-text"
        >
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{runError}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRunError(null)}
              className="h-8"
            >
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Summary stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-lg border border-border-default bg-surface-card p-3">
          <div className="text-xs font-medium text-text-secondary">
            Active schedules
          </div>
          <div className="mt-1 text-xl font-bold text-text-primary tabular-nums">
            {activeCount}
          </div>
        </div>
        <div className="rounded-lg border border-border-default bg-surface-card p-3">
          <div className="text-xs font-medium text-text-secondary">
            Due within lead time
          </div>
          <div className="mt-1 text-xl font-bold text-text-primary tabular-nums">
            {dueSoonCount}
          </div>
        </div>
        <div className="rounded-lg border border-border-default bg-surface-card p-3">
          <div className="text-xs font-medium text-text-secondary">
            Retired asset warnings
          </div>
          <div className="mt-1 text-xl font-bold text-text-primary tabular-nums">
            {retiredWarningCount}
          </div>
        </div>
        <div className="rounded-lg border border-border-default bg-surface-card p-3">
          <div className="text-xs font-medium text-text-secondary">Paused</div>
          <div className="mt-1 text-xl font-bold text-text-primary tabular-nums">
            {pausedCount}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2 rounded-lg border border-border-default bg-surface-card p-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title or asset..."
            aria-label="Search maintenance schedules"
            className="h-11 pl-9 sm:h-10"
          />
        </div>
        <div className="flex gap-2">
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'PAUSED')
            }
            aria-label="Filter by schedule status"
            className="h-11 flex-1 rounded-md border border-input bg-surface-card px-3 text-sm text-text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-10 sm:w-36"
          >
            <option value="ALL">Status: All</option>
            <option value="ACTIVE">Active only</option>
            <option value="PAUSED">Paused only</option>
          </select>
          <select
            value={assetFilter}
            onChange={(e) => setAssetFilter(e.target.value)}
            aria-label="Filter by asset"
            className="h-11 flex-1 rounded-md border border-input bg-surface-card px-3 text-sm text-text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-10 sm:w-44"
          >
            <option value="">All assets</option>
            {assets.map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Error state */}
      {isError && (
        <Alert
          variant="destructive"
          className="border-sla-breach-border bg-sla-breach-bg text-sla-breach-text"
        >
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {error instanceof Error
                ? error.message
                : 'Could not load maintenance schedules.'}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Loading state */}
      {isLoading && (
        <>
          <div className="space-y-3 md:hidden">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="space-y-2 rounded-lg border border-border-default bg-surface-card p-3"
              >
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-11 w-full rounded-md" />
              </div>
            ))}
          </div>
          <div className="hidden space-y-3 rounded-lg border border-border-default bg-surface-card p-4 md:block">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Skeleton key={idx} className="h-10 w-full" />
            ))}
          </div>
        </>
      )}

      {/* Empty state */}
      {!isLoading && !isError && schedules.length === 0 && (
        <div className="space-y-3 rounded-lg border border-border-default bg-surface-card p-8 text-center">
          <p className="text-base font-semibold text-text-primary">
            No maintenance schedules yet.
          </p>
          <p className="text-sm text-text-secondary">
            {isAdmin
              ? 'Create a recurring schedule to automatically generate preventive work orders with checklists.'
              : 'Ask an Admin to create preventive maintenance schedules for active assets.'}
          </p>
          {isAdmin && (
            <Button
              type="button"
              onClick={openCreateSheet}
              className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" />
              New schedule
            </Button>
          )}
        </div>
      )}

      {/* Data views */}
      {!isLoading && !isError && schedules.length > 0 && (
        <>
          {/* Mobile card stack (< 768px) */}
          <div className="space-y-3 md:hidden" data-testid="schedule-cards">
            {schedules.map((s) => {
              const requiredCount = s.checklistTemplate.filter(
                (item) => item.required,
              ).length;
              return (
                <article
                  key={s.id}
                  className="space-y-2.5 rounded-lg border border-border-default bg-surface-card p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {s.active ? (
                        <span className="inline-flex items-center rounded-full border border-sla-track-border bg-sla-track-bg px-2 py-0.5 text-[11px] font-semibold text-sla-track-text">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-hold-border bg-hold-bg px-2 py-0.5 text-[11px] font-semibold text-hold-text">
                          Paused
                        </span>
                      )}
                      {s.assetStatus === AssetStatus.RETIRED && (
                        <span className="inline-flex items-center rounded-full border border-sla-risk-border bg-sla-risk-bg px-2 py-0.5 text-[11px] font-semibold text-sla-risk-text">
                          Retired asset
                        </span>
                      )}
                    </div>
                    <PriorityPill priority={s.priority} />
                  </div>

                  <div>
                    <h2 className="text-base font-semibold text-text-primary">
                      {s.title}
                    </h2>
                    <p className="text-xs text-text-secondary">
                      {s.assetName} · {s.locationName}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
                    <span>{formatCadence(s.intervalValue, s.intervalUnit)}</span>
                    <span>
                      Due:{' '}
                      <span className="font-mono font-semibold text-text-primary tabular-nums">
                        {s.nextDueDate}
                      </span>
                    </span>
                    <span>
                      {s.checklistTemplate.length} steps ({requiredCount} req)
                    </span>
                  </div>

                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => openScheduleSheet(s)}
                      className="h-11 flex-1"
                    >
                      {isAdmin ? 'Edit' : 'View details'}
                    </Button>
                    {isAdmin && s.active && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={deactivateMutation.isPending}
                        onClick={() => deactivateMutation.mutate(s.id)}
                        className="h-11"
                      >
                        Pause
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop table (>= 768px) */}
          <div
            className="hidden overflow-x-auto rounded-lg border border-border-default bg-surface-card md:block"
            data-testid="schedule-table"
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Schedule</TableHead>
                  <TableHead>Asset</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Cadence</TableHead>
                  <TableHead>Next due</TableHead>
                  <TableHead>Checklist</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {schedules.map((s) => {
                  const requiredCount = s.checklistTemplate.filter(
                    (item) => item.required,
                  ).length;
                  return (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium text-text-primary">
                        <div>{s.title}</div>
                        <div className="text-xs font-normal text-text-muted">
                          Lead {s.leadTimeDays}d
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm text-text-primary">
                          {s.assetName}
                        </div>
                        <div className="text-xs text-text-muted">
                          {s.locationName}
                        </div>
                      </TableCell>
                      <TableCell>
                        <PriorityPill priority={s.priority} />
                      </TableCell>
                      <TableCell className="text-xs text-text-secondary">
                        {formatCadence(s.intervalValue, s.intervalUnit)}
                      </TableCell>
                      <TableCell className="font-mono text-xs font-semibold text-text-primary tabular-nums">
                        {s.nextDueDate}
                      </TableCell>
                      <TableCell className="text-xs text-text-secondary">
                        {s.checklistTemplate.length} items ({requiredCount} req)
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {s.active ? (
                            <span className="inline-flex items-center rounded-full border border-sla-track-border bg-sla-track-bg px-2 py-0.5 text-[11px] font-semibold text-sla-track-text">
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full border border-hold-border bg-hold-bg px-2 py-0.5 text-[11px] font-semibold text-hold-text">
                              Paused
                            </span>
                          )}
                          {s.assetStatus === AssetStatus.RETIRED && (
                            <span className="inline-flex items-center rounded-full border border-sla-risk-border bg-sla-risk-bg px-2 py-0.5 text-[11px] font-semibold text-sla-risk-text">
                              Retired asset
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => openScheduleSheet(s)}
                            className="h-8"
                          >
                            {isAdmin && <Pencil className="h-3.5 w-3.5" />}
                            {isAdmin ? 'Edit' : 'View'}
                          </Button>
                          {isAdmin && s.active && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={deactivateMutation.isPending}
                              onClick={() => deactivateMutation.mutate(s.id)}
                              className="h-8"
                            >
                              Pause
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <ScheduleSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        mode={sheetMode}
        schedule={selectedSchedule}
        assets={assets}
        readOnly={!isAdmin}
      />
    </div>
  );
}
