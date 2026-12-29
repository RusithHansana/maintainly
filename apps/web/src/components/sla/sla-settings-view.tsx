'use client';

import type {
  BusinessCalendarSettingDto,
  SlaPolicyDto,
  UpdateBusinessCalendarRequest,
  UpdateSlaPolicyRequest,
} from '@maintainly/contracts';
import { CalendarKind, Priority, Role } from '@maintainly/contracts/enums';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Clock, Info, Loader2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PRIORITY_LABEL, PriorityPill } from '@/components/work-orders/badges';

const DAYS: readonly { id: number; label: string }[] = [
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
  { id: 7, label: 'Sun' },
];

const PRIORITY_ORDER: readonly Priority[] = [
  Priority.CRITICAL,
  Priority.HIGH,
  Priority.MEDIUM,
  Priority.LOW,
];

const COMMON_TIME_ZONES: readonly string[] = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Colombo',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

const CALENDAR_LABEL: Record<CalendarKind, string> = {
  BUSINESS_HOURS: 'Business Hours',
  ALWAYS_ON: '24×7 Always On',
};

interface CalendarDraft {
  workingDays: number[];
  startTime: string;
  endTime: string;
  timeZone: string;
}

interface PolicyDraft {
  responseMinutes: string;
  resolutionMinutes: string;
  calendar: CalendarKind;
  atRiskThresholdPercent: string;
}

function minuteToTime(minute: number): string {
  // Native <input type="time"> only accepts 00:00–23:59; clamp 1440 so the input never blanks.
  const clamped = Math.max(0, Math.min(1439, minute));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function timeToMinute(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm)) return null;
  if (hh === 24 && mm === 0) return 1440;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

function formatDaySummary(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.length === 0) return 'No days selected';
  if (sorted.join(',') === '1,2,3,4,5') return 'Mon–Fri';
  if (sorted.join(',') === '1,2,3,4,5,6,7') return 'Mon–Sun';
  return sorted
    .map((id) => DAYS.find((d) => d.id === id)?.label ?? String(id))
    .join(', ');
}

function toCalendarDraft(dto: BusinessCalendarSettingDto): CalendarDraft {
  return {
    workingDays: [...dto.workingDays].sort((a, b) => a - b),
    startTime: minuteToTime(dto.startMinute),
    endTime: minuteToTime(dto.endMinute),
    timeZone: dto.timeZone,
  };
}

function toPolicyDraft(dto: SlaPolicyDto): PolicyDraft {
  return {
    responseMinutes: String(dto.responseMinutes),
    resolutionMinutes: String(dto.resolutionMinutes),
    calendar: dto.calendar,
    atRiskThresholdPercent: String(dto.atRiskThresholdPercent),
  };
}

function isCalendarDirty(
  draft: CalendarDraft,
  saved: BusinessCalendarSettingDto,
): boolean {
  const savedDays = [...saved.workingDays].sort((a, b) => a - b).join(',');
  const draftDays = [...draft.workingDays].sort((a, b) => a - b).join(',');
  return (
    draftDays !== savedDays ||
    draft.startTime !== minuteToTime(saved.startMinute) ||
    draft.endTime !== minuteToTime(saved.endMinute) ||
    draft.timeZone.trim() !== saved.timeZone
  );
}

function validateCalendar(draft: CalendarDraft): {
  dayError: string | null;
  timeError: string | null;
  tzError: string | null;
  payload: UpdateBusinessCalendarRequest | null;
} {
  const startMinute = timeToMinute(draft.startTime);
  const endMinute = timeToMinute(draft.endTime);
  const timeZone = draft.timeZone.trim();

  const dayError =
    draft.workingDays.length === 0 ? 'Select at least one working day.' : null;
  const timeError =
    startMinute === null || endMinute === null || endMinute <= startMinute
      ? 'End time must be after start time.'
      : null;
  const tzError = timeZone.length === 0 ? 'Enter a valid IANA timezone.' : null;

  if (dayError || timeError || tzError || startMinute === null || endMinute === null) {
    return { dayError, timeError, tzError, payload: null };
  }

  return {
    dayError: null,
    timeError: null,
    tzError: null,
    payload: {
      workingDays: [...draft.workingDays].sort((a, b) => a - b),
      startMinute,
      endMinute,
      timeZone,
    },
  };
}

