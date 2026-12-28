'use client';

import type {
  PaginatedWorkOrdersResponseDto,
  WorkOrderSummaryDto,
} from '@maintainly/contracts';
import {
  Priority,
  Role,
  WorkOrderSource,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { flexRender } from '@tanstack/react-table';
import {
  getCoreRowModel,
  useLegacyTable,
  type LegacyColumnDef,
} from '@tanstack/react-table/legacy';
import { AlertCircle, ChevronLeft, ChevronRight, Play, Plus, Search } from 'lucide-react';
import Link from 'next/link';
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
import {
  PreventivePill,
  PRIORITY_LABEL,
  PriorityPill,
  SlaPill,
  STATUS_LABEL,
  StatusPill,
} from './badges';

interface WorkOrdersQueueProps {
  role: Role;
}

const ALL_STATUSES = Object.values(WorkOrderStatus);
const ALL_PRIORITIES = Object.values(Priority);

function queueHeading(role: Role): string {
  if (role === Role.REQUESTER) return 'My Requests';
  if (role === Role.TECHNICIAN) return 'My Jobs';
  return 'Work Orders';
}

function emptyCopy(role: Role, hasFilters: boolean): { title: string; body: string } {
  if (hasFilters) {
    return {
      title: 'No matching work orders',
      body: 'Try adjusting your search or filter selections.',
    };
  }
  if (role === Role.REQUESTER) {
    return {
      title: 'No requests yet.',
      body: 'Report a facility issue to get started.',
    };
  }
  if (role === Role.TECHNICIAN) {
    return {
      title: 'No open jobs assigned to you.',
      body: 'New assignments from your dispatcher will appear here.',
    };
  }
  return {
    title: 'No work orders yet.',
    body: 'Incoming requests and maintenance jobs will appear here.',
  };
}

export function WorkOrdersQueue({ role }: WorkOrdersQueueProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string>('');
  const [priority, setPriority] = useState<string>('');
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [nowMs] = useState(() => Date.now());
  const [actionError, setActionError] = useState<string | null>(null);
  const [startingIds, setStartingIds] = useState<Set<string>>(() => new Set());

  const startMutation = useMutation({
    mutationFn: async (wo: WorkOrderSummaryDto) => {
      setActionError(null);
      setStartingIds((prev) => {
        const next = new Set(prev);
        next.add(wo.id);
        return next;
      });
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(wo.id)}/start`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ expectedVersion: wo.version }),
        },
      );
      const body = (await res.json().catch(() => null)) as
        | { message?: string }
        | null;
      if (!res.ok) {
        throw new Error(body?.message ?? 'Could not start work order.');
      }
      return body;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['work-orders'] });
    },
    onError: (err: Error) => {
      setActionError(err.message);
    },
    onSettled: (_data, _error, wo) => {
      setStartingIds((prev) => {
        const next = new Set(prev);
        next.delete(wo.id);
        return next;
      });
    },
  });

  const canCreate = role !== Role.TECHNICIAN;
  const hasFilters = Boolean(search.trim() || status || priority);

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (status) params.set('status', status);
    if (priority) params.set('priority', priority);
    params.set('page', String(page));
    params.set('pageSize', String(pageSize));
    return params.toString();
  }, [search, status, priority, page]);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['work-orders', queryParams],
    queryFn: async (): Promise<PaginatedWorkOrdersResponseDto> => {
      const res = await fetch(`/api/work-orders?${queryParams}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message ?? 'Could not load work orders.');
      }
      return res.json() as Promise<PaginatedWorkOrdersResponseDto>;
    },
  });

  const items = useMemo(() => data?.items ?? [], [data]);
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const columns = useMemo<LegacyColumnDef<WorkOrderSummaryDto>[]>(
    () => [
      {
        id: 'number',
        header: 'ID',
        cell: ({ row }) => (
          <Link
            href={`/work-orders/${row.original.id}`}
            className="font-mono text-xs font-semibold text-primary hover:underline"
          >
            {row.original.formattedNumber}
          </Link>
        ),
      },
      {
        id: 'title',
        header: 'Title',
        cell: ({ row }) => {
          const wo = row.original;
          const isPreventive = wo.source === WorkOrderSource.PREVENTIVE;
          const reqTotal = wo.checklistRequiredTotal ?? 0;
          const reqDone = wo.checklistRequiredDone ?? 0;
          return (
            <div className="min-w-48 max-w-sm">
              <div className="flex items-center gap-1.5">
                <Link
                  href={`/work-orders/${wo.id}`}
                  className="font-medium text-text-primary hover:text-primary line-clamp-1"
                >
                  {wo.title}
                </Link>
                {isPreventive && <PreventivePill />}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-text-muted">
                <span className="truncate">{wo.location.breadcrumb}</span>
                {isPreventive && reqTotal > 0 && (
                  <span className="font-mono font-semibold text-text-secondary tabular-nums whitespace-nowrap">
                    {reqDone}/{reqTotal} req done
                  </span>
                )}
              </div>
            </div>
          );
        },
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusPill status={row.original.status} />,
      },
      {
        id: 'priority',
        header: 'Priority',
        cell: ({ row }) => <PriorityPill priority={row.original.priority} />,
      },
      {
        id: 'sla',
        header: 'SLA',
        cell: ({ row }) => (
          <SlaPill
            status={row.original.status}
            sla={row.original.sla}
            nowMs={nowMs}
          />
        ),
      },
      {
        id: 'assignee',
        header: 'Assignee',
        cell: ({ row }) => (
          <span className="text-xs text-text-secondary">
            {row.original.assignee?.name ?? 'Unassigned'}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => (
          <Link
            href={`/work-orders/${row.original.id}`}
            className="inline-flex h-8 items-center rounded-md border border-border-default bg-surface-card px-2.5 text-xs font-medium text-text-primary hover:bg-surface-muted transition-colors"
          >
            Open
          </Link>
        ),
      },
    ],
    [nowMs],
  );

  const table = useLegacyTable({
    data: items,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const empty = emptyCopy(role, hasFilters);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-text-primary">
            {queueHeading(role)}
          </h1>
          <p className="text-sm text-text-secondary">
            {total} {total === 1 ? 'work order' : 'work orders'}
          </p>
        </div>
        {canCreate && (
          <Link
            href="/work-orders/new"
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover transition-colors"
          >
            <Plus className="h-4 w-4" />
            New Request
          </Link>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by WO number or title..."
            className="h-11 bg-surface-card pl-9 sm:h-10"
            aria-label="Search work orders"
          />
        </div>
        <div className="flex gap-2">
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by status"
            className="h-11 flex-1 rounded-md border border-input bg-surface-card px-3 text-sm text-text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-10 sm:w-40"
          >
            <option value="">All statuses</option>
            {ALL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          <select
            value={priority}
            onChange={(e) => {
              setPriority(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by priority"
            className="h-11 flex-1 rounded-md border border-input bg-surface-card px-3 text-sm text-text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-10 sm:w-36"
          >
            <option value="">All priorities</option>
            {ALL_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Action error state */}
      {actionError && (
        <Alert
          variant="destructive"
          className="bg-sla-breach-bg border-sla-breach-border text-sla-breach-text"
        >
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{actionError}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setActionError(null)}
            >
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Error state */}
      {isError && (
        <Alert variant="destructive" className="bg-sla-breach-bg border-sla-breach-border text-sla-breach-text">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {error instanceof Error ? error.message : 'Could not load work orders.'}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Loading state */}
      {isLoading && (
        <>
          <div className="space-y-3 md:hidden">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-border-default bg-surface-card p-3 space-y-2"
              >
                <div className="flex justify-between">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-5 w-24 rounded-full" />
                </div>
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-11 w-full rounded-md" />
              </div>
            ))}
          </div>
          <div className="hidden md:block rounded-lg border border-border-default bg-surface-card p-4 space-y-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-10 w-full" />
            ))}
          </div>
        </>
      )}

      {/* Empty state */}
      {!isLoading && !isError && items.length === 0 && (
        <div className="rounded-lg border border-border-default bg-surface-card p-8 text-center space-y-3">
          <p className="text-base font-semibold text-text-primary">{empty.title}</p>
          <p className="text-sm text-text-secondary">{empty.body}</p>
          {hasFilters ? (
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => {
                setSearch('');
                setStatus('');
                setPriority('');
                setPage(1);
              }}
            >
              Clear filters
            </Button>
          ) : canCreate && role === Role.REQUESTER ? (
            <Link
              href="/work-orders/new"
              className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover transition-colors"
            >
              Report an issue
            </Link>
          ) : null}
        </div>
      )}

      {/* Data views */}
      {!isLoading && !isError && items.length > 0 && (
        <>
          {/* Mobile card stack (< 768px) */}
          <div className="space-y-3 md:hidden" data-testid="work-order-cards">
            {items.map((wo) => (
              <article
                key={wo.id}
                className="rounded-lg border border-border-default bg-surface-card p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs font-semibold text-text-primary tabular-nums">
                      {wo.formattedNumber}
                    </span>
                    {wo.source === WorkOrderSource.PREVENTIVE && (
                      <PreventivePill />
                    )}
                    {wo.category && (
                      <span className="truncate text-xs text-text-muted">
                        {wo.category.name}
                      </span>
                    )}
                  </div>
                  <SlaPill status={wo.status} sla={wo.sla} nowMs={nowMs} />
                </div>

                <div>
                  <h2 className="text-base font-semibold leading-snug text-text-primary">
                    {wo.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-text-secondary truncate">
                    {wo.location.breadcrumb}
                    {wo.source === WorkOrderSource.PREVENTIVE &&
                      (wo.checklistRequiredTotal ?? 0) > 0 && (
                        <>
                          {' · '}
                          <span className="font-mono font-semibold tabular-nums">
                            {wo.checklistRequiredDone ?? 0}/
                            {wo.checklistRequiredTotal} req done
                          </span>
                        </>
                      )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusPill status={wo.status} />
                  <PriorityPill priority={wo.priority} />
                  {wo.assignee && (
                    <span className="text-xs text-text-muted">
                      · {wo.assignee.name}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {role === Role.TECHNICIAN &&
                    wo.status === WorkOrderStatus.ASSIGNED && (
                      <Button
                        type="button"
                        disabled={startingIds.has(wo.id)}
                        onClick={() => startMutation.mutate(wo)}
                        className="h-11 flex-1 bg-primary text-primary-foreground hover:bg-primary-hover"
                      >
                        <Play className="h-4 w-4" />
                        {startingIds.has(wo.id) ? 'Starting…' : 'Start Work'}
                      </Button>
                    )}
                  <Link
                    href={`/work-orders/${wo.id}`}
                    className="inline-flex h-11 flex-1 items-center justify-center rounded-md bg-surface-muted px-4 text-sm font-medium text-text-primary hover:bg-border-default transition-colors"
                  >
                    Open Details
                  </Link>
                </div>
              </article>
            ))}
          </div>

          {/* Desktop TanStack Table (>= 768px) */}
          <div
            className="hidden md:block overflow-x-auto rounded-lg border border-border-default bg-surface-card"
            data-testid="work-order-table"
          >
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((headerGroup) => (
                  <TableRow key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <TableHead key={header.id}>
                        {header.isPlaceholder
                          ? null
                          : flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-1 text-sm text-text-secondary">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-10"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Prev
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-10"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
