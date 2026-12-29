'use client';

import type {
  AssetDto,
  ChecklistTemplateItem,
  MaintenanceScheduleDto,
} from '@maintainly/contracts';
import {
  AssetStatus,
  IntervalUnit,
  Priority,
} from '@maintainly/contracts/enums';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';

interface ScheduleSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'create' | 'edit' | 'view';
  schedule: MaintenanceScheduleDto | null;
  assets: AssetDto[];
  readOnly: boolean;
}

const PRIORITIES = Object.values(Priority);

/**
 * Pure ISO calendar subtraction matching ScheduleCalculator (`nextDueDate - leadTimeDays`).
 */
export function computeGenerationDate(
  nextDueDate: string,
  leadTimeDays: number,
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDueDate)) return null;
  const parsed = Number(leadTimeDays);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 365) return null;
  const [y, m, d] = nextDueDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return null;
  dt.setUTCDate(dt.getUTCDate() - Math.floor(parsed));
  return dt.toISOString().slice(0, 10);
}

function defaultNextDueDate(): string {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() + 7);
  return dt.toISOString().slice(0, 10);
}

export function ScheduleSheet({
  open,
  onOpenChange,
  mode,
  schedule,
  assets,
  readOnly,
}: ScheduleSheetProps) {
  const formKey = `${mode}:${schedule?.id ?? 'new'}:${open ? 'open' : 'closed'}`;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open && (
        <ScheduleSheetBody
          key={formKey}
          onOpenChange={onOpenChange}
          mode={mode}
          schedule={schedule}
          assets={assets}
          readOnly={readOnly}
        />
      )}
    </Sheet>
  );
}