function validatePolicy(draft: PolicyDraft): {
  error: string | null;
  resolutionInvalid: boolean;
  responseInvalid: boolean;
  thresholdInvalid: boolean;
  payload: UpdateSlaPolicyRequest | null;
} {
  const responseMinutes = Number(draft.responseMinutes);
  const resolutionMinutes = Number(draft.resolutionMinutes);
  const atRiskThresholdPercent = Number(draft.atRiskThresholdPercent);

  const responseInvalid =
    !Number.isInteger(responseMinutes) || responseMinutes <= 0;
  const thresholdInvalid =
    !Number.isInteger(atRiskThresholdPercent) ||
    atRiskThresholdPercent < 1 ||
    atRiskThresholdPercent > 99;
  const resolutionInvalid =
    !Number.isInteger(resolutionMinutes) ||
    resolutionMinutes <= 0 ||
    (!responseInvalid && resolutionMinutes < responseMinutes);

  if (responseInvalid) {
    return {
      error: 'Response target must be a positive whole number of minutes.',
      resolutionInvalid,
      responseInvalid,
      thresholdInvalid,
      payload: null,
    };
  }
  if (resolutionInvalid) {
    return {
      error: 'Resolution target must be at least the response target.',
      resolutionInvalid,
      responseInvalid,
      thresholdInvalid,
      payload: null,
    };
  }
  if (thresholdInvalid) {
    return {
      error: 'At-risk threshold must be between 1 and 99%.',
      resolutionInvalid,
      responseInvalid,
      thresholdInvalid,
      payload: null,
    };
  }

  return {
    error: null,
    resolutionInvalid: false,
    responseInvalid: false,
    thresholdInvalid: false,
    payload: {
      responseMinutes,
      resolutionMinutes,
      calendar: draft.calendar,
      atRiskThresholdPercent,
    },
  };
}

function isPolicyDirty(draft: PolicyDraft, saved: SlaPolicyDto): boolean {
  return (
    draft.responseMinutes !== String(saved.responseMinutes) ||
    draft.resolutionMinutes !== String(saved.resolutionMinutes) ||
    draft.calendar !== saved.calendar ||
    draft.atRiskThresholdPercent !== String(saved.atRiskThresholdPercent)
  );
}

async function fetchCalendar(): Promise<BusinessCalendarSettingDto> {
  const res = await fetch('/api/sla/calendar');
  if (!res.ok) {
    throw new Error(
      'SLA configuration is not initialized yet. Contact an Admin or run the database seed.',
    );
  }
  return (await res.json()) as BusinessCalendarSettingDto;
}

async function fetchPolicies(): Promise<SlaPolicyDto[]> {
  const res = await fetch('/api/sla/policies');
  if (!res.ok) {
    throw new Error(
      'SLA configuration is not initialized yet. Contact an Admin or run the database seed.',
    );
  }
  return (await res.json()) as SlaPolicyDto[];
}

