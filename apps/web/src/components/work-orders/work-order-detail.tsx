'use client';

import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENTS_PER_WORK_ORDER,
  MAX_ATTACHMENT_BYTES,
  type AssignableTechnicianDto,
  type AttachmentDto,
  type ChecklistItemDto,
  type CommentDto,
  type WorkOrderDetailDto,
} from '@maintainly/contracts';
import {
  CalendarKind,
  Priority,
  Role,
  SlaStatus,
  WorkOrderSource,
  WorkOrderStatus,
} from '@maintainly/contracts/enums';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  ImagePlus,
  Loader2,
  MapPin,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Trash2,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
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
  formatSlaDuration,
  PreventivePill,
  PRIORITY_LABEL,
  PriorityPill,
  SlaClockBadge,
  SlaPill,
  STATUS_LABEL,
  StatusPill,
} from './badges';

interface WorkOrderDetailProps {
  workOrderId: string;
  userId: string;
  role: Role;
}

type ActiveDialog = 'assign' | 'cancel' | 'hold' | 'reject' | 'lightbox' | null;

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_ATTACHMENT_MIME_TYPES);

interface PendingPhotoUpload {
  id: string;
  file: File;
  previewUrl: string;
  status: 'uploading' | 'error';
  error: string | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type ApiError = Error & { status?: number; code?: string };

async function readApiError(
  res: Response,
  fallbackMessage: string,
): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as
    | { message?: string; code?: string }
    | null;
  const err = new Error(body?.message ?? fallbackMessage) as ApiError;
  err.status = res.status;
  err.code = body?.code;
  return err;
}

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

  // Hold dialog state
  const [holdReason, setHoldReason] = useState('');
  const [holdError, setHoldError] = useState<string | null>(null);

  // Reject dialog state
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  // Execution & draft state (preserved across 409 VERSION_CONFLICT reloads)
  const [completionNotesDraft, setCompletionNotesDraft] = useState('');
  const [commentDraft, setCommentDraft] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [versionConflict, setVersionConflict] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [checklistError, setChecklistError] = useState<string | null>(null);
  const [checklistErrorTone, setChecklistErrorTone] = useState<'amber' | 'red'>(
    'red',
  );
  const [togglingItemIds, setTogglingItemIds] = useState<Set<string>>(
    () => new Set(),
  );
  const checklistCardRef = useRef<HTMLDivElement | null>(null);

  // Photos & lightbox state
  const [lightboxAttachment, setLightboxAttachment] =
    useState<AttachmentDto | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [pendingUploads, setPendingUploads] = useState<PendingPhotoUpload[]>([]);
  const [deletingAttachmentIds, setDeletingAttachmentIds] = useState<Set<string>>(
    () => new Set(),
  );
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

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
      if (!res.ok) {
        throw await readApiError(
          res,
          'Could not assign work order. Try again.',
        );
      }
      return (await res.json()) as WorkOrderDetailDto;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, updated);
      void queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      setActiveDialog(null);
      setAssignError(null);
      setVersionConflict(false);
    },
    onError: (err: ApiError) => {
      if (err.status === 409 && err.code === 'VERSION_CONFLICT') {
        setVersionConflict(true);
        setActiveDialog(null);
        return;
      }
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
        const err = new Error(
          body?.message ?? 'Could not cancel work order. Try again.',
        ) as ApiError;
        err.status = res.status;
        err.code = body?.code;
        throw err;
      }
      return body as WorkOrderDetailDto;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, updated);
      void queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      setActiveDialog(null);
      setCancelReason('');
      setCancelError(null);
      setVersionConflict(false);
    },
    onError: (err: ApiError) => {
      if (err.status === 409 && err.code === 'VERSION_CONFLICT') {
        setVersionConflict(true);
        setActiveDialog(null);
        return;
      }
      setCancelError(err.message);
    },
  });

  const handleTransitionSuccess = (updated: WorkOrderDetailDto) => {
    queryClient.setQueryData(queryKey, updated);
    void queryClient.invalidateQueries({ queryKey: ['work-orders'] });
    setActionError(null);
    setVersionConflict(false);
  };

  const handleTransitionError = (err: ApiError) => {
    if (err.status === 409 && err.code === 'VERSION_CONFLICT') {
      setVersionConflict(true);
      setActionError(null);
      setActiveDialog(null);
      return;
    }
    if (err.status === 409 && err.code === 'CHECKLIST_INCOMPLETE') {
      setChecklistErrorTone('amber');
      setChecklistError(err.message);
      setActionError(null);
      checklistCardRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      return;
    }
    setActionError(err.message);
  };

  const startMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error('Work order not loaded.');
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(workOrderId)}/start`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ expectedVersion: order.version }),
        },
      );
      if (!res.ok) {
        throw await readApiError(res, 'Could not start work order.');
      }
      return (await res.json()) as WorkOrderDetailDto;
    },
    onSuccess: handleTransitionSuccess,
    onError: handleTransitionError,
  });

  const holdMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error('Work order not loaded.');
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(workOrderId)}/hold`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            reason: holdReason.trim(),
            expectedVersion: order.version,
          }),
        },
      );
      if (!res.ok) {
        throw await readApiError(res, 'Could not put work order on hold.');
      }
      return (await res.json()) as WorkOrderDetailDto;
    },
    onSuccess: (updated) => {
      handleTransitionSuccess(updated);
      setActiveDialog(null);
      setHoldReason('');
      setHoldError(null);
    },
    onError: (err: ApiError) => {
      if (err.status === 409 && err.code === 'VERSION_CONFLICT') {
        setVersionConflict(true);
        setActiveDialog(null);
        return;
      }
      setHoldError(err.message);
    },
  });

  const resumeMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error('Work order not loaded.');
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(workOrderId)}/resume`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ expectedVersion: order.version }),
        },
      );
      if (!res.ok) {
        throw await readApiError(res, 'Could not resume work order.');
      }
      return (await res.json()) as WorkOrderDetailDto;
    },
    onSuccess: handleTransitionSuccess,
    onError: handleTransitionError,
  });

  const completeMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error('Work order not loaded.');
      const trimmed = completionNotesDraft.trim();
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(workOrderId)}/complete`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            ...(trimmed ? { completionNotes: trimmed } : {}),
            expectedVersion: order.version,
          }),
        },
      );
      if (!res.ok) {
        throw await readApiError(res, 'Could not complete work order.');
      }
      return (await res.json()) as WorkOrderDetailDto;
    },
    onSuccess: (updated) => {
      handleTransitionSuccess(updated);
      setChecklistError(null);
      setCompletionNotesDraft('');
    },
    onError: handleTransitionError,
  });

  const verifyMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error('Work order not loaded.');
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(workOrderId)}/verify`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ expectedVersion: order.version }),
        },
      );
      if (!res.ok) {
        throw await readApiError(res, 'Could not verify work order.');
      }
      return (await res.json()) as WorkOrderDetailDto;
    },
    onSuccess: handleTransitionSuccess,
    onError: handleTransitionError,
  });

  const rejectMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error('Work order not loaded.');
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(workOrderId)}/reject`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            reason: rejectReason.trim(),
            expectedVersion: order.version,
          }),
        },
      );
      if (!res.ok) {
        throw await readApiError(res, 'Could not reject work order.');
      }
      return (await res.json()) as WorkOrderDetailDto;
    },
    onSuccess: (updated) => {
      handleTransitionSuccess(updated);
      setActiveDialog(null);
      setRejectReason('');
      setRejectError(null);
    },
    onError: (err: ApiError) => {
      if (err.status === 409 && err.code === 'VERSION_CONFLICT') {
        setVersionConflict(true);
        setActiveDialog(null);
        return;
      }
      setRejectError(err.message);
    },
  });

  const toggleChecklistMutation = useMutation({
    mutationFn: async (params: { itemId: string; done: boolean }) => {
      setChecklistError(null);
      setTogglingItemIds((prev) => {
        const next = new Set(prev);
        next.add(params.itemId);
        return next;
      });
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(workOrderId)}/checklist/${encodeURIComponent(params.itemId)}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ done: params.done }),
        },
      );
      if (!res.ok) {
        throw await readApiError(res, 'Could not update checklist item.');
      }
      return (await res.json()) as ChecklistItemDto;
    },
    onSuccess: (updatedItem) => {
      queryClient.setQueryData<WorkOrderDetailDto>(queryKey, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          checklist: prev.checklist.map((item) =>
            item.id === updatedItem.id ? updatedItem : item,
          ),
        };
      });
    },
    onError: (err: ApiError) => {
      setChecklistErrorTone('red');
      setChecklistError(err.message);
    },
    onSettled: (_data, _error, variables) => {
      setTogglingItemIds((prev) => {
        const next = new Set(prev);
        next.delete(variables.itemId);
        return next;
      });
    },
  });

  const addCommentMutation = useMutation({
    mutationFn: async () => {
      const trimmed = commentDraft.trim();
      if (!trimmed) throw new Error('Comment cannot be empty.');
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(workOrderId)}/comments`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ body: trimmed }),
        },
      );
      if (!res.ok) {
        throw await readApiError(res, 'Could not post comment.');
      }
      return (await res.json()) as CommentDto;
    },
    onSuccess: (createdComment) => {
      queryClient.setQueryData<WorkOrderDetailDto>(queryKey, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          comments: [...prev.comments, createdComment],
        };
      });
      setCommentDraft('');
      setCommentError(null);
    },
    onError: (err: ApiError) => {
      setCommentError(err.message);
    },
  });

  const deleteAttachmentMutation = useMutation({
    mutationFn: async (attachmentId: string) => {
      setPhotoError(null);
      setDeletingAttachmentIds((prev) => {
        const next = new Set(prev);
        next.add(attachmentId);
        return next;
      });
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(workOrderId)}/attachments/${encodeURIComponent(attachmentId)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) {
        throw await readApiError(res, 'Could not delete photo.');
      }
      return attachmentId;
    },
    onSuccess: (deletedId) => {
      queryClient.setQueryData<WorkOrderDetailDto>(queryKey, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          attachments: prev.attachments.filter((att) => att.id !== deletedId),
        };
      });
      if (lightboxAttachment?.id === deletedId) {
        setActiveDialog(null);
        setLightboxAttachment(null);
      }
    },
    onError: (err: ApiError) => {
      setPhotoError(err.message);
    },
    onSettled: (_data, _error, attachmentId) => {
      setDeletingAttachmentIds((prev) => {
        const next = new Set(prev);
        next.delete(attachmentId);
        return next;
      });
    },
  });

  const uploadSinglePendingPhoto = async (item: PendingPhotoUpload) => {
    setPendingUploads((prev) =>
      prev.map((p) =>
        p.id === item.id ? { ...p, status: 'uploading', error: null } : p,
      ),
    );
    try {
      const formData = new FormData();
      formData.append('file', item.file);
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(workOrderId)}/attachments`,
        { method: 'POST', body: formData },
      );
      if (!res.ok) {
        throw await readApiError(res, 'Upload failed. Please retry.');
      }
      const created = (await res.json()) as AttachmentDto;
      queryClient.setQueryData<WorkOrderDetailDto>(queryKey, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          attachments: [...prev.attachments, created],
        };
      });
      URL.revokeObjectURL(item.previewUrl);
      previewUrlsRef.current.delete(item.previewUrl);
      setPendingUploads((prev) => prev.filter((p) => p.id !== item.id));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Upload failed. Please retry.';
      setPendingUploads((prev) =>
        prev.map((p) =>
          p.id === item.id ? { ...p, status: 'error', error: message } : p,
        ),
      );
    }
  };

  const handlePhotoFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (selected.length === 0 || !order) return;

    setPhotoError(null);
    const currentCount = order.attachments.length + pendingUploads.length;
    const remainingSlots = MAX_ATTACHMENTS_PER_WORK_ORDER - currentCount;
    if (remainingSlots <= 0) {
      setPhotoError(
        `A work order can have at most ${MAX_ATTACHMENTS_PER_WORK_ORDER} photo attachments.`,
      );
      return;
    }

    const errors: string[] = [];
    const additions: PendingPhotoUpload[] = [];

    for (const file of selected) {
      if (additions.length >= remainingSlots) {
        errors.push(
          `Only ${MAX_ATTACHMENTS_PER_WORK_ORDER} photos can be attached per work order.`,
        );
        break;
      }
      if (!ALLOWED_MIME_SET.has(file.type)) {
        errors.push(
          `${file.name}: Only JPEG, PNG, and WebP images are supported.`,
        );
        continue;
      }
      if (file.size <= 0) {
        errors.push(`${file.name}: File cannot be empty.`);
        continue;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        errors.push(`${file.name}: Exceeds the 10 MB size limit.`);
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      additions.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        previewUrl,
        status: 'uploading',
        error: null,
      });
    }

    if (errors.length > 0) {
      setPhotoError(errors.join(' '));
    }
    if (additions.length > 0) {
      setPendingUploads((prev) => [...prev, ...additions]);
      void (async () => {
        for (const item of additions) {
          await uploadSinglePendingPhoto(item);
        }
      })();
    }
  };

  const dismissPendingUpload = (id: string) => {
    setPendingUploads((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((p) => p.id !== id);
    });
  };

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
  const isAssignedTech =
    role === Role.TECHNICIAN && order.assignee?.id === userId;
  const canExecuteTechOrManager = canManage || isAssignedTech;

  const canAssign =
    canManage && !terminal && order.status !== WorkOrderStatus.COMPLETED;
  const isReassign = order.status !== WorkOrderStatus.NEW;
  const canStart = isAssignedTech && order.status === WorkOrderStatus.ASSIGNED;
  const canHold =
    canExecuteTechOrManager && order.status === WorkOrderStatus.IN_PROGRESS;
  const canResume =
    canExecuteTechOrManager && order.status === WorkOrderStatus.ON_HOLD;
  const canComplete =
    isAssignedTech && order.status === WorkOrderStatus.IN_PROGRESS;
  const canVerify = canManage && order.status === WorkOrderStatus.COMPLETED;
  const canReject = canManage && order.status === WorkOrderStatus.COMPLETED;
  const canToggleChecklist =
    canExecuteTechOrManager && order.status === WorkOrderStatus.IN_PROGRESS;
  const isPreventive = order.source === WorkOrderSource.PREVENTIVE;
  const requiredChecklistItems = order.checklist.filter((item) => item.required);
  const requiredChecklistDone = requiredChecklistItems.filter(
    (item) => item.done,
  ).length;
  const requiredChecklistTotal = requiredChecklistItems.length;
  const remainingRequiredChecklist =
    requiredChecklistTotal - requiredChecklistDone;
  const requiredProgressPct =
    requiredChecklistTotal > 0
      ? Math.round((requiredChecklistDone / requiredChecklistTotal) * 100)
      : 100;

  const canCancel =
    !terminal &&
    (canManage ||
      (role === Role.REQUESTER &&
        order.status === WorkOrderStatus.NEW &&
        order.requester?.id === userId));

  const canDeleteAttachment = (att: AttachmentDto) =>
    canManage || (att.uploadedBy.id === userId && !terminal);

  const openLightbox = (att: AttachmentDto) => {
    setLightboxAttachment(att);
    setActiveDialog('lightbox');
  };

  const hasAnyAction =
    canStart ||
    canHold ||
    canResume ||
    canVerify ||
    canReject ||
    canAssign ||
    canCancel;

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

  const openHoldDialog = () => {
    setHoldError(null);
    setActiveDialog('hold');
  };

  const openRejectDialog = () => {
    setRejectError(null);
    setActiveDialog('reject');
  };

  const handleReloadLatest = async () => {
    const result = await refetch();
    if (!result.error) {
      setVersionConflict(false);
      setActionError(null);
    }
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

      {/* Inline 409 VERSION_CONFLICT reload banner preserving unsaved drafts */}
      {versionConflict && (
        <Alert
          className="border-sla-risk-border bg-sla-risk-bg text-sla-risk-text"
          data-testid="version-conflict-banner"
        >
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              This work order was updated by someone else. Reload to get the
              latest version. Your unsaved comment and completion note drafts
              will be kept.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleReloadLatest()}
              className="h-9 border-sla-risk-border bg-surface-card text-sla-risk-text hover:bg-sla-risk-bg"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload latest
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {actionError && (
        <Alert
          variant="destructive"
          className="bg-sla-breach-bg border-sla-breach-border text-sla-breach-text"
        >
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      {/* Header card */}
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold text-text-primary tabular-nums">
                {order.formattedNumber}
              </span>
              {isPreventive && <PreventivePill />}
              <StatusPill status={order.status} />
              <PriorityPill priority={order.priority} />
            </div>
            <SlaPill status={order.status} sla={order.sla} nowMs={nowMs} />
          </div>

          <h1 className="text-xl font-bold tracking-tight text-text-primary">
            {order.title}
          </h1>

          {isPreventive && (order.scheduledFor || order.scheduleTitle) && (
            <p className="text-xs text-text-secondary">
              {order.scheduledFor && (
                <>
                  Scheduled for{' '}
                  <span className="font-mono font-semibold text-text-primary tabular-nums">
                    {order.scheduledFor}
                  </span>
                </>
              )}
              {order.scheduledFor && order.scheduleTitle && ' · '}
              {order.scheduleTitle && (
                <>
                  Source:{' '}
                  {canManage ? (
                    <Link
                      href="/admin/schedules"
                      className="font-semibold text-primary hover:underline"
                    >
                      {order.scheduleTitle}
                    </Link>
                  ) : (
                    <span className="font-medium text-text-primary">
                      {order.scheduleTitle}
                    </span>
                  )}
                </>
              )}
            </p>
          )}

          {order.status === WorkOrderStatus.ON_HOLD && order.holdReason && (
            <div className="rounded-md border border-hold-border bg-hold-bg px-3 py-2 text-xs text-hold-text">
              <span className="font-semibold">On Hold:</span> {order.holdReason}
            </div>
          )}

          {hasAnyAction && (
            <div className="flex flex-wrap gap-2 pt-1">
              {canStart && (
                <Button
                  type="button"
                  disabled={startMutation.isPending}
                  onClick={() => startMutation.mutate()}
                  className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover"
                >
                  <Play className="h-4 w-4" />
                  {startMutation.isPending ? 'Starting…' : 'Start Work'}
                </Button>
              )}
              {canHold && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={openHoldDialog}
                  className="h-11"
                >
                  <Pause className="h-4 w-4" />
                  Put On Hold
                </Button>
              )}
              {canResume && (
                <Button
                  type="button"
                  disabled={resumeMutation.isPending}
                  onClick={() => resumeMutation.mutate()}
                  className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover"
                >
                  <Play className="h-4 w-4" />
                  {resumeMutation.isPending ? 'Resuming…' : 'Resume Work'}
                </Button>
              )}
              {canVerify && (
                <Button
                  type="button"
                  disabled={verifyMutation.isPending}
                  onClick={() => verifyMutation.mutate()}
                  className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {verifyMutation.isPending ? 'Verifying…' : 'Verify & Close'}
                </Button>
              )}
              {canReject && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={openRejectDialog}
                  className="h-11 border-sla-breach-border text-sla-breach-text hover:bg-sla-breach-bg"
                >
                  <RotateCcw className="h-4 w-4" />
                  Reject
                </Button>
              )}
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

          {/* Checklist */}
          <div ref={checklistCardRef}>
            <Card data-testid="checklist-card">
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
                <CardTitle>
                  {isPreventive ? 'Preventive Checklist' : 'Checklist'}
                </CardTitle>
                {requiredChecklistTotal > 0 && (
                  <span
                    className="font-mono text-xs font-semibold text-text-secondary tabular-nums"
                    data-testid="checklist-progress-label"
                  >
                    {requiredChecklistDone}/{requiredChecklistTotal} required
                    done
                  </span>
                )}
              </CardHeader>
              <CardContent className="space-y-3">
                {requiredChecklistTotal > 0 && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full bg-primary transition-all duration-200"
                      style={{ width: `${requiredProgressPct}%` }}
                    />
                  </div>
                )}

                {checklistError && (
                  <Alert
                    className={
                      checklistErrorTone === 'amber'
                        ? 'border-sla-risk-border bg-sla-risk-bg text-sla-risk-text'
                        : 'border-sla-breach-border bg-sla-breach-bg text-sla-breach-text'
                    }
                    data-testid="checklist-error-alert"
                  >
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>{checklistError}</AlertDescription>
                  </Alert>
                )}

                {order.checklist.length === 0 ? (
                  <p className="text-sm text-text-muted">No checklist items.</p>
                ) : (
                  <ul className="divide-y divide-border-subtle">
                    {order.checklist.map((item) => (
                      <li key={item.id}>
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-sm text-text-primary">
                          <input
                            type="checkbox"
                            checked={item.done}
                            disabled={
                              !canToggleChecklist ||
                              togglingItemIds.has(item.id)
                            }
                            onChange={(e) =>
                              toggleChecklistMutation.mutate({
                                itemId: item.id,
                                done: e.target.checked,
                              })
                            }
                            className="h-5 w-5 rounded border-border-default accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                          />
                          <span
                            className={
                              item.done
                                ? 'flex-1 text-text-muted line-through'
                                : 'flex-1'
                            }
                          >
                            {item.label}
                          </span>
                          {item.required && (
                            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-text-secondary">
                              Required
                            </span>
                          )}
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Completion Notes & Action */}
          {(canComplete || order.completionNotes) && (
            <Card>
              <CardHeader>
                <CardTitle>Completion</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {canComplete ? (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="completion-notes">
                        Completion notes (optional)
                      </Label>
                      <Textarea
                        id="completion-notes"
                        value={completionNotesDraft}
                        onChange={(e) =>
                          setCompletionNotesDraft(e.target.value)
                        }
                        placeholder="Summarize the work performed, readings, or parts replaced..."
                        rows={3}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      {remainingRequiredChecklist > 0 && (
                        <p
                          className="text-xs text-text-secondary"
                          data-testid="complete-gate-hint"
                        >
                          {remainingRequiredChecklist} required checklist{' '}
                          {remainingRequiredChecklist === 1 ? 'item' : 'items'}{' '}
                          remaining before Complete.
                        </p>
                      )}
                      <Button
                        type="button"
                        disabled={
                          completeMutation.isPending ||
                          remainingRequiredChecklist > 0
                        }
                        onClick={() => completeMutation.mutate()}
                        className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {completeMutation.isPending ? 'Completing…' : 'Complete'}
                      </Button>
                    </div>
                  </>
                ) : (
                  <p className="whitespace-pre-wrap text-sm text-text-primary leading-relaxed">
                    {order.completionNotes}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {/* Photos & Attachments */}
          <Card data-testid="photos-card">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
              <CardTitle>
                Photos ({order.attachments.length}/{MAX_ATTACHMENTS_PER_WORK_ORDER})
              </CardTitle>
              <div>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept={ALLOWED_ATTACHMENT_MIME_TYPES.join(',')}
                  multiple
                  disabled={
                    order.attachments.length + pendingUploads.length >=
                    MAX_ATTACHMENTS_PER_WORK_ORDER
                  }
                  onChange={handlePhotoFilesSelected}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={
                    order.attachments.length + pendingUploads.length >=
                    MAX_ATTACHMENTS_PER_WORK_ORDER
                  }
                  onClick={() => photoInputRef.current?.click()}
                  className="h-11"
                >
                  <ImagePlus className="h-4 w-4" />
                  Add photos
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {photoError && (
                <Alert
                  variant="destructive"
                  className="bg-sla-breach-bg border-sla-breach-border text-sla-breach-text"
                >
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{photoError}</AlertDescription>
                </Alert>
              )}

              {order.attachments.length === 0 && pendingUploads.length === 0 ? (
                <p className="text-sm text-text-muted">No photos attached.</p>
              ) : (
                <div
                  className="grid grid-cols-2 gap-3 sm:grid-cols-3"
                  data-testid="attachments-grid"
                >
                  {order.attachments.map((att) => (
                    <div
                      key={att.id}
                      className="overflow-hidden rounded-lg border border-border-default bg-surface-card"
                    >
                      <button
                        type="button"
                        onClick={() => openLightbox(att)}
                        className="block h-28 w-full overflow-hidden bg-surface-muted focus-visible:outline-2 focus-visible:outline-primary"
                        aria-label={`Preview ${att.fileName}`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/api${att.downloadUrl}`}
                          alt={att.fileName}
                          className="h-full w-full object-cover transition-transform hover:scale-105"
                        />
                      </button>
                      <div className="flex items-center justify-between gap-2 p-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-text-primary">
                            {att.fileName}
                          </p>
                          <p className="text-[11px] text-text-muted">
                            {formatBytes(att.sizeBytes)}
                          </p>
                        </div>
                        {canDeleteAttachment(att) && (
                          <button
                            type="button"
                            disabled={deletingAttachmentIds.has(att.id)}
                            onClick={() => deleteAttachmentMutation.mutate(att.id)}
                            aria-label={`Delete ${att.fileName}`}
                            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-sla-breach-bg hover:text-sla-breach-text disabled:opacity-50"
                          >
                            {deletingAttachmentIds.has(att.id) ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}

                  {pendingUploads.map((item) => (
                    <div
                      key={item.id}
                      className={`overflow-hidden rounded-lg border bg-surface-card ${
                        item.status === 'error'
                          ? 'border-sla-breach-border'
                          : 'border-border-default'
                      }`}
                    >
                      <div className="relative h-28 w-full bg-surface-muted">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="h-full w-full object-cover opacity-80"
                        />
                        {item.status === 'uploading' && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/45 text-white">
                            <Loader2 className="h-5 w-5 animate-spin" />
                          </div>
                        )}
                        {item.status === 'error' && (
                          <button
                            type="button"
                            onClick={() => dismissPendingUpload(item.id)}
                            aria-label={`Dismiss ${item.file.name}`}
                            className="absolute top-1.5 right-1.5 inline-flex h-11 w-11 items-center justify-center rounded-full bg-chrome-bar/80 text-chrome-foreground hover:bg-chrome-bar"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="space-y-1.5 p-2">
                        <p className="truncate text-xs font-medium text-text-primary">
                          {item.file.name}
                        </p>
                        {item.status === 'error' ? (
                          <>
                            <p className="text-[11px] font-medium text-sla-breach-text">
                              {item.error}
                            </p>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void uploadSinglePendingPhoto(item)}
                              className="h-11 w-full border-sla-breach-border text-sla-breach-text hover:bg-sla-breach-bg"
                            >
                              <RefreshCw className="h-3 w-3" />
                              Retry
                            </Button>
                          </>
                        ) : (
                          <p className="text-[11px] text-text-muted">Uploading…</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Comments */}
          <Card data-testid="comments-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-text-muted" />
                Comments ({order.comments.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {order.comments.length === 0 ? (
                <p className="text-sm text-text-muted">No comments yet.</p>
              ) : (
                <ul className="space-y-3" data-testid="comments-list">
                  {order.comments.map((comment) => (
                    <li
                      key={comment.id}
                      className="rounded-md border border-border-subtle bg-canvas/50 px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-text-primary">
                          {comment.author.name}
                        </span>
                        <span className="text-text-muted">
                          {formatDateTime(comment.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-text-primary leading-relaxed">
                        {comment.body}
                      </p>
                    </li>
                  ))}
                </ul>
              )}

              <div className="space-y-2 border-t border-border-subtle pt-3">
                {commentError && (
                  <Alert
                    variant="destructive"
                    className="bg-sla-breach-bg border-sla-breach-border text-sla-breach-text"
                  >
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>{commentError}</AlertDescription>
                  </Alert>
                )}
                <Label htmlFor="comment-draft" className="sr-only">
                  Add a comment
                </Label>
                <Textarea
                  id="comment-draft"
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  placeholder="Add an update or note (append-only)..."
                  maxLength={2000}
                  rows={3}
                />
                <div className="flex justify-end">
                  <Button
                    type="button"
                    disabled={
                      !commentDraft.trim() || addCommentMutation.isPending
                    }
                    onClick={() => addCommentMutation.mutate()}
                    className="h-10 bg-primary text-primary-foreground hover:bg-primary-hover"
                  >
                    {addCommentMutation.isPending ? 'Posting…' : 'Post Comment'}
                  </Button>
                </div>
              </div>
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

              <div className="space-y-2.5 border-t border-border-subtle pt-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                    <Clock className="h-3.5 w-3.5 text-primary" />
                    SLA Clocks
                  </div>
                  <span className="inline-flex items-center rounded-full border border-border-default bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-text-primary">
                    {order.sla.slaCalendar === CalendarKind.ALWAYS_ON
                      ? '24×7'
                      : 'Business Hours'}
                  </span>
                </div>
                <div className="text-[11px] text-text-muted">
                  Locked at creation
                </div>

                {/* Response SLA row */}
                <div className="rounded-md border border-border-subtle bg-canvas/60 px-2.5 py-2 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-text-primary">
                      Response
                    </span>
                    <SlaClockBadge status={order.sla.responseStatus} />
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-text-secondary">
                    <span>
                      Target:{' '}
                      <span className="font-mono font-semibold tabular-nums">
                        {formatSlaDuration(order.sla.responseTargetMinutes)}
                      </span>
                    </span>
                    <span>
                      Due:{' '}
                      <span className="font-mono tabular-nums">
                        {formatDateTime(order.sla.responseDueAt)}
                      </span>
                    </span>
                    {order.sla.respondedAt && (
                      <span>
                        Responded{' '}
                        <span className="font-mono tabular-nums">
                          {formatDateTime(order.sla.respondedAt)}
                        </span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Resolution SLA row */}
                <div className="rounded-md border border-border-subtle bg-canvas/60 px-2.5 py-2 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-text-primary">
                      Resolution
                    </span>
                    <SlaClockBadge
                      status={order.sla.status}
                      label={(() => {
                        const isTerminalResolved =
                          order.status === WorkOrderStatus.COMPLETED ||
                          order.status === WorkOrderStatus.VERIFIED;
                        if (
                          isTerminalResolved &&
                          order.sla.status === SlaStatus.BREACHED
                        ) {
                          return 'Breached · Late';
                        }
                        if (
                          (order.sla.status === SlaStatus.ON_TRACK ||
                            order.sla.status === SlaStatus.AT_RISK ||
                            order.sla.status === SlaStatus.BREACHED) &&
                          typeof order.sla.remainingWorkingMinutes === 'number'
                        ) {
                          const prefix =
                            order.sla.status === SlaStatus.ON_TRACK
                              ? 'On Track'
                              : order.sla.status === SlaStatus.AT_RISK
                                ? 'At Risk'
                                : 'Breached';
                          return `${prefix} · ${formatSlaDuration(order.sla.remainingWorkingMinutes)}`;
                        }
                        return undefined;
                      })()}
                    />
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-text-secondary">
                    <span>
                      Target:{' '}
                      <span className="font-mono font-semibold tabular-nums">
                        {formatSlaDuration(order.sla.resolutionTargetMinutes)}
                      </span>
                    </span>
                    <span>
                      Due:{' '}
                      <span className="font-mono tabular-nums">
                        {formatDateTime(order.sla.resolutionDueAt)}
                      </span>
                    </span>
                    {order.sla.resolvedAt && (
                      <span>
                        Resolved{' '}
                        <span className="font-mono tabular-nums">
                          {formatDateTime(order.sla.resolvedAt)}
                        </span>
                      </span>
                    )}
                  </div>
                </div>

                {(order.sla.pausedWorkingMinutes > 0 ||
                  order.status === WorkOrderStatus.ON_HOLD) && (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-border-subtle bg-canvas/60 px-2.5 py-1.5 text-[11px]">
                    <span className="text-text-secondary">
                      Paused time excluded
                    </span>
                    <span className="font-mono font-semibold text-text-primary tabular-nums">
                      {formatSlaDuration(order.sla.pausedWorkingMinutes)}
                    </span>
                  </div>
                )}

                {(() => {
                  const alerts: string[] = [];
                  if (order.sla.responseAtRiskNotifiedAt) {
                    alerts.push(
                      `Response at-risk alert sent · ${formatDateTime(order.sla.responseAtRiskNotifiedAt)}`,
                    );
                  }
                  if (order.sla.responseBreachedNotifiedAt) {
                    alerts.push(
                      `Response breach alert sent · ${formatDateTime(order.sla.responseBreachedNotifiedAt)}`,
                    );
                  }
                  if (order.sla.resolutionAtRiskNotifiedAt) {
                    alerts.push(
                      `At-risk alert sent · ${formatDateTime(order.sla.resolutionAtRiskNotifiedAt)}`,
                    );
                  }
                  if (order.sla.resolutionBreachedNotifiedAt) {
                    alerts.push(
                      `Breach alert sent · ${formatDateTime(order.sla.resolutionBreachedNotifiedAt)}`,
                    );
                  }
                  if (alerts.length === 0) return null;
                  return (
                    <div className="space-y-0.5 text-[11px] text-text-muted">
                      {alerts.map((msg) => (
                        <div key={msg} className="font-mono tabular-nums">
                          {msg}
                        </div>
                      ))}
                    </div>
                  );
                })()}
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
              <p className="text-xs text-text-muted">
                Changing priority does not reset SLA targets.
              </p>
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

      {/* Single-overlay Dialog: Put On Hold */}
      <Dialog
        open={activeDialog === 'hold'}
        onOpenChange={(open) => {
          if (!open) setActiveDialog(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Put On Hold</DialogTitle>
            <DialogDescription>
              Provide a reason for pausing{' '}
              <span className="font-mono font-semibold text-text-primary">
                {order.formattedNumber}
              </span>
              .
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            {holdError && (
              <Alert
                variant="destructive"
                className="bg-sla-breach-bg border-sla-breach-border text-sla-breach-text"
              >
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{holdError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="hold-reason">
                Reason <span className="text-sla-breach-text">*</span>
              </Label>
              <Textarea
                id="hold-reason"
                value={holdReason}
                onChange={(e) => setHoldReason(e.target.value)}
                placeholder="Hold reason is required..."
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
              Close
            </Button>
            <Button
              type="button"
              disabled={!holdReason.trim() || holdMutation.isPending}
              onClick={() => holdMutation.mutate()}
              className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover"
            >
              {holdMutation.isPending ? 'Saving…' : 'Put On Hold'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Single-overlay Dialog: Reject */}
      <Dialog
        open={activeDialog === 'reject'}
        onOpenChange={(open) => {
          if (!open) setActiveDialog(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Completed Work</DialogTitle>
            <DialogDescription>
              Returning{' '}
              <span className="font-mono font-semibold text-text-primary">
                {order.formattedNumber}
              </span>{' '}
              to In Progress requires a reason.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            {rejectError && (
              <Alert
                variant="destructive"
                className="bg-sla-breach-bg border-sla-breach-border text-sla-breach-text"
              >
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{rejectError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="reject-reason">
                Reason <span className="text-sla-breach-text">*</span>
              </Label>
              <Textarea
                id="reject-reason"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain what needs to be redone..."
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
              Close
            </Button>
            <Button
              type="button"
              disabled={!rejectReason.trim() || rejectMutation.isPending}
              onClick={() => rejectMutation.mutate()}
              className="h-11 bg-sla-breach-text text-white hover:bg-red-800"
            >
              {rejectMutation.isPending ? 'Rejecting…' : 'Confirm Reject'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Single-overlay Dialog: Photo Lightbox */}
      <Dialog
        open={activeDialog === 'lightbox' && Boolean(lightboxAttachment)}
        onOpenChange={(open) => {
          if (!open) {
            setActiveDialog(null);
            setLightboxAttachment(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-3xl">
          {lightboxAttachment && (
            <>
              <DialogHeader>
                <DialogTitle className="truncate pr-6">
                  {lightboxAttachment.fileName}
                </DialogTitle>
                <DialogDescription>
                  Uploaded by {lightboxAttachment.uploadedBy.name} ·{' '}
                  {formatBytes(lightboxAttachment.sizeBytes)} ·{' '}
                  {formatDateTime(lightboxAttachment.createdAt)}
                </DialogDescription>
              </DialogHeader>

              <div className="flex max-h-[70vh] items-center justify-center overflow-hidden rounded-md bg-canvas">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api${lightboxAttachment.downloadUrl}`}
                  alt={lightboxAttachment.fileName}
                  className="max-h-[70vh] w-auto object-contain"
                />
              </div>

              <DialogFooter className="sm:justify-between">
                <div>
                  {canDeleteAttachment(lightboxAttachment) && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={deletingAttachmentIds.has(lightboxAttachment.id)}
                      onClick={() =>
                        deleteAttachmentMutation.mutate(lightboxAttachment.id)
                      }
                      className="h-10 border-sla-breach-border text-sla-breach-text hover:bg-sla-breach-bg"
                    >
                      <Trash2 className="h-4 w-4" />
                      {deletingAttachmentIds.has(lightboxAttachment.id)
                        ? 'Deleting…'
                        : 'Delete photo'}
                    </Button>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10"
                  onClick={() => {
                    setActiveDialog(null);
                    setLightboxAttachment(null);
                  }}
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