function ScheduleSheetBody({
  onOpenChange,
  mode,
  schedule,
  assets,
  readOnly,
}: Omit<ScheduleSheetProps, 'open'>) {
  const queryClient = useQueryClient();
  const isCreate = mode === 'create';
  const isDisabled = readOnly || mode === 'view';

  const firstActiveAsset = assets.find((a) => a.status !== AssetStatus.RETIRED);

  const [assetId, setAssetId] = useState(() =>
    isCreate || !schedule ? (firstActiveAsset?.id ?? '') : schedule.assetId,
  );
  const [title, setTitle] = useState(() =>
    isCreate || !schedule ? '' : schedule.title,
  );
  const [description, setDescription] = useState(() =>
    isCreate || !schedule ? '' : (schedule.description ?? ''),
  );
  const [priority, setPriority] = useState<Priority>(() =>
    isCreate || !schedule ? Priority.MEDIUM : schedule.priority,
  );
  const [nextDueDate, setNextDueDate] = useState(() =>
    isCreate || !schedule ? defaultNextDueDate() : schedule.nextDueDate,
  );
  const [intervalValue, setIntervalValue] = useState(() =>
    isCreate || !schedule ? '1' : String(schedule.intervalValue),
  );
  const [intervalUnit, setIntervalUnit] = useState<IntervalUnit>(() =>
    isCreate || !schedule ? IntervalUnit.MONTH : schedule.intervalUnit,
  );
  const [leadTimeDays, setLeadTimeDays] = useState(() =>
    isCreate || !schedule ? '7' : String(schedule.leadTimeDays),
  );
  const [active, setActive] = useState(() =>
    isCreate || !schedule ? true : schedule.active,
  );
  const [checklist, setChecklist] = useState<ChecklistTemplateItem[]>(() =>
    isCreate || !schedule
      ? [{ label: 'Inspect asset condition', required: true }]
      : schedule.checklistTemplate.map((item) => ({
          label: item.label,
          required: item.required,
        })),
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitErrorTone, setSubmitErrorTone] = useState<'red' | 'amber'>('red');

  const generationDate = computeGenerationDate(
    nextDueDate,
    Number(leadTimeDays),
  );

  const selectedAsset = assets.find((a) => a.id === assetId);
  const isEditingRetiredAsset =
    !isCreate &&
    (schedule?.assetStatus === AssetStatus.RETIRED ||
      selectedAsset?.status === AssetStatus.RETIRED);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const trimmedTitle = title.trim();
      const trimmedDesc = description.trim();
      const parsedInterval = Number(intervalValue);
      const parsedLead = Number(leadTimeDays);
      const cleanedChecklist = checklist
        .map((item) => ({
          label: item.label.trim(),
          required: item.required,
        }))
        .filter((item) => item.label.length > 0);

      const url = isCreate
        ? '/api/maintenance/schedules'
        : `/api/maintenance/schedules/${encodeURIComponent(schedule!.id)}`;

      const payload = isCreate
        ? {
            assetId,
            title: trimmedTitle,
            description: trimmedDesc ? trimmedDesc : null,
            priority,
            intervalValue: parsedInterval,
            intervalUnit,
            leadTimeDays: parsedLead,
            nextDueDate,
            checklistTemplate: cleanedChecklist,
            active: true,
          }
        : {
            title: trimmedTitle,
            description: trimmedDesc ? trimmedDesc : null,
            priority,
            intervalValue: parsedInterval,
            intervalUnit,
            leadTimeDays: parsedLead,
            nextDueDate,
            checklistTemplate: cleanedChecklist,
            active,
          };

      const res = await fetch(url, {
        method: isCreate ? 'POST' : 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const body = (await res.json().catch(() => null)) as
        | (MaintenanceScheduleDto & { message?: string; code?: string })
        | null;

      if (!res.ok) {
        const err = new Error(
          body?.message ?? 'Could not save maintenance schedule.',
        ) as Error & { status?: number; code?: string };
        err.status = res.status;
        err.code = body?.code;
        throw err;
      }

      return body as MaintenanceScheduleDto;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['maintenance-schedules'],
      });
      onOpenChange(false);
    },
    onError: (err: Error & { status?: number; code?: string }) => {
      setSubmitErrorTone(
        err.status === 409 && err.code === 'ASSET_RETIRED' ? 'amber' : 'red',
      );
      setSubmitError(err.message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isDisabled) return;

    const errors: Record<string, string> = {};
    if (isCreate && !assetId) {
      errors.assetId = 'Select an active asset.';
    }
    if (!title.trim()) {
      errors.title = 'Schedule title is required.';
    } else if (title.trim().length > 200) {
      errors.title = 'Schedule title must be 200 characters or fewer.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDueDate)) {
      errors.nextDueDate = 'Enter a valid YYYY-MM-DD date.';
    }
    const parsedInterval = Number(intervalValue);
    if (!Number.isInteger(parsedInterval) || parsedInterval < 1) {
      errors.intervalValue = 'Interval must be a whole number of at least 1.';
    }
    const parsedLead = Number(leadTimeDays);
    if (!Number.isInteger(parsedLead) || parsedLead < 0 || parsedLead > 365) {
      errors.leadTimeDays = 'Lead time must be between 0 and 365 days.';
    }

    const tooLongItem = checklist.find((item) => item.label.trim().length > 200);
    if (tooLongItem) {
      errors.checklist = 'Checklist items must be 200 characters or fewer.';
    }

    setFieldErrors(errors);
    setSubmitError(null);
    if (Object.keys(errors).length > 0) {
      return;
    }

    saveMutation.mutate();
  };

  const addChecklistRow = () => {
    setChecklist((prev) => [...prev, { label: '', required: true }]);
  };

  const removeChecklistRow = (index: number) => {
    setChecklist((prev) => prev.filter((_, idx) => idx !== index));
  };

  const updateChecklistRow = (
    index: number,
    patch: Partial<ChecklistTemplateItem>,
  ) => {
    setChecklist((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
  };

  const heading = isCreate
    ? 'New maintenance schedule'
    : isDisabled
      ? 'Schedule details (Read-only)'
      : 'Edit maintenance schedule';

  return (
      <SheetContent
        side="right"
        className="w-full p-0 data-[side=right]:sm:max-w-[500px] sm:max-w-[500px] flex flex-col gap-0"
      >
        <SheetHeader className="border-b border-border-default px-5 py-4">
          <SheetTitle className="text-base font-bold text-text-primary">
            {heading}
          </SheetTitle>
          <SheetDescription className="text-xs text-text-secondary">
            Automatically generates preventive work orders ahead of the due date.
          </SheetDescription>
        </SheetHeader>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col"
          noValidate
        >
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {isEditingRetiredAsset && (
              <Alert
                className="border-sla-risk-border bg-sla-risk-bg text-sla-risk-text"
                data-testid="retired-asset-warning"
              >
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  <strong>Asset is retired.</strong> Nightly generation will skip
                  this schedule until it is paused.
                </AlertDescription>
              </Alert>
            )}

            {submitError && (
              <Alert
                className={
                  submitErrorTone === 'amber'
                    ? 'border-sla-risk-border bg-sla-risk-bg text-sla-risk-text'
                    : 'border-sla-breach-border bg-sla-breach-bg text-sla-breach-text'
                }
                data-testid="schedule-sheet-error"
              >
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            )}

            {/* Asset picker */}
            <div className="space-y-1.5">
              <Label htmlFor="schedule-asset">
                Asset <span className="text-sla-breach-text">*</span>
              </Label>
              <select
                id="schedule-asset"
                value={assetId}
                disabled={isDisabled || !isCreate}
                onChange={(e) => setAssetId(e.target.value)}
                className="h-11 w-full rounded-md border border-input bg-surface-card px-3 text-sm text-text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 sm:h-10"
              >
                {isCreate && assets.length === 0 && (
                  <option value="">No assets available</option>
                )}
                {assets.map((asset) => {
                  const isRetired = asset.status === AssetStatus.RETIRED;
                  return (
                    <option
                      key={asset.id}
                      value={asset.id}
                      disabled={isCreate && isRetired}
                    >
                      {asset.name} · {asset.locationName}{' '}
                      {isRetired
                        ? '(Retired — unavailable)'
                        : `(${asset.status === AssetStatus.ACTIVE ? 'Active' : asset.status})`}
                    </option>
                  );
                })}
                {!isCreate &&
                  schedule &&
                  !assets.some((a) => a.id === schedule.assetId) && (
                    <option value={schedule.assetId}>
                      {schedule.assetName} · {schedule.locationName}
                      {schedule.assetStatus === AssetStatus.RETIRED
                        ? ' (Retired — unavailable)'
                        : ''}
                    </option>
                  )}
              </select>
              {fieldErrors.assetId ? (
                <p className="text-xs font-medium text-sla-breach-text">
                  {fieldErrors.assetId}
                </p>
              ) : (
                <p className="text-[11px] text-text-muted">
                  Retired assets cannot be attached to new schedules.
                </p>
              )}
            </div>

            {/* Title */}
            <div className="space-y-1.5">
              <Label htmlFor="schedule-title">
                Schedule title <span className="text-sla-breach-text">*</span>
              </Label>
              <Input
                id="schedule-title"
                value={title}
                disabled={isDisabled}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Quarterly Chiller Service"
                className="h-11 sm:h-10"
              />
              {fieldErrors.title && (
                <p className="text-xs font-medium text-sla-breach-text">
                  {fieldErrors.title}
                </p>
              )}
            </div>

            {/* Instructions */}
            <div className="space-y-1.5">
              <Label htmlFor="schedule-description">
                Instructions (optional)
              </Label>
              <Textarea
                id="schedule-description"
                value={description}
                disabled={isDisabled}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Key safety notes or scope included on generated work orders."
                rows={3}
              />
            </div>

            {/* Priority + Next due date */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="schedule-priority">Priority</Label>
                <select
                  id="schedule-priority"
                  value={priority}
                  disabled={isDisabled}
                  onChange={(e) => setPriority(e.target.value as Priority)}
                  className="h-11 w-full rounded-md border border-input bg-surface-card px-3 text-sm text-text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 sm:h-10"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="schedule-due-date">
                  Next due date <span className="text-sla-breach-text">*</span>
                </Label>
                <Input
                  id="schedule-due-date"
                  type="date"
                  value={nextDueDate}
                  disabled={isDisabled}
                  onChange={(e) => setNextDueDate(e.target.value)}
                  className="h-11 sm:h-10"
                />
                {fieldErrors.nextDueDate && (
                  <p className="text-xs font-medium text-sla-breach-text">
                    {fieldErrors.nextDueDate}
                  </p>
                )}
              </div>
            </div>

            {/* Repeat every + Lead time */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="schedule-interval-value">Repeat every</Label>
                <div className="flex gap-2">
                  <Input
                    id="schedule-interval-value"
                    type="number"
                    min={1}
                    value={intervalValue}
                    disabled={isDisabled}
                    onChange={(e) => setIntervalValue(e.target.value)}
                    className="h-11 w-20 sm:h-10"
                  />
                  <select
                    aria-label="Interval unit"
                    value={intervalUnit}
                    disabled={isDisabled}
                    onChange={(e) =>
                      setIntervalUnit(e.target.value as IntervalUnit)
                    }
                    className="h-11 flex-1 rounded-md border border-input bg-surface-card px-3 text-sm text-text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 sm:h-10"
                  >
                    <option value={IntervalUnit.DAY}>Days</option>
                    <option value={IntervalUnit.MONTH}>Months</option>
                  </select>
                </div>
                {fieldErrors.intervalValue && (
                  <p className="text-xs font-medium text-sla-breach-text">
                    {fieldErrors.intervalValue}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="schedule-lead-time">Lead time (days)</Label>
                <Input
                  id="schedule-lead-time"
                  type="number"
                  min={0}
                  max={365}
                  value={leadTimeDays}
                  disabled={isDisabled}
                  onChange={(e) => setLeadTimeDays(e.target.value)}
                  className="h-11 sm:h-10"
                />
                {fieldErrors.leadTimeDays ? (
                  <p className="text-xs font-medium text-sla-breach-text">
                    {fieldErrors.leadTimeDays}
                  </p>
                ) : generationDate ? (
                  <p
                    className="text-[11px] text-text-muted"
                    data-testid="lead-time-preview"
                  >
                    Generates work order on{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {generationDate}
                    </span>
                  </p>
                ) : null}
              </div>
            </div>

            {/* Checklist template builder */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label>Checklist template</Label>
                {!isDisabled && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addChecklistRow}
                    className="h-9"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add item
                  </Button>
                )}
              </div>
              <p className="text-[11px] text-text-muted">
                Required items block Technicians from completing the work order
                until checked.
              </p>
              {fieldErrors.checklist && (
                <p className="text-xs font-medium text-sla-breach-text">
                  {fieldErrors.checklist}
                </p>
              )}
              <div className="space-y-2 rounded-lg border border-border-default bg-canvas/50 p-2.5">
                {checklist.length === 0 ? (
                  <p className="py-1 text-xs text-text-muted">
                    No checklist items yet.
                  </p>
                ) : (
                  checklist.map((item, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <span className="w-5 shrink-0 font-mono text-xs font-semibold text-text-muted tabular-nums">
                        {index + 1}.
                      </span>
                      <Input
                        value={item.label}
                        disabled={isDisabled}
                        onChange={(e) =>
                          updateChecklistRow(index, { label: e.target.value })
                        }
                        placeholder="Checklist step..."
                        maxLength={200}
                        aria-label={`Checklist item ${index + 1}`}
                        className="h-10 flex-1 bg-surface-card text-sm"
                      />
                      <label className="flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 text-xs text-text-secondary">
                        <input
                          type="checkbox"
                          checked={item.required}
                          disabled={isDisabled}
                          onChange={(e) =>
                            updateChecklistRow(index, {
                              required: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded border-border-default accent-primary disabled:cursor-not-allowed"
                        />
                        Req
                      </label>
                      {!isDisabled && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => removeChecklistRow(index)}
                          aria-label={`Remove checklist item ${index + 1}`}
                          className="h-10 w-10 shrink-0 text-text-muted hover:text-sla-breach-text"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Active toggle (edit/view mode) */}
            {!isCreate && (
              <div className="flex items-center justify-between gap-3 rounded-md border border-border-default bg-canvas/50 p-3">
                <div>
                  <div className="text-sm font-semibold text-text-primary">
                    Schedule active
                  </div>
                  <p className="text-[11px] text-text-muted">
                    Paused schedules stay in history and skip future runs.
                  </p>
                </div>
                <input
                  id="schedule-active"
                  type="checkbox"
                  checked={active}
                  disabled={isDisabled}
                  onChange={(e) => setActive(e.target.checked)}
                  aria-label="Schedule active"
                  className="h-5 w-5 rounded border-border-default accent-primary disabled:cursor-not-allowed"
                />
              </div>
            )}
          </div>

          <SheetFooter className="flex-row justify-end gap-2 border-t border-border-default bg-canvas/40 px-5 py-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="h-11 sm:h-10"
            >
              {isDisabled ? 'Close' : 'Cancel'}
            </Button>
            {!isDisabled && (
              <Button
                type="submit"
                disabled={saveMutation.isPending}
                className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover sm:h-10"
              >
                {saveMutation.isPending ? 'Saving…' : 'Save schedule'}
              </Button>
            )}
          </SheetFooter>
        </form>
      </SheetContent>
  );
}