export function SlaSettingsView({ role }: { role: Role }) {
  const queryClient = useQueryClient();
  const isAdmin = role === Role.ADMIN;

  const [calendarDraft, setCalendarDraft] = useState<CalendarDraft | null>(null);
  const [policyDrafts, setPolicyDrafts] = useState<
    Partial<Record<Priority, PolicyDraft>>
  >({});

  const [calendarBanner, setCalendarBanner] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [policyBanners, setPolicyBanners] = useState<
    Partial<Record<Priority, { kind: 'success' | 'error'; message: string }>>
  >({});

  const calendarQuery = useQuery({
    queryKey: ['sla-calendar'],
    queryFn: fetchCalendar,
  });

  const policiesQuery = useQuery({
    queryKey: ['sla-policies'],
    queryFn: fetchPolicies,
  });

  const saveCalendarMutation = useMutation({
    mutationFn: async (payload: UpdateBusinessCalendarRequest) => {
      const res = await fetch('/api/sla/calendar', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          message?: string;
        };
        throw new Error(
          body.message ??
            'Could not save changes. Check your connection and try again.',
        );
      }
      return (await res.json()) as BusinessCalendarSettingDto;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['sla-calendar'], updated);
      setCalendarDraft(toCalendarDraft(updated));
      setCalendarBanner({
        kind: 'success',
        message: 'Business-hours calendar saved. Applies to new work orders.',
      });
    },
    onError: (err: Error) => {
      setCalendarBanner({
        kind: 'error',
        message:
          err.message ||
          'Could not save changes. Check your connection and try again.',
      });
    },
  });

  const savePolicyMutation = useMutation({
    mutationFn: async ({
      priority,
      payload,
    }: {
      priority: Priority;
      payload: UpdateSlaPolicyRequest;
    }) => {
      const res = await fetch(`/api/sla/policies/${priority}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          message?: string;
        };
        throw new Error(
          body.message ??
            'Could not save changes. Check your connection and try again.',
        );
      }
      return (await res.json()) as SlaPolicyDto;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<SlaPolicyDto[]>(['sla-policies'], (prev) =>
        prev
          ? prev.map((p) => (p.priority === updated.priority ? updated : p))
          : [updated],
      );
      setPolicyDrafts((prev) => ({
        ...prev,
        [updated.priority]: toPolicyDraft(updated),
      }));
      setPolicyBanners((prev) => ({
        ...prev,
        [updated.priority]: {
          kind: 'success',
          message: `${PRIORITY_LABEL[updated.priority]} priority SLA saved. Applies to new work orders.`,
        },
      }));
    },
    onError: (err: Error, variables) => {
      setPolicyBanners((prev) => ({
        ...prev,
        [variables.priority]: {
          kind: 'error',
          message:
            err.message ||
            'Could not save changes. Check your connection and try again.',
        },
      }));
    },
  });

  const orderedPolicies = useMemo(() => {
    const map = new Map<Priority, SlaPolicyDto>();
    for (const p of policiesQuery.data ?? []) {
      map.set(p.priority, p);
    }
    return PRIORITY_ORDER.map((priority) => map.get(priority)).filter(
      (p): p is SlaPolicyDto => Boolean(p),
    );
  }, [policiesQuery.data]);

  const timeZoneOptions = (() => {
    const set = new Set<string>(COMMON_TIME_ZONES);
    if (calendarQuery.data?.timeZone) {
      set.add(calendarQuery.data.timeZone);
    }
    if (calendarDraft?.timeZone) {
      set.add(calendarDraft.timeZone);
    }
    return Array.from(set);
  })();

  const isLoading = calendarQuery.isLoading || policiesQuery.isLoading;
  const isError =
    calendarQuery.isError ||
    policiesQuery.isError ||
    (!isLoading && (!calendarQuery.data || orderedPolicies.length === 0));

  function handleRetry() {
    setCalendarDraft(null);
    setPolicyDrafts({});
    setCalendarBanner(null);
    setPolicyBanners({});
    void calendarQuery.refetch();
    void policiesQuery.refetch();
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="space-y-1">
          <Skeleton className="h-7 w-72" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-48" />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {DAYS.map((d) => (
                <Skeleton key={d.id} className="h-11 w-14" />
              ))}
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-48" />
          </CardHeader>
          <CardContent className="space-y-3">
            {[0, 1, 2, 3].map((row) => (
              <Skeleton key={row} className="h-12 w-full" />
            ))}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isError || !calendarQuery.data) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-text-primary">
            SLA Policies &amp; Business Hours
          </h1>
          <p className="text-sm text-text-secondary">
            Configure working hours and per-priority response and resolution
            targets.
          </p>
        </div>
        <Alert className="border-sla-breach-border bg-sla-breach-bg text-sla-breach-text">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>
              SLA configuration is not initialized yet. Contact an Admin or run
              the database seed.
            </span>
            <Button
              type="button"
              variant="outline"
              onClick={handleRetry}
              className="h-11 min-h-[44px] border-sla-breach-border bg-surface-card text-sla-breach-text hover:bg-sla-breach-bg"
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const savedCalendar = calendarQuery.data;
  const activeCalendarDraft = calendarDraft ?? toCalendarDraft(savedCalendar);
  const calValidation = validateCalendar(activeCalendarDraft);
  const calDirty = isCalendarDirty(activeCalendarDraft, savedCalendar);

  const calStartMin = timeToMinute(activeCalendarDraft.startTime);
  const calEndMin = timeToMinute(activeCalendarDraft.endTime);
  const calSummary =
    !calValidation.dayError &&
    !calValidation.timeError &&
    calStartMin !== null &&
    calEndMin !== null
      ? (() => {
          const hours = (calEndMin - calStartMin) / 60;
          const hoursLabel = Number.isInteger(hours)
            ? `${hours}h/day`
            : `${hours.toFixed(1)}h/day`;
          return `${formatDaySummary(activeCalendarDraft.workingDays)} · ${activeCalendarDraft.startTime}–${activeCalendarDraft.endTime} ${activeCalendarDraft.timeZone || 'UTC'} · ${hoursLabel}`;
        })()
      : 'Incomplete schedule';

  function toggleDay(dayId: number) {
    if (!isAdmin) return;
    setCalendarBanner(null);
    setCalendarDraft((prev) => {
      const base = prev ?? toCalendarDraft(savedCalendar);
      const exists = base.workingDays.includes(dayId);
      const nextDays = exists
        ? base.workingDays.filter((d) => d !== dayId)
        : [...base.workingDays, dayId].sort((a, b) => a - b);
      return { ...base, workingDays: nextDays };
    });
  }

  function updatePolicyDraft(
    priority: Priority,
    patch: Partial<PolicyDraft>,
    fallback: SlaPolicyDto,
  ) {
    if (!isAdmin) return;
    setPolicyBanners((prev) => ({ ...prev, [priority]: undefined }));
    setPolicyDrafts((prev) => {
      const current = prev[priority] ?? toPolicyDraft(fallback);
      return { ...prev, [priority]: { ...current, ...patch } };
    });
  }

  function handleSavePolicy(policy: SlaPolicyDto) {
    const draft = policyDrafts[policy.priority] ?? toPolicyDraft(policy);
    const validation = validatePolicy(draft);
    if (!validation.payload) return;
    savePolicyMutation.mutate({
      priority: policy.priority,
      payload: validation.payload,
    });
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-text-primary">
          SLA Policies &amp; Business Hours
        </h1>
        <p className="text-sm text-text-secondary">
          Configure working hours and per-priority response and resolution
          targets.
        </p>
      </div>

      {!isAdmin && (
        <Alert className="border-sla-track-border bg-sla-track-bg text-sla-track-text">
          <Info className="h-4 w-4" />
          <AlertDescription>
            Read-only view. Only Admins can edit SLA policies and business
            hours.
          </AlertDescription>
        </Alert>
      )}

      {/* Business-Hours Calendar Card */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <Clock className="h-4 w-4 text-primary" />
            Business-Hours Calendar
          </CardTitle>
          <span className="rounded-md border border-border-subtle bg-canvas px-2.5 py-1 font-mono text-xs font-semibold text-text-secondary tabular-nums">
            {calSummary}
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          {calendarBanner && (
            <Alert
              className={
                calendarBanner.kind === 'success'
                  ? 'border-sla-track-border bg-sla-track-bg text-sla-track-text'
                  : 'border-sla-breach-border bg-sla-breach-bg text-sla-breach-text'
              }
            >
              {calendarBanner.kind === 'success' ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <AlertCircle className="h-4 w-4" />
              )}
              <AlertDescription>{calendarBanner.message}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-1.5">
            <Label>Working days</Label>
            <div className="flex flex-wrap gap-2">
              {DAYS.map((day) => {
                const active = activeCalendarDraft.workingDays.includes(day.id);
                return (
                  <button
                    key={day.id}
                    type="button"
                    disabled={!isAdmin || saveCalendarMutation.isPending}
                    aria-pressed={active}
                    onClick={() => toggleDay(day.id)}
                    className={`inline-flex h-11 min-h-[44px] min-w-[52px] items-center justify-center rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 ${
                      active
                        ? 'border-primary bg-sla-track-bg text-sla-track-text'
                        : 'border-border-default bg-surface-card text-text-secondary hover:bg-canvas'
                    }`}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
            {calValidation.dayError && (
              <p className="text-xs font-medium text-sla-breach-text">
                {calValidation.dayError}
              </p>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="sla-cal-start">Start time</Label>
              <Input
                id="sla-cal-start"
                type="time"
                value={activeCalendarDraft.startTime}
                disabled={!isAdmin || saveCalendarMutation.isPending}
                onChange={(e) => {
                  setCalendarBanner(null);
                  setCalendarDraft((prev) => ({
                    ...(prev ?? toCalendarDraft(savedCalendar)),
                    startTime: e.target.value,
                  }));
                }}
                className="h-11 min-h-[44px] font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sla-cal-end">End time</Label>
              <Input
                id="sla-cal-end"
                type="time"
                value={activeCalendarDraft.endTime}
                disabled={!isAdmin || saveCalendarMutation.isPending}
                aria-invalid={Boolean(calValidation.timeError)}
                onChange={(e) => {
                  setCalendarBanner(null);
                  setCalendarDraft((prev) => ({
                    ...(prev ?? toCalendarDraft(savedCalendar)),
                    endTime: e.target.value,
                  }));
                }}
                className={`h-11 min-h-[44px] font-mono tabular-nums ${
                  calValidation.timeError
                    ? 'border-sla-breach-text bg-sla-breach-bg'
                    : ''
                }`}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sla-cal-tz">Time zone (IANA)</Label>
              <Select
                value={activeCalendarDraft.timeZone}
                disabled={!isAdmin || saveCalendarMutation.isPending}
                onValueChange={(value) => {
                  if (!value) return;
                  setCalendarBanner(null);
                  setCalendarDraft((prev) => ({
                    ...(prev ?? toCalendarDraft(savedCalendar)),
                    timeZone: value,
                  }));
                }}
              >
                <SelectTrigger
                  id="sla-cal-tz"
                  className="h-11 min-h-[44px] w-full font-mono text-xs"
                >
                  <SelectValue placeholder="Select timezone" />
                </SelectTrigger>
                <SelectContent>
                  {timeZoneOptions.map((tz) => (
                    <SelectItem key={tz} value={tz} className="font-mono text-xs">
                      {tz}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {calValidation.timeError && (
            <p className="text-xs font-medium text-sla-breach-text">
              {calValidation.timeError}
            </p>
          )}
          {calValidation.tzError && (
            <p className="text-xs font-medium text-sla-breach-text">
              {calValidation.tzError}
            </p>
          )}

          {isAdmin && (
            <div className="flex justify-end pt-1">
              <Button
                type="button"
                disabled={
                  !calDirty ||
                  !calValidation.payload ||
                  saveCalendarMutation.isPending
                }
                onClick={() => {
                  if (!calValidation.payload) return;
                  saveCalendarMutation.mutate(calValidation.payload);
                }}
                className="h-11 min-h-[44px] w-full bg-primary text-primary-foreground hover:bg-primary-hover md:w-auto"
              >
                {saveCalendarMutation.isPending ? (
                  <>
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  'Save Calendar'
                )}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Snapshot Isolation Notice */}
      <Alert className="border-border-default bg-surface-card text-text-secondary">
        <Info className="h-4 w-4" />
        <AlertDescription>
          Changes apply only to new work orders. Existing work orders keep the
          SLA targets they were created with.
        </AlertDescription>
      </Alert>

      {/* Per-Priority SLA Policies — Desktop Table */}
      <Card className="hidden md:block">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base font-semibold">
            Per-Priority SLA Policies
          </CardTitle>
          <span className="text-xs text-text-muted">Targets in minutes</span>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Priority</TableHead>
                  <TableHead>Response target (min)</TableHead>
                  <TableHead>Resolution target (min)</TableHead>
                  <TableHead>Calendar</TableHead>
                  <TableHead>At-risk threshold (%)</TableHead>
                  {isAdmin && (
                    <TableHead className="pr-4 text-right">Save</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {orderedPolicies.map((policy) => {
                  const draft =
                    policyDrafts[policy.priority] ?? toPolicyDraft(policy);
                  const validation = validatePolicy(draft);
                  const dirty = isPolicyDirty(draft, policy);
                  const savingThis =
                    savePolicyMutation.isPending &&
                    savePolicyMutation.variables?.priority === policy.priority;
                  const banner = policyBanners[policy.priority];

                  return (
                    <TableRow
                      key={policy.priority}
                      className={
                        dirty && isAdmin
                          ? 'border-l-2 border-l-primary'
                          : undefined
                      }
                    >
                      <TableCell className="pl-4 align-middle">
                        <div className="space-y-1">
                          <PriorityPill priority={policy.priority} />
                          {validation.error && (
                            <p className="max-w-[200px] text-xs font-medium text-sla-breach-text">
                              {validation.error}
                            </p>
                          )}
                          {banner && (
                            <p
                              className={`max-w-[220px] text-xs font-medium ${
                                banner.kind === 'success'
                                  ? 'text-sla-track-text'
                                  : 'text-sla-breach-text'
                              }`}
                            >
                              {banner.message}
                            </p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="align-middle">
                        <Input
                          type="number"
                          min={1}
                          aria-label={`${PRIORITY_LABEL[policy.priority]} response target minutes`}
                          value={draft.responseMinutes}
                          disabled={!isAdmin || savingThis}
                          onChange={(e) =>
                            updatePolicyDraft(
                              policy.priority,
                              { responseMinutes: e.target.value },
                              policy,
                            )
                          }
                          className={`h-11 min-h-[44px] w-28 font-mono tabular-nums ${
                            validation.responseInvalid
                              ? 'border-sla-breach-text bg-sla-breach-bg'
                              : ''
                          }`}
                        />
                      </TableCell>
                      <TableCell className="align-middle">
                        <Input
                          type="number"
                          min={1}
                          aria-label={`${PRIORITY_LABEL[policy.priority]} resolution target minutes`}
                          value={draft.resolutionMinutes}
                          disabled={!isAdmin || savingThis}
                          onChange={(e) =>
                            updatePolicyDraft(
                              policy.priority,
                              { resolutionMinutes: e.target.value },
                              policy,
                            )
                          }
                          className={`h-11 min-h-[44px] w-28 font-mono tabular-nums ${
                            validation.resolutionInvalid
                              ? 'border-sla-breach-text bg-sla-breach-bg'
                              : ''
                          }`}
                        />
                      </TableCell>
                      <TableCell className="align-middle">
                        <Select
                          value={draft.calendar}
                          disabled={!isAdmin || savingThis}
                          onValueChange={(value) => {
                            if (!value) return;
                            updatePolicyDraft(
                              policy.priority,
                              { calendar: value as CalendarKind },
                              policy,
                            );
                          }}
                        >
                          <SelectTrigger
                            aria-label={`${PRIORITY_LABEL[policy.priority]} calendar mode`}
                            className="h-11 min-h-[44px] w-44"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={CalendarKind.BUSINESS_HOURS}>
                              {CALENDAR_LABEL.BUSINESS_HOURS}
                            </SelectItem>
                            <SelectItem value={CalendarKind.ALWAYS_ON}>
                              {CALENDAR_LABEL.ALWAYS_ON}
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="align-middle">
                        <Input
                          type="number"
                          min={1}
                          max={99}
                          aria-label={`${PRIORITY_LABEL[policy.priority]} at-risk threshold percent`}
                          value={draft.atRiskThresholdPercent}
                          disabled={!isAdmin || savingThis}
                          onChange={(e) =>
                            updatePolicyDraft(
                              policy.priority,
                              { atRiskThresholdPercent: e.target.value },
                              policy,
                            )
                          }
                          className={`h-11 min-h-[44px] w-20 font-mono tabular-nums ${
                            validation.thresholdInvalid
                              ? 'border-sla-breach-text bg-sla-breach-bg'
                              : ''
                          }`}
                        />
                      </TableCell>
                      {isAdmin && (
                        <TableCell className="pr-4 text-right align-middle">
                          <Button
                            type="button"
                            disabled={
                              !dirty || !validation.payload || savingThis
                            }
                            onClick={() => handleSavePolicy(policy)}
                            className="h-11 min-h-[44px] bg-primary text-primary-foreground hover:bg-primary-hover"
                          >
                            {savingThis ? (
                              <>
                                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                                Saving...
                              </>
                            ) : (
                              'Save'
                            )}
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Per-Priority SLA Policies — Mobile Stacked Cards */}
      <div className="space-y-3 md:hidden">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-text-primary">
            Per-Priority SLA Policies
          </h2>
          <span className="text-xs text-text-muted">Targets in minutes</span>
        </div>

        {orderedPolicies.map((policy) => {
          const draft = policyDrafts[policy.priority] ?? toPolicyDraft(policy);
          const validation = validatePolicy(draft);
          const dirty = isPolicyDirty(draft, policy);
          const savingThis =
            savePolicyMutation.isPending &&
            savePolicyMutation.variables?.priority === policy.priority;
          const banner = policyBanners[policy.priority];

          return (
            <Card
              key={policy.priority}
              className={
                dirty && isAdmin ? 'border-l-2 border-l-primary' : undefined
              }
            >
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-sm font-semibold">
                  <PriorityPill priority={policy.priority} />
                  {dirty && isAdmin && (
                    <span className="text-xs font-medium text-primary">
                      Unsaved
                    </span>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor={`mob-resp-${policy.priority}`}>
                      Response (min)
                    </Label>
                    <Input
                      id={`mob-resp-${policy.priority}`}
                      type="number"
                      min={1}
                      value={draft.responseMinutes}
                      disabled={!isAdmin || savingThis}
                      onChange={(e) =>
                        updatePolicyDraft(
                          policy.priority,
                          { responseMinutes: e.target.value },
                          policy,
                        )
                      }
                      className={`h-11 min-h-[44px] font-mono tabular-nums ${
                        validation.responseInvalid
                          ? 'border-sla-breach-text bg-sla-breach-bg'
                          : ''
                      }`}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`mob-res-${policy.priority}`}>
                      Resolution (min)
                    </Label>
                    <Input
                      id={`mob-res-${policy.priority}`}
                      type="number"
                      min={1}
                      value={draft.resolutionMinutes}
                      disabled={!isAdmin || savingThis}
                      onChange={(e) =>
                        updatePolicyDraft(
                          policy.priority,
                          { resolutionMinutes: e.target.value },
                          policy,
                        )
                      }
                      className={`h-11 min-h-[44px] font-mono tabular-nums ${
                        validation.resolutionInvalid
                          ? 'border-sla-breach-text bg-sla-breach-bg'
                          : ''
                      }`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor={`mob-cal-${policy.priority}`}>Calendar</Label>
                    <Select
                      value={draft.calendar}
                      disabled={!isAdmin || savingThis}
                      onValueChange={(value) => {
                        if (!value) return;
                        updatePolicyDraft(
                          policy.priority,
                          { calendar: value as CalendarKind },
                          policy,
                        );
                      }}
                    >
                      <SelectTrigger
                        id={`mob-cal-${policy.priority}`}
                        className="h-11 min-h-[44px] w-full"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={CalendarKind.BUSINESS_HOURS}>
                          {CALENDAR_LABEL.BUSINESS_HOURS}
                        </SelectItem>
                        <SelectItem value={CalendarKind.ALWAYS_ON}>
                          {CALENDAR_LABEL.ALWAYS_ON}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`mob-thr-${policy.priority}`}>
                      At-risk (%)
                    </Label>
                    <Input
                      id={`mob-thr-${policy.priority}`}
                      type="number"
                      min={1}
                      max={99}
                      value={draft.atRiskThresholdPercent}
                      disabled={!isAdmin || savingThis}
                      onChange={(e) =>
                        updatePolicyDraft(
                          policy.priority,
                          { atRiskThresholdPercent: e.target.value },
                          policy,
                        )
                      }
                      className={`h-11 min-h-[44px] font-mono tabular-nums ${
                        validation.thresholdInvalid
                          ? 'border-sla-breach-text bg-sla-breach-bg'
                          : ''
                      }`}
                    />
                  </div>
                </div>

                {validation.error && (
                  <p className="text-xs font-medium text-sla-breach-text">
                    {validation.error}
                  </p>
                )}
                {banner && (
                  <p
                    className={`text-xs font-medium ${
                      banner.kind === 'success'
                        ? 'text-sla-track-text'
                        : 'text-sla-breach-text'
                    }`}
                  >
                    {banner.message}
                  </p>
                )}

                {isAdmin && (
                  <Button
                    type="button"
                    disabled={!dirty || !validation.payload || savingThis}
                    onClick={() => handleSavePolicy(policy)}
                    className="h-11 min-h-[44px] w-full bg-primary text-primary-foreground hover:bg-primary-hover"
                  >
                    {savingThis ? (
                      <>
                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      'Save'
                    )}
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
