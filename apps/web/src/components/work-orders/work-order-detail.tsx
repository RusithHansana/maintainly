'use client';

import type {
  AssignableTechnicianDto,
  WorkOrderDetailDto,
} from '@maintainly/contracts';
import { Priority, Role, WorkOrderStatus } from '@maintainly/contracts/enums';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Clock,
  MapPin,
  UserCheck,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ForbiddenNotice } from '@/components/shell/forbidden-notice';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  PRIORITY_LABEL,
  PriorityPill,
  SlaPill,
  STATUS_LABEL,
  StatusPill,
} from './badges';

interface WorkOrderDetailProps {
  workOrderId: string;
  userId: string;
  role: Role;
}

type ActiveDialog = 'assign' | 'cancel' | null;

const PRIORITIES = Object.values(Priority);

function isManagerOrAdmin(role: Role): boolean {
  return role === Role.MANAGER || role === Role.ADMIN;
}

function isTerminal(status: WorkOrderStatus): boolean {
  return (
    status === WorkOrderStatus.VERIFIED || status === WorkOrderStatus.CANCELLED
  );
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function WorkOrderDetail({
  workOrderId,
  userId,
  role,
}: WorkOrderDetailProps) {
  const queryClient = useQueryClient();
  const [activeDialog, setActiveDialog] = useState<ActiveDialog>(null);
  const [nowMs] = useState(() => Date.now());

  // Assign dialog state
  const [assignPriority, setAssignPriority] = useState<Priority>(Priority.MEDIUM);
  const [assignTechnicianId, setAssignTechnicianId] = useState('');
  const [assignError, setAssignError] = useState<string | null>(null);

  // Cancel dialog state
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);

  const queryKey = ['work-order', workOrderId];

  const {
    data: order,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey,
    queryFn: async (): Promise<WorkOrderDetailDto> => {
      const res = await fetch(`/api/work-orders/${encodeURIComponent(workOrderId)}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { message?: string }
          | null;
        const err = new Error(
          body?.message ?? 'Could not load work order.',
        ) as Error & { status?: number };
        err.status = res.status;
        throw err;
      }
      return res.json() as Promise<WorkOrderDetailDto>;
    },
    retry: (failureCount, err) => {
      const status = (err as Error & { status?: number }).status;
      if (status === 403 || status === 404) return false;
      return failureCount < 2;
    },
  });

  const canManage = isManagerOrAdmin(role);

  const { data: technicians = [] } = useQuery({
    queryKey: ['work-orders', 'technicians'],
    enabled: canManage && activeDialog === 'assign',
    queryFn: async (): Promise<AssignableTechnicianDto[]> => {
      const res = await fetch('/api/work-orders/technicians');
      if (!res.ok) throw new Error('Could not load technicians.');
      return res.json() as Promise<AssignableTechnicianDto[]>;
    },
  });

  const hasActiveSelectedTechnician = technicians.some(
    (tech) => tech.id === assignTechnicianId,
  );

  const assignMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error('Work order not loaded.');
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(workOrderId)}/assign`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            priority: assignPriority,
            assigneeId: assignTechnicianId,
            expectedVersion: order.version,
          }),
        },
      );
      const body = (await res.json().catch(() => null)) as
        | (WorkOrderDetailDto & { message?: string; code?: string })
        | null;
      if (!res.ok) {
        throw new Error(
          body?.message ?? 'Could not assign work order. Try again.',
        );
      }
      return body as WorkOrderDetailDto;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, updated);
      void queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      setActiveDialog(null);
      setAssignError(null);
    },
    onError: (err: Error) => {
      setAssignError(err.message);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error('Work order not loaded.');
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(workOrderId)}/cancel`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            reason: cancelReason.trim(),
            expectedVersion: order.version,
          }),
        },
      );
      const body = (await res.json().catch(() => null)) as
        | (WorkOrderDetailDto & { message?: string; code?: string })
        | null;
      if (!res.ok) {
        throw new Error(
          body?.message ?? 'Could not cancel work order. Try again.',
        );
      }
      return body as WorkOrderDetailDto;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, updated);
      void queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      setActiveDialog(null);
      setCancelReason('');
      setCancelError(null);
    },
    onError: (err: Error) => {
      setCancelError(err.message);
    },
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-28 w-full rounded-lg" />
        <div className="grid gap-4 md:grid-cols-3">
          <Skeleton className="h-48 md:col-span-2 rounded-lg" />
          <Skeleton className="h-48 rounded-lg" />
        </div>
      </div>
    );
  }

  if (isError) {
    const status = (error as Error & { status?: number }).status;
    if (status === 403) {
      return <ForbiddenNotice backHref="/work-orders" />;
    }
    return (
      <div className="mx-auto max-w-md space-y-4 mt-8 rounded-lg border border-border-default bg-surface-card p-6 text-center">
        <h1 className="text-base font-semibold text-text-primary">
          {status === 404 ? 'Work order not found' : 'Could not load work order'}
        </h1>
        <p className="text-sm text-text-secondary">
          {error instanceof Error ? error.message : 'Please try again.'}
        </p>
        <div className="flex justify-center gap-2">
          <Link
            href="/work-orders"
            className="inline-flex h-11 items-center rounded-md border border-border-default bg-surface-card px-4 text-sm font-medium text-text-primary hover:bg-surface-muted"
          >
            Back to queue
          </Link>
          {status !== 404 && (
            <Button type="button" className="h-11" onClick={() => void refetch()}>
              Try again
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (!order) return null;

  const terminal = isTerminal(order.status);
  const canAssign =
    canManage && !terminal && order.status !== WorkOrderStatus.COMPLETED;
  const isReassign = order.status !== WorkOrderStatus.NEW;
  const canCancel =
    !terminal &&
    (canManage ||
      (role === Role.REQUESTER &&
        order.status === WorkOrderStatus.NEW &&
        order.requester?.id === userId));

  const openAssignDialog = () => {
    setAssignPriority(order.priority);
    setAssignTechnicianId(order.assignee?.id ?? '');
    setAssignError(null);
    setActiveDialog('assign');
  };

  const openCancelDialog = () => {
    setCancelError(null);
    setActiveDialog('cancel');
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/work-orders"
          className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-text-secondary hover:bg-surface-muted hover:text-text-primary transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to work orders
        </Link>
        <span className="font-mono text-xs text-text-muted tabular-nums">
          v{order.version}
        </span>
      </div>

      {/* Header card */}
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold text-text-primary tabular-nums">
                {order.formattedNumber}
              </span>
              <StatusPill status={order.status} />
              <PriorityPill priority={order.priority} />
            </div>
            <SlaPill status={order.status} sla={order.sla} nowMs={nowMs} />
          </div>

          <h1 className="text-xl font-bold tracking-tight text-text-primary">
            {order.title}
          </h1>

          {(canAssign || canCancel) && (
            <div className="flex flex-wrap gap-2 pt-1">
              {canAssign && (
                <Button
                  type="button"
                  onClick={openAssignDialog}
                  className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover"
                >
                  <UserCheck className="h-4 w-4" />
                  {isReassign ? 'Reassign' : 'Triage & Assign'}
                </Button>
              )}
              {canCancel && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={openCancelDialog}
                  className="h-11 border-sla-breach-border text-sla-breach-text hover:bg-sla-breach-bg"
                >
                  <Ban className="h-4 w-4" />
                  Cancel Request
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-4 md:col-span-2">
          {/* Description */}
          <Card>
            <CardHeader>
              <CardTitle>Description</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap text-sm text-text-primary leading-relaxed">
                {order.description}
              </p>
            </CardContent>
          </Card>

          {/* Status History Timeline */}
          <Card>
            <CardHeader>
              <CardTitle>Status History</CardTitle>
            </CardHeader>
            <CardContent>
              {order.history.length === 0 ? (
                <p className="text-sm text-text-muted">No status events yet.</p>
              ) : (
                <ol className="space-y-4" data-testid="status-history">
                  {order.history.map((entry) => (
                    <li
                      key={entry.id}
                      className="relative border-l-2 border-border-default pl-4"
                    >
                      <span className="absolute top-1.5 -left-[5px] h-2 w-2 rounded-full bg-primary" />
                      <div className="flex flex-wrap items-center gap-1.5 text-sm">
                        {entry.fromStatus ? (
                          <>
                            <span className="text-text-secondary">
                              {STATUS_LABEL[entry.fromStatus]}
                            </span>
                            <span className="text-text-muted">→</span>
                          </>
                        ) : null}
                        <span className="font-semibold text-text-primary">
                          {STATUS_LABEL[entry.toStatus]}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-text-muted">
                        {entry.actorName} · {formatDateTime(entry.createdAt)}
                      </div>
                      {entry.reason && (
                        <p className="mt-1.5 rounded-md bg-surface-muted/60 px-2.5 py-1.5 text-xs text-text-primary">
                          {entry.reason}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Metadata Sidebar */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
                  <MapPin className="h-3.5 w-3.5" />
                  Location
                </div>
                <div className="mt-0.5 text-text-primary">
                  {order.location.breadcrumb}
                </div>
              </div>

              {order.asset && (
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
                    <Wrench className="h-3.5 w-3.5" />
                    Asset
                  </div>
                  <div className="mt-0.5 text-text-primary">
                    {order.asset.name}
                    {order.asset.serialNumber && (
                      <span className="ml-1 font-mono text-xs text-text-muted">
                        ({order.asset.serialNumber})
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div>
                <div className="text-xs font-medium text-text-muted">Category</div>
                <div className="mt-0.5 text-text-primary">
                  {order.category?.name ?? 'Uncategorized'}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-text-muted">Requester</div>
                <div className="mt-0.5 text-text-primary">
                  {order.requester?.name ?? 'System'}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-text-muted">Assignee</div>
                <div className="mt-0.5 text-text-primary">
                  {order.assignee?.name ?? 'Unassigned'}
                </div>
              </div>

              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
                  <Clock className="h-3.5 w-3.5" />
                  SLA Due Dates
                </div>
                <div className="mt-1 space-y-1 text-xs text-text-secondary">
                  <div>
                    Response: <span className="font-mono">{formatDateTime(order.sla.responseDueAt)}</span>
                  </div>
                  <div>
                    Resolution: <span className="font-mono">{formatDateTime(order.sla.resolutionDueAt)}</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Single-overlay Dialog: Triage & Assign */}
      <Dialog
        open={activeDialog === 'assign'}
        onOpenChange={(open) => {
          if (!open) setActiveDialog(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isReassign ? 'Reassign Work Order' : 'Triage & Assign'}
            </DialogTitle>
            <DialogDescription>
              Set the priority and assign an active technician to{' '}
              <span className="font-mono font-semibold text-text-primary">
                {order.formattedNumber}
              </span>
              .
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            {assignError && (
              <Alert
                variant="destructive"
                className="bg-sla-breach-bg border-sla-breach-border text-sla-breach-text"
              >
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{assignError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="assign-priority">Priority</Label>
              <select
                id="assign-priority"
                value={assignPriority}
                onChange={(e) => setAssignPriority(e.target.value as Priority)}
                className="h-11 w-full rounded-md border border-input bg-surface-card px-3 text-sm text-text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="assign-tech">Technician</Label>
              <select
                id="assign-tech"
                value={hasActiveSelectedTechnician ? assignTechnicianId : ''}
                onChange={(e) => setAssignTechnicianId(e.target.value)}
                className="h-11 w-full rounded-md border border-input bg-surface-card px-3 text-sm text-text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value="">Select active technician</option>
                {technicians.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {tech.name} ({tech.email})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => setActiveDialog(null)}
            >
              Close
            </Button>
            <Button
              type="button"
              disabled={!hasActiveSelectedTechnician || assignMutation.isPending}
              onClick={() => assignMutation.mutate()}
              className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover"
            >
              {assignMutation.isPending
                ? 'Saving…'
                : isReassign
                  ? 'Save Assignment'
                  : 'Assign'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Single-overlay Dialog: Cancel */}
      <Dialog
        open={activeDialog === 'cancel'}
        onOpenChange={(open) => {
          if (!open) setActiveDialog(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel Request</DialogTitle>
            <DialogDescription>
              Cancelling{' '}
              <span className="font-mono font-semibold text-text-primary">
                {order.formattedNumber}
              </span>{' '}
              is permanent. The record stays in the audit history.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            {cancelError && (
              <Alert
                variant="destructive"
                className="bg-sla-breach-bg border-sla-breach-border text-sla-breach-text"
              >
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{cancelError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="cancel-reason">
                Reason <span className="text-sla-breach-text">*</span>
              </Label>
              <Textarea
                id="cancel-reason"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Explain why this work order is being cancelled..."
                rows={3}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => setActiveDialog(null)}
            >
              Keep Open
            </Button>
            <Button
              type="button"
              disabled={!cancelReason.trim() || cancelMutation.isPending}
              onClick={() => cancelMutation.mutate()}
              className="h-11 bg-sla-breach-text text-white hover:bg-red-800"
            >
              {cancelMutation.isPending ? 'Cancelling…' : 'Confirm Cancel'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
