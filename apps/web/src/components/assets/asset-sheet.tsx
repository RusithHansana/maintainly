'use client';

import type { AssetDto, AssetTypeDto, LocationDto } from '@maintainly/contracts';
import { AssetStatus } from '@maintainly/contracts/enums';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';

const STATUS_OPTIONS: { value: AssetStatus; label: string }[] = [
  { value: AssetStatus.ACTIVE, label: 'Active' },
  { value: AssetStatus.UNDER_MAINTENANCE, label: 'Under maintenance' },
  { value: AssetStatus.OUT_OF_SERVICE, label: 'Out of service' },
  { value: AssetStatus.RETIRED, label: 'Retired' },
];

interface AssetSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: AssetDto | null;
  defaultLocationId: string | null;
  locations: LocationDto[];
  assetTypes: AssetTypeDto[];
}

export function AssetSheet({
  open,
  onOpenChange,
  editing,
  defaultLocationId,
  locations,
  assetTypes,
}: AssetSheetProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [assetTypeId, setAssetTypeId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [installDate, setInstallDate] = useState('');
  const [status, setStatus] = useState<AssetStatus>(AssetStatus.ACTIVE);
  const [formError, setFormError] = useState<string | null>(null);

  const [addingType, setAddingType] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [typeError, setTypeError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    setFormError(null);
    setAddingType(false);
    setNewTypeName('');
    setTypeError(null);
    if (editing) {
      setName(editing.name);
      setAssetTypeId(editing.assetTypeId);
      setLocationId(editing.locationId);
      setSerialNumber(editing.serialNumber ?? '');
      setInstallDate(editing.installDate ?? '');
      setStatus(editing.status);
    } else {
      setName('');
      setAssetTypeId(assetTypes[0]?.id ?? '');
      setLocationId(defaultLocationId ?? locations[0]?.id ?? '');
      setSerialNumber('');
      setInstallDate('');
      setStatus(AssetStatus.ACTIVE);
    }
  }, [open, editing, defaultLocationId, locations, assetTypes]);

  const createTypeMutation = useMutation({
    mutationFn: async (typeName: string) => {
      const trimmed = typeName.trim();
      if (!trimmed) {
        throw new Error('Asset type name is required.');
      }
      const res = await fetch('/api/asset-types', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message ?? 'Could not create asset type.');
      }
      return (await res.json()) as AssetTypeDto;
    },
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['asset-types'] });
      setAssetTypeId(created.id);
      setNewTypeName('');
      setAddingType(false);
      setTypeError(null);
    },
    onError: (err: Error) => {
      setTypeError(err.message);
    },
  });

  const saveAssetMutation = useMutation({
    mutationFn: async () => {
      const trimmedName = name.trim();
      if (!trimmedName) throw new Error('Name is required.');
      if (!assetTypeId) throw new Error('Select an asset type.');
      if (!locationId) throw new Error('Select a location.');

      const payload = {
        name: trimmedName,
        assetTypeId,
        locationId,
        serialNumber: serialNumber.trim().length > 0 ? serialNumber.trim() : null,
        installDate: installDate.trim().length > 0 ? installDate.trim() : null,
        status,
      };

      const res = await fetch(editing ? `/api/assets/${editing.id}` : '/api/assets', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message ?? 'Could not save asset.');
      }
      return (await res.json()) as AssetDto;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['assets'] });
      onOpenChange(false);
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    saveAssetMutation.mutate();
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-[420px] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{editing ? 'Edit asset' : 'Add asset'}</SheetTitle>
          <SheetDescription>
            {editing
              ? 'Update asset details or retire it without deleting history.'
              : 'Register equipment at a facility location.'}
          </SheetDescription>
        </SheetHeader>

        <form id="asset-form" onSubmit={handleSubmit} className="px-4 space-y-4">
          {formError && (
            <Alert variant="destructive">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="asset-name">Name</Label>
            <Input
              id="asset-name"
              className="h-11"
              placeholder="e.g. Rooftop HVAC Unit 1"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>Asset type</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-primary hover:text-primary-hover"
                onClick={() => {
                  setTypeError(null);
                  setAddingType((prev) => !prev);
                }}
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add type
              </Button>
            </div>

            <Select
              value={assetTypeId}
              items={assetTypes.map((t) => ({ value: t.id, label: t.name }))}
              onValueChange={(value) => {
                if (value) setAssetTypeId(value);
              }}
            >
              <SelectTrigger className="w-full h-11">
                <SelectValue placeholder="Select asset type" />
              </SelectTrigger>
              <SelectContent>
                {assetTypes.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {addingType && (
              <div className="rounded-md border border-border-default bg-canvas p-3 space-y-2">
                <div className="flex gap-2">
                  <Input
                    className="h-9 bg-surface-card"
                    placeholder="New type name (e.g. Chiller)"
                    value={newTypeName}
                    onChange={(e) => setNewTypeName(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={createTypeMutation.isPending}
                    onClick={() => {
                      setTypeError(null);
                      createTypeMutation.mutate(newTypeName);
                    }}
                    className="h-9 bg-primary text-primary-foreground hover:bg-primary-hover"
                  >
                    {createTypeMutation.isPending ? 'Adding…' : 'Save type'}
                  </Button>
                </div>
                {typeError && <p className="text-xs text-destructive">{typeError}</p>}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>Location</Label>
            <Select
              value={locationId}
              items={locations.map((loc) => ({ value: loc.id, label: `${loc.name} (${loc.type})` }))}
              onValueChange={(value) => {
                if (value) setLocationId(value);
              }}
            >
              <SelectTrigger className="w-full h-11">
                <SelectValue placeholder="Select location" />
              </SelectTrigger>
              <SelectContent>
                {locations.map((loc) => (
                  <SelectItem key={loc.id} value={loc.id}>
                    {loc.name} ({loc.type})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="asset-serial">Serial number (optional)</Label>
            <Input
              id="asset-serial"
              className="h-11 font-mono"
              placeholder="e.g. SN-10420"
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="asset-install-date">Install date (optional)</Label>
            <Input
              id="asset-install-date"
              type="date"
              className="h-11"
              value={installDate}
              onChange={(e) => setInstallDate(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select
              value={status}
              items={STATUS_OPTIONS}
              onValueChange={(value) => {
                if (value) setStatus(value as AssetStatus);
              }}
            >
              <SelectTrigger className="w-full h-11">
                <SelectValue placeholder="Select status" />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </form>

        <SheetFooter className="flex-row justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="asset-form"
            disabled={saveAssetMutation.isPending}
            className="bg-primary text-primary-foreground hover:bg-primary-hover"
          >
            {saveAssetMutation.isPending ? 'Saving…' : 'Save'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
