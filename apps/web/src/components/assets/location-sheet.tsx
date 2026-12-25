'use client';

import type { LocationDto } from '@maintainly/contracts';
import { LocationType } from '@maintainly/contracts/enums';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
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

const LOCATION_TYPE_OPTIONS: { value: LocationType; label: string }[] = [
  { value: LocationType.SITE, label: 'Site' },
  { value: LocationType.BUILDING, label: 'Building' },
  { value: LocationType.FLOOR, label: 'Floor' },
  { value: LocationType.ROOM, label: 'Room' },
];

const NEXT_LEVEL: Record<LocationType, LocationType> = {
  SITE: LocationType.BUILDING,
  BUILDING: LocationType.FLOOR,
  FLOOR: LocationType.ROOM,
  ROOM: LocationType.ROOM,
};

interface LocationSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: LocationDto | null;
  defaultParent: LocationDto | null;
  allLocations: LocationDto[];
  onSaved?: (location: LocationDto) => void;
}

export function LocationSheet({
  open,
  onOpenChange,
  editing,
  defaultParent,
  allLocations,
  onSaved,
}: LocationSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-[420px]">
        <SheetHeader>
          <SheetTitle>{editing ? 'Edit location' : 'Add location'}</SheetTitle>
          <SheetDescription>
            {editing
              ? 'Update the location name or code.'
              : 'Strict 4-level hierarchy: Site → Building → Floor → Room.'}
          </SheetDescription>
        </SheetHeader>

        {open && (
          <LocationSheetForm
            key={editing?.id ?? `new-${defaultParent?.id ?? 'root'}`}
            editing={editing}
            defaultParent={defaultParent}
            allLocations={allLocations}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function LocationSheetForm({
  editing,
  defaultParent,
  allLocations,
  onSaved,
  onClose,
}: Omit<LocationSheetProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [type, setType] = useState<LocationType>(() => {
    if (editing) return editing.type;
    if (defaultParent) return NEXT_LEVEL[defaultParent.type];
    return LocationType.SITE;
  });
  const [parentId, setParentId] = useState<string>(() => {
    if (editing) return editing.parentId ?? '__none__';
    if (defaultParent) return defaultParent.id;
    return '__none__';
  });
  const [name, setName] = useState(editing?.name ?? '');
  const [code, setCode] = useState(editing?.code ?? '');
  const [formError, setFormError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const trimmedName = name.trim();
      if (!trimmedName) {
        throw new Error('Name is required.');
      }
      const trimmedCode = code.trim();
      const payload = editing
        ? {
            name: trimmedName,
            code: trimmedCode.length > 0 ? trimmedCode : null,
          }
        : {
            type,
            parentId: parentId === '__none__' ? null : parentId,
            name: trimmedName,
            code: trimmedCode.length > 0 ? trimmedCode : null,
          };

      const res = await fetch(
        editing ? `/api/locations/${editing.id}` : '/api/locations',
        {
          method: editing ? 'PATCH' : 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message ?? 'Could not save location.');
      }
      return (await res.json()) as LocationDto;
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ['locations-tree'] });
      void queryClient.invalidateQueries({ queryKey: ['assets'] });
      onSaved?.(saved);
      onClose();
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    mutation.mutate();
  }

  return (
    <>
      <form id="location-form" onSubmit={handleSubmit} className="px-4 space-y-4">
          {formError && (
            <Alert variant="destructive">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-1.5">
            <Label>Level</Label>
            <Select
              value={type}
              items={LOCATION_TYPE_OPTIONS}
              disabled={editing !== null}
              onValueChange={(value) => {
                if (value) setType(value as LocationType);
              }}
            >
              <SelectTrigger className="w-full h-11">
                <SelectValue placeholder="Select level" />
              </SelectTrigger>
              <SelectContent>
                {LOCATION_TYPE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {!editing && (
            <div className="space-y-1.5">
              <Label>Parent location</Label>
              <Select
                value={parentId}
                items={[
                  { value: '__none__', label: 'None (top-level Site)' },
                  ...allLocations.map((loc) => ({
                    value: loc.id,
                    label: `${loc.name} (${loc.type})`,
                  })),
                ]}
                onValueChange={(value) => {
                  if (value) setParentId(value);
                }}
              >
                <SelectTrigger className="w-full h-11">
                  <SelectValue placeholder="None (top-level Site)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">None (top-level Site)</SelectItem>
                  {allLocations.map((loc) => (
                    <SelectItem key={loc.id} value={loc.id}>
                      {loc.name} ({loc.type})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="location-name">Name</Label>
            <Input
              id="location-name"
              className="h-11"
              placeholder="e.g. North Wing"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="location-code">Code (optional)</Label>
            <Input
              id="location-code"
              className="h-11 font-mono"
              placeholder="e.g. HQ-NW"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
        </form>

        <SheetFooter className="flex-row justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="location-form"
            disabled={mutation.isPending}
            className="bg-primary text-primary-foreground hover:bg-primary-hover"
          >
            {mutation.isPending ? 'Saving…' : 'Save'}
          </Button>
        </SheetFooter>
    </>
  );
}
