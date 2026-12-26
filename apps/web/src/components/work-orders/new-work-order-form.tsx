'use client';

import type {
  AssetDto,
  CategoryDto,
  LocationTreeNodeDto,
  WorkOrderDetailDto,
} from '@maintainly/contracts';
import { AssetStatus, Priority } from '@maintainly/contracts/enums';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PRIORITY_LABEL } from './badges';

function findNode(
  nodes: LocationTreeNodeDto[],
  id: string,
): LocationTreeNodeDto | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findNode(node.children, id);
    if (found) return found;
  }
  return null;
}

const PRIORITIES = Object.values(Priority);

export function NewWorkOrderForm() {
  const router = useRouter();

  const [siteId, setSiteId] = useState('');
  const [buildingId, setBuildingId] = useState('');
  const [floorId, setFloorId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [assetId, setAssetId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [priority, setPriority] = useState<Priority>(Priority.MEDIUM);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [assetError, setAssetError] = useState<string | null>(null);

  const { data: locationTree = [], isLoading: loadingLocations } = useQuery({
    queryKey: ['locations', 'tree'],
    queryFn: async (): Promise<LocationTreeNodeDto[]> => {
      const res = await fetch('/api/locations/tree');
      if (!res.ok) throw new Error('Could not load locations.');
      return res.json() as Promise<LocationTreeNodeDto[]>;
    },
  });

  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: async (): Promise<CategoryDto[]> => {
      const res = await fetch('/api/categories');
      if (!res.ok) throw new Error('Could not load categories.');
      return res.json() as Promise<CategoryDto[]>;
    },
  });

  const selectedSite = useMemo(
    () => (siteId ? findNode(locationTree, siteId) : null),
    [locationTree, siteId],
  );
  const buildings = useMemo(() => selectedSite?.children ?? [], [selectedSite]);
  const selectedBuilding = useMemo(
    () => (buildingId ? buildings.find((b) => b.id === buildingId) ?? null : null),
    [buildings, buildingId],
  );
  const floors = useMemo(() => selectedBuilding?.children ?? [], [selectedBuilding]);
  const selectedFloor = useMemo(
    () => (floorId ? floors.find((f) => f.id === floorId) ?? null : null),
    [floors, floorId],
  );
  const rooms = useMemo(() => selectedFloor?.children ?? [], [selectedFloor]);

  const effectiveLocationId = roomId || floorId || buildingId || siteId;

  const { data: assets = [], isLoading: loadingAssets } = useQuery({
    queryKey: ['assets', 'by-location', effectiveLocationId],
    enabled: Boolean(effectiveLocationId),
    queryFn: async (): Promise<AssetDto[]> => {
      const res = await fetch(
        `/api/assets?locationId=${encodeURIComponent(effectiveLocationId)}`,
      );
      if (!res.ok) throw new Error('Could not load assets.');
      return res.json() as Promise<AssetDto[]>;
    },
  });

  const createMutation = useMutation({
    mutationFn: async (): Promise<WorkOrderDetailDto> => {
      const res = await fetch('/api/work-orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          locationId: effectiveLocationId,
          assetId: assetId || null,
          categoryId: categoryId || null,
          priority,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | (WorkOrderDetailDto & { code?: string; message?: string })
        | null;
      if (!res.ok) {
        const err = new Error(
          data?.message ?? 'Could not create work order. Please try again.',
        ) as Error & { code?: string };
        err.code = data?.code;
        throw err;
      }
      return data as WorkOrderDetailDto;
    },
    onSuccess: (created) => {
      router.push(`/work-orders/${created.id}`);
    },
    onError: (err: Error & { code?: string }) => {
      if (err.code === 'ASSET_RETIRED') {
        setAssetError('Retired assets cannot receive new work orders.');
        setFormError(null);
      } else {
        setFormError(err.message);
      }
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setAssetError(null);

    if (!effectiveLocationId) {
      setFormError('Please select at least a site for this request.');
      return;
    }
    if (!title.trim()) {
      setFormError('Title is required.');
      return;
    }
    if (!description.trim()) {
      setFormError('Description is required.');
      return;
    }
    createMutation.mutate();
  };

  const selectClass =
    'h-11 w-full rounded-md border border-input bg-surface-card px-3 text-sm text-text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-surface-muted/60 disabled:opacity-70';

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center gap-2">
        <Link
          href="/work-orders"
          className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-text-secondary hover:bg-surface-muted hover:text-text-primary transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to work orders
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">New Request</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            {formError && (
              <Alert
                variant="destructive"
                className="bg-sla-breach-bg border-sla-breach-border text-sla-breach-text"
              >
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            {/* Cascading Location Picker */}
            <div className="space-y-3">
              <div className="text-sm font-medium text-text-primary">
                Location <span className="text-sla-breach-text">*</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="wo-site">Site</Label>
                  <select
                    id="wo-site"
                    value={siteId}
                    disabled={loadingLocations}
                    onChange={(e) => {
                      setSiteId(e.target.value);
                      setBuildingId('');
                      setFloorId('');
                      setRoomId('');
                      setAssetId('');
                      setAssetError(null);
                    }}
                    className={selectClass}
                  >
                    <option value="">
                      {loadingLocations ? 'Loading sites...' : 'Select site'}
                    </option>
                    {locationTree.map((site) => (
                      <option key={site.id} value={site.id}>
                        {site.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="wo-building">Building</Label>
                  <select
                    id="wo-building"
                    value={buildingId}
                    disabled={!siteId || buildings.length === 0}
                    onChange={(e) => {
                      setBuildingId(e.target.value);
                      setFloorId('');
                      setRoomId('');
                      setAssetId('');
                      setAssetError(null);
                    }}
                    className={selectClass}
                  >
                    <option value="">
                      {!siteId
                        ? 'Select site first'
                        : buildings.length === 0
                          ? 'No buildings'
                          : 'All buildings'}
                    </option>
                    {buildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="wo-floor">Floor</Label>
                  <select
                    id="wo-floor"
                    value={floorId}
                    disabled={!buildingId || floors.length === 0}
                    onChange={(e) => {
                      setFloorId(e.target.value);
                      setRoomId('');
                      setAssetId('');
                      setAssetError(null);
                    }}
                    className={selectClass}
                  >
                    <option value="">
                      {!buildingId
                        ? 'Select building first'
                        : floors.length === 0
                          ? 'No floors'
                          : 'All floors'}
                    </option>
                    {floors.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="wo-room">Room</Label>
                  <select
                    id="wo-room"
                    value={roomId}
                    disabled={!floorId || rooms.length === 0}
                    onChange={(e) => {
                      setRoomId(e.target.value);
                      setAssetId('');
                      setAssetError(null);
                    }}
                    className={selectClass}
                  >
                    <option value="">
                      {!floorId
                        ? 'Select floor first'
                        : rooms.length === 0
                          ? 'No rooms'
                          : 'All rooms'}
                    </option>
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Optional Asset & Category */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="wo-asset">Asset (optional)</Label>
                <select
                  id="wo-asset"
                  value={assetId}
                  disabled={!effectiveLocationId || loadingAssets}
                  onChange={(e) => {
                    setAssetId(e.target.value);
                    setAssetError(null);
                  }}
                  aria-invalid={Boolean(assetError)}
                  className={`${selectClass} ${
                    assetError
                      ? 'border-sla-breach-border ring-2 ring-sla-breach-border/50'
                      : ''
                  }`}
                >
                  <option value="">
                    {!effectiveLocationId
                      ? 'Select a location first'
                      : loadingAssets
                        ? 'Loading assets...'
                        : 'No specific asset'}
                  </option>
                  {assets.map((asset) => (
                    <option
                      key={asset.id}
                      value={asset.id}
                      disabled={asset.status === AssetStatus.RETIRED}
                    >
                      {asset.name}
                      {asset.status === AssetStatus.RETIRED ? ' (Retired)' : ''}
                    </option>
                  ))}
                </select>
                {assetError && (
                  <p className="text-xs font-medium text-sla-breach-text">
                    {assetError}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="wo-category">Category (optional)</Label>
                <select
                  id="wo-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className={selectClass}
                >
                  <option value="">Uncategorized</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Priority */}
            <div className="space-y-1.5">
              <Label htmlFor="wo-priority">Priority</Label>
              <select
                id="wo-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className={selectClass}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </select>
            </div>

            {/* Title */}
            <div className="space-y-1.5">
              <Label htmlFor="wo-title">
                Title <span className="text-sla-breach-text">*</span>
              </Label>
              <Input
                id="wo-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Water leak beneath sink in Room 204"
                maxLength={200}
                className="h-11 bg-surface-card"
                required
              />
            </div>

            {/* Description */}
            <div className="space-y-1.5">
              <Label htmlFor="wo-description">
                Description <span className="text-sla-breach-text">*</span>
              </Label>
              <Textarea
                id="wo-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what happened, any safety concern, and exact location details..."
                maxLength={4000}
                rows={4}
                required
              />
            </div>

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <Link
                href="/work-orders"
                className="inline-flex h-11 items-center justify-center rounded-md border border-border-default bg-surface-card px-4 text-sm font-medium text-text-primary hover:bg-surface-muted transition-colors"
              >
                Cancel
              </Link>
              <Button
                type="submit"
                disabled={createMutation.isPending}
                className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover"
              >
                {createMutation.isPending ? 'Creating…' : 'Create Request'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
