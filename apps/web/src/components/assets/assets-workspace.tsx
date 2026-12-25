'use client';

import type {
  AssetDto,
  AssetTypeDto,
  LocationDto,
  LocationTreeNodeDto,
} from '@maintainly/contracts';
import { AssetStatus } from '@maintainly/contracts/enums';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { AssetSheet } from './asset-sheet';
import { LocationSheet } from './location-sheet';

const STATUS_LABEL: Record<AssetStatus, string> = {
  ACTIVE: 'Active',
  UNDER_MAINTENANCE: 'Under maintenance',
  OUT_OF_SERVICE: 'Out of service',
  RETIRED: 'Retired',
};

const STATUS_PILL_CLASS: Record<AssetStatus, string> = {
  ACTIVE: 'bg-sla-track-bg text-sla-track-text border-sla-track-border',
  UNDER_MAINTENANCE: 'bg-sla-risk-bg text-sla-risk-text border-sla-risk-border',
  OUT_OF_SERVICE: 'bg-sla-breach-bg text-sla-breach-text border-sla-breach-border',
  RETIRED: 'bg-hold-bg text-hold-text border-hold-border',
};

function flattenTree(nodes: LocationTreeNodeDto[]): LocationDto[] {
  const result: LocationDto[] = [];
  const walk = (list: LocationTreeNodeDto[]) => {
    for (const node of list) {
      result.push({
        id: node.id,
        parentId: node.parentId,
        type: node.type,
        name: node.name,
        code: node.code,
      });
      walk(node.children);
    }
  };
  walk(nodes);
  return result;
}

async function fetchLocationTree(): Promise<LocationTreeNodeDto[]> {
  const res = await fetch('/api/locations/tree');
  if (!res.ok) throw new Error('Failed to load locations.');
  return (await res.json()) as LocationTreeNodeDto[];
}

async function fetchAssetTypes(): Promise<AssetTypeDto[]> {
  const res = await fetch('/api/asset-types');
  if (!res.ok) throw new Error('Failed to load asset types.');
  return (await res.json()) as AssetTypeDto[];
}

async function fetchAssets(params: {
  locationId: string | null;
  status: string;
  search: string;
}): Promise<AssetDto[]> {
  const sp = new URLSearchParams();
  if (params.locationId) sp.set('locationId', params.locationId);
  if (params.status !== 'ALL') sp.set('status', params.status);
  if (params.search.trim().length > 0) sp.set('search', params.search.trim());
  const qs = sp.toString();
  const res = await fetch(qs ? `/api/assets?${qs}` : '/api/assets');
  if (!res.ok) throw new Error('Failed to load assets.');
  return (await res.json()) as AssetDto[];
}

export function AssetsWorkspace({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [treeError, setTreeError] = useState<string | null>(null);

  const [locationSheetOpen, setLocationSheetOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<LocationDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LocationDto | null>(null);

  const [assetSheetOpen, setAssetSheetOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetDto | null>(null);

  const treeQuery = useQuery({
    queryKey: ['locations-tree'],
    queryFn: fetchLocationTree,
  });

  const assetTypesQuery = useQuery({
    queryKey: ['asset-types'],
    queryFn: fetchAssetTypes,
  });

  const assetsQuery = useQuery({
    queryKey: ['assets', selectedLocationId, statusFilter, search],
    queryFn: () => fetchAssets({ locationId: selectedLocationId, status: statusFilter, search }),
  });

  const flatLocations = useMemo(
    () => flattenTree(treeQuery.data ?? []),
    [treeQuery.data],
  );

  const selectedLocation = useMemo(
    () => flatLocations.find((l) => l.id === selectedLocationId) ?? null,
    [flatLocations, selectedLocationId],
  );

  const deleteLocationMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/locations/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message ?? 'Could not delete location.');
      }
    },
    onSuccess: (_data, deletedId) => {
      void queryClient.invalidateQueries({ queryKey: ['locations-tree'] });
      void queryClient.invalidateQueries({ queryKey: ['assets'] });
      if (selectedLocationId === deletedId) {
        setSelectedLocationId(null);
      }
      setTreeError(null);
      setDeleteTarget(null);
    },
    onError: (err: Error) => {
      setTreeError(err.message);
      setDeleteTarget(null);
    },
  });

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function renderNodes(nodes: LocationTreeNodeDto[], depth = 0) {
    return nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isExpanded = expandedIds.has(node.id) || depth === 0;
      const isSelected = selectedLocationId === node.id;

      return (
        <div key={node.id}>
          <div
            className={`group flex min-h-11 items-center gap-1 rounded-md px-2 py-1.5 text-sm transition-colors ${
              isSelected
                ? 'bg-sla-track-bg text-sla-track-text font-medium'
                : 'text-text-primary hover:bg-canvas'
            }`}
            style={{ paddingLeft: `${depth * 14 + 8}px` }}
          >
            <button
              type="button"
              onClick={() => toggleExpanded(node.id)}
              aria-label={isExpanded ? 'Collapse' : 'Expand'}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-surface-muted"
            >
              {hasChildren ? (
                isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )
              ) : (
                <MapPin className="h-3 w-3 text-text-muted" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setTreeError(null);
                setSelectedLocationId(node.id);
              }}
              className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
            >
              <span className="truncate">{node.name}</span>
              <span className="shrink-0 font-mono text-[10px] uppercase tracking-wide text-text-muted">
                {node.code ?? node.type}
              </span>
            </button>
          </div>

          {hasChildren && isExpanded && (
            <div>{renderNodes(node.children, depth + 1)}</div>
          )}
        </div>
      );
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-text-primary">
            Assets &amp; Locations
          </h1>
          <p className="text-sm text-text-secondary">
            {canEdit
              ? 'Manage the facility hierarchy and register equipment.'
              : 'Read-only view of sites, locations, and registered assets.'}
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => {
                setTreeError(null);
                setEditingLocation(null);
                setLocationSheetOpen(true);
              }}
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Add Location
            </Button>
            <Button
              type="button"
              className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover"
              disabled={flatLocations.length === 0}
              onClick={() => {
                setEditingAsset(null);
                setAssetSheetOpen(true);
              }}
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Add Asset
            </Button>
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-[320px_1fr] items-start">
        {/* Left pane: Location Tree (320px on desktop) */}
        <section className="rounded-lg border border-border-default bg-surface-card p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <h2 className="text-sm font-semibold text-text-primary">Location Tree</h2>
            {canEdit && selectedLocation && (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Edit selected location"
                  onClick={() => {
                    setTreeError(null);
                    setEditingLocation(selectedLocation);
                    setLocationSheetOpen(true);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Delete selected location"
                  className="text-destructive hover:text-destructive"
                  onClick={() => {
                    setTreeError(null);
                    setDeleteTarget(selectedLocation);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>

          {treeError && (
            <Alert variant="destructive">
              <AlertDescription>{treeError}</AlertDescription>
            </Alert>
          )}

          <button
            type="button"
            onClick={() => {
              setTreeError(null);
              setSelectedLocationId(null);
            }}
            className={`flex min-h-11 w-full items-center justify-between rounded-md px-3 py-2 text-sm transition-colors ${
              selectedLocationId === null
                ? 'bg-sla-track-bg text-sla-track-text font-medium'
                : 'text-text-secondary hover:bg-canvas'
            }`}
          >
            <span>All locations</span>
            <span className="font-mono text-xs text-text-muted">
              {flatLocations.length}
            </span>
          </button>

          <div className="space-y-0.5 max-h-[60vh] overflow-y-auto">
            {treeQuery.isLoading && (
              <div className="space-y-2 p-2">
                <div className="h-9 rounded-md bg-surface-muted animate-pulse" />
                <div className="h-9 rounded-md bg-surface-muted animate-pulse" />
              </div>
            )}
            {treeQuery.isError && (
              <p className="p-2 text-sm text-destructive">
                Could not load locations. Please refresh.
              </p>
            )}
            {treeQuery.data && treeQuery.data.length === 0 && (
              <p className="p-3 text-sm text-text-muted text-center">
                No sites yet. Add your first site.
              </p>
            )}
            {treeQuery.data && renderNodes(treeQuery.data)}
          </div>
        </section>

        {/* Right pane: Scoped Assets */}
        <section className="rounded-lg border border-border-default bg-surface-card p-4 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-text-primary">
                {selectedLocation ? selectedLocation.name : 'All assets'}
              </h2>
              {selectedLocation && (
                <p className="text-xs text-text-muted font-mono">
                  {selectedLocation.type}
                  {selectedLocation.code ? ` · ${selectedLocation.code}` : ''}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative">
                <Search className="h-4 w-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  className="h-10 pl-9 w-full sm:w-56"
                  placeholder="Search name or serial…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select
                value={statusFilter}
                items={[
                  { value: 'ALL', label: 'All statuses' },
                  { value: AssetStatus.ACTIVE, label: 'Active' },
                  { value: AssetStatus.UNDER_MAINTENANCE, label: 'Under maintenance' },
                  { value: AssetStatus.OUT_OF_SERVICE, label: 'Out of service' },
                  { value: AssetStatus.RETIRED, label: 'Retired' },
                ]}
                onValueChange={(value) => {
                  if (value) setStatusFilter(value);
                }}
              >
                <SelectTrigger className="h-10 w-full sm:w-44">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All statuses</SelectItem>
                  <SelectItem value={AssetStatus.ACTIVE}>Active</SelectItem>
                  <SelectItem value={AssetStatus.UNDER_MAINTENANCE}>
                    Under maintenance
                  </SelectItem>
                  <SelectItem value={AssetStatus.OUT_OF_SERVICE}>
                    Out of service
                  </SelectItem>
                  <SelectItem value={AssetStatus.RETIRED}>Retired</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto rounded-md border border-border-subtle">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Asset</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Serial</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {assetsQuery.isLoading && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-sm text-text-muted">
                      Loading assets…
                    </TableCell>
                  </TableRow>
                )}
                {assetsQuery.isError && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-sm text-destructive">
                      Could not load assets. Please refresh.
                    </TableCell>
                  </TableRow>
                )}
                {assetsQuery.data && assetsQuery.data.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-sm text-text-muted">
                      No assets in this location.
                    </TableCell>
                  </TableRow>
                )}
                {assetsQuery.data?.map((asset) => (
                  <TableRow
                    key={asset.id}
                    onClick={
                      canEdit
                        ? () => {
                            setEditingAsset(asset);
                            setAssetSheetOpen(true);
                          }
                        : undefined
                    }
                    className={canEdit ? 'cursor-pointer hover:bg-canvas' : undefined}
                  >
                    <TableCell className="font-medium text-text-primary">
                      {asset.name}
                    </TableCell>
                    <TableCell className="text-text-secondary">
                      {asset.assetTypeName}
                    </TableCell>
                    <TableCell className="text-text-secondary">
                      {asset.locationName}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-text-muted">
                      {asset.serialNumber ?? '—'}
                    </TableCell>
                    <TableCell>
                      <Badge className={STATUS_PILL_CLASS[asset.status]}>
                        {STATUS_LABEL[asset.status]}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-2 md:hidden">
            {assetsQuery.isLoading && (
              <div className="h-20 rounded-md bg-surface-muted animate-pulse" />
            )}
            {assetsQuery.data && assetsQuery.data.length === 0 && (
              <p className="py-6 text-center text-sm text-text-muted">
                No assets in this location.
              </p>
            )}
            {assetsQuery.data?.map((asset) => (
              <div
                key={asset.id}
                onClick={
                  canEdit
                    ? () => {
                        setEditingAsset(asset);
                        setAssetSheetOpen(true);
                      }
                    : undefined
                }
                className="rounded-lg border border-border-default bg-surface-card p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-text-primary truncate">
                      {asset.name}
                    </p>
                    <p className="text-xs text-text-secondary">
                      {asset.assetTypeName} · {asset.locationName}
                    </p>
                  </div>
                  <Badge className={STATUS_PILL_CLASS[asset.status]}>
                    {STATUS_LABEL[asset.status]}
                  </Badge>
                </div>
                {asset.serialNumber && (
                  <p className="font-mono text-xs text-text-muted">
                    SN: {asset.serialNumber}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      {canEdit && (
        <>
          <LocationSheet
            open={locationSheetOpen}
            onOpenChange={setLocationSheetOpen}
            editing={editingLocation}
            defaultParent={selectedLocation}
            allLocations={flatLocations}
            onSaved={(saved) => {
              if (saved.parentId) {
                setExpandedIds((prev) => new Set(prev).add(saved.parentId!));
              }
              setSelectedLocationId(saved.id);
            }}
          />

          <AssetSheet
            open={assetSheetOpen}
            onOpenChange={setAssetSheetOpen}
            editing={editingAsset}
            defaultLocationId={selectedLocationId}
            locations={flatLocations}
            assetTypes={assetTypesQuery.data ?? []}
          />

          <AlertDialog
            open={deleteTarget !== null}
            onOpenChange={(open) => {
              if (!open) setDeleteTarget(null);
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {deleteTarget?.name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  Locations with child locations, assets, or work orders cannot be deleted.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    if (!deleteTarget) return;
                    deleteLocationMutation.mutate(deleteTarget.id);
                  }}
                  className="bg-destructive text-white hover:bg-destructive/90"
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </div>
  );
}
