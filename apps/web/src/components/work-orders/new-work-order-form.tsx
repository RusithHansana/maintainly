'use client';

import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENTS_PER_WORK_ORDER,
  MAX_ATTACHMENT_BYTES,
  type AssetDto,
  type AttachmentDto,
  type CategoryDto,
  type LocationTreeNodeDto,
  type WorkOrderDetailDto,
} from '@maintainly/contracts';
import { AssetStatus, Priority } from '@maintainly/contracts/enums';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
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
const ALLOWED_MIME_SET = new Set<string>(ALLOWED_ATTACHMENT_MIME_TYPES);

type StagedPhotoStatus = 'pending' | 'uploading' | 'uploaded' | 'error';

interface StagedPhoto {
  id: string;
  file: File;
  previewUrl: string;
  status: StagedPhotoStatus;
  error: string | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function NewWorkOrderForm() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());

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
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>([]);
  const [createdOrder, setCreatedOrder] = useState<{
    id: string;
    formattedNumber: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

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

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (selected.length === 0) return;

    setPhotoError(null);
    const remainingSlots = MAX_ATTACHMENTS_PER_WORK_ORDER - stagedPhotos.length;
    if (remainingSlots <= 0) {
      setPhotoError(
        `You can attach up to ${MAX_ATTACHMENTS_PER_WORK_ORDER} photos per work order.`,
      );
      return;
    }

    const errors: string[] = [];
    const additions: StagedPhoto[] = [];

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
        status: 'pending',
        error: null,
      });
    }

    if (errors.length > 0) {
      setPhotoError(errors.join(' '));
    }
    if (additions.length > 0) {
      setStagedPhotos((prev) => [...prev, ...additions]);
    }
  };

  const removeStagedPhoto = (photoId: string) => {
    setStagedPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((p) => p.id !== photoId);
    });
  };

  const uploadSinglePhoto = async (
    workOrderId: string,
    photo: StagedPhoto,
  ): Promise<boolean> => {
    setStagedPhotos((prev) =>
      prev.map((p) =>
        p.id === photo.id ? { ...p, status: 'uploading', error: null } : p,
      ),
    );

    try {
      const formData = new FormData();
      formData.append('file', photo.file);
      const res = await fetch(
        `/api/work-orders/${encodeURIComponent(workOrderId)}/attachments`,
        {
          method: 'POST',
          body: formData,
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { message?: string }
          | null;
        throw new Error(body?.message ?? 'Upload failed. Please retry.');
      }
      await (res.json() as Promise<AttachmentDto>);
      setStagedPhotos((prev) =>
        prev.map((p) =>
          p.id === photo.id ? { ...p, status: 'uploaded', error: null } : p,
        ),
      );
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Upload failed. Please retry.';
      setStagedPhotos((prev) =>
        prev.map((p) =>
          p.id === photo.id ? { ...p, status: 'error', error: message } : p,
        ),
      );
      return false;
    }
  };

  const uploadPhotosSequentially = async (
    workOrderId: string,
    photos: StagedPhoto[],
  ): Promise<boolean> => {
    let allSucceeded = true;
    for (const photo of photos) {
      if (photo.status === 'uploaded') continue;
      const ok = await uploadSinglePhoto(workOrderId, photo);
      if (!ok) {
        allSucceeded = false;
      }
    }
    return allSucceeded;
  };

  const handleRetryPhoto = async (photo: StagedPhoto) => {
    if (!createdOrder) return;
    await uploadSinglePhoto(createdOrder.id, photo);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setAssetError(null);

    if (createdOrder) {
      setIsSubmitting(true);
      const ok = await uploadPhotosSequentially(createdOrder.id, stagedPhotos);
      setIsSubmitting(false);
      if (ok) {
        router.push(`/work-orders/${createdOrder.id}`);
      }
      return;
    }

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

    setIsSubmitting(true);
    try {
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
        if (data?.code === 'ASSET_RETIRED') {
          setAssetError('Retired assets cannot receive new work orders.');
          setFormError(null);
        } else {
          setFormError(
            data?.message ?? 'Could not create work order. Please try again.',
          );
        }
        setIsSubmitting(false);
        return;
      }

      const created = data as WorkOrderDetailDto;
      if (stagedPhotos.length === 0) {
        router.push(`/work-orders/${created.id}`);
        return;
      }

      setCreatedOrder({
        id: created.id,
        formattedNumber: created.formattedNumber,
      });

      const allUploaded = await uploadPhotosSequentially(
        created.id,
        stagedPhotos,
      );
      setIsSubmitting(false);
      if (allUploaded) {
        router.push(`/work-orders/${created.id}`);
      }
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Could not create work order. Please try again.',
      );
      setIsSubmitting(false);
    }
  };

  const orderLocked = Boolean(createdOrder) || isSubmitting;
  const failedCount = stagedPhotos.filter((p) => p.status === 'error').length;
  const uploadedCount = stagedPhotos.filter((p) => p.status === 'uploaded').length;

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
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
            {createdOrder && (
              <Alert
                className={
                  failedCount > 0
                    ? 'border-sla-risk-border bg-sla-risk-bg text-sla-risk-text'
                    : 'border-sla-track-border bg-sla-track-bg text-sla-track-text'
                }
                data-testid="created-order-banner"
              >
                {failedCount > 0 ? (
                  <AlertCircle className="h-4 w-4" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Created{' '}
                    <span className="font-mono font-semibold">
                      {createdOrder.formattedNumber}
                    </span>
                    .{' '}
                    {failedCount > 0
                      ? `${failedCount} photo${failedCount === 1 ? '' : 's'} failed to upload. Retry below without duplicating the request.`
                      : uploadedCount === stagedPhotos.length
                        ? `All ${stagedPhotos.length} photo${stagedPhotos.length === 1 ? '' : 's'} uploaded.`
                        : `Uploading photos (${uploadedCount}/${stagedPhotos.length})…`}
                  </span>
                  <Link
                    href={`/work-orders/${createdOrder.id}`}
                    className="inline-flex h-11 items-center gap-1.5 rounded-md border border-current/25 bg-surface-card px-3 text-xs font-semibold text-text-primary hover:bg-surface-muted"
                  >
                    Open Work Order
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </AlertDescription>
              </Alert>
            )}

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
                    disabled={loadingLocations || orderLocked}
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
                    disabled={!siteId || buildings.length === 0 || orderLocked}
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
                    disabled={!buildingId || floors.length === 0 || orderLocked}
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
                    disabled={!floorId || rooms.length === 0 || orderLocked}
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
                  disabled={!effectiveLocationId || loadingAssets || orderLocked}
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
                  disabled={orderLocked}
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
                disabled={orderLocked}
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
                disabled={orderLocked}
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
                disabled={orderLocked}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what happened, any safety concern, and exact location details..."
                maxLength={4000}
                rows={4}
                required
              />
            </div>

            {/* Staged Photos */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="wo-photos">
                  Photos (optional, {stagedPhotos.length}/
                  {MAX_ATTACHMENTS_PER_WORK_ORDER})
                </Label>
                <span className="text-xs text-text-muted">
                  JPEG, PNG, WebP · max 10 MB each
                </span>
              </div>

              <input
                ref={fileInputRef}
                id="wo-photos"
                type="file"
                accept={ALLOWED_ATTACHMENT_MIME_TYPES.join(',')}
                multiple
                disabled={
                  orderLocked ||
                  stagedPhotos.length >= MAX_ATTACHMENTS_PER_WORK_ORDER
                }
                onChange={handleFilesSelected}
                className="hidden"
              />

              <button
                type="button"
                disabled={
                  orderLocked ||
                  stagedPhotos.length >= MAX_ATTACHMENTS_PER_WORK_ORDER
                }
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-14 w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border-default bg-canvas/50 px-4 py-3 text-sm font-medium text-text-secondary transition-colors hover:border-primary hover:bg-sla-track-bg hover:text-sla-track-text disabled:cursor-not-allowed disabled:opacity-60"
              >
                <ImagePlus className="h-4 w-4" />
                Add photos
              </button>

              {photoError && (
                <p className="text-xs font-medium text-sla-breach-text">
                  {photoError}
                </p>
              )}

              {stagedPhotos.length > 0 && (
                <div
                  className="grid grid-cols-2 gap-3 sm:grid-cols-3"
                  data-testid="staged-photos-grid"
                >
                  {stagedPhotos.map((photo) => (
                    <div
                      key={photo.id}
                      className={`overflow-hidden rounded-lg border bg-surface-card ${
                        photo.status === 'error'
                          ? 'border-sla-breach-border'
                          : 'border-border-default'
                      }`}
                    >
                      <div className="relative h-24 w-full bg-surface-muted">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo.previewUrl}
                          alt={photo.file.name}
                          className="h-full w-full object-cover"
                        />
                        {photo.status === 'uploading' && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/45 text-white">
                            <Loader2 className="h-5 w-5 animate-spin" />
                          </div>
                        )}
                        {photo.status === 'uploaded' && (
                          <div className="absolute top-1.5 right-1.5 rounded-full bg-sla-track-bg p-0.5 text-sla-track-text">
                            <CheckCircle2 className="h-4 w-4" />
                          </div>
                        )}
                        {photo.status === 'pending' && !orderLocked && (
                          <button
                            type="button"
                            onClick={() => removeStagedPhoto(photo.id)}
                            aria-label={`Remove ${photo.file.name}`}
                            className="absolute top-1.5 right-1.5 inline-flex h-11 w-11 items-center justify-center rounded-full bg-chrome-bar/80 text-chrome-foreground hover:bg-chrome-bar"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="space-y-1 p-2">
                        <p className="truncate text-xs font-medium text-text-primary">
                          {photo.file.name}
                        </p>
                        <div className="flex items-center justify-between text-[11px] text-text-muted">
                          <span>{formatBytes(photo.file.size)}</span>
                          {photo.status === 'uploaded' && (
                            <span className="font-medium text-sla-track-text">
                              Uploaded
                            </span>
                          )}
                        </div>
                        {photo.status === 'error' && (
                          <div className="space-y-1.5 pt-0.5">
                            <p className="text-[11px] font-medium text-sla-breach-text">
                              {photo.error}
                            </p>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isSubmitting}
                              onClick={() => void handleRetryPhoto(photo)}
                              className="h-11 w-full border-sla-breach-border text-sla-breach-text hover:bg-sla-breach-bg"
                            >
                              <RefreshCw className="h-3 w-3" />
                              Retry
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              {createdOrder ? (
                <>
                  <Link
                    href={`/work-orders/${createdOrder.id}`}
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-md border border-border-default bg-surface-card px-4 text-sm font-medium text-text-primary hover:bg-surface-muted transition-colors"
                  >
                    Open Work Order
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                  {failedCount > 0 && (
                    <Button
                      type="submit"
                      disabled={isSubmitting}
                      className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover"
                    >
                      <RefreshCw className="h-4 w-4" />
                      {isSubmitting ? 'Retrying…' : 'Retry Failed Photos'}
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <Link
                    href="/work-orders"
                    className="inline-flex h-11 items-center justify-center rounded-md border border-border-default bg-surface-card px-4 text-sm font-medium text-text-primary hover:bg-surface-muted transition-colors"
                  >
                    Cancel
                  </Link>
                  <Button
                    type="submit"
                    disabled={isSubmitting}
                    className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover"
                  >
                    {isSubmitting
                      ? stagedPhotos.length > 0
                        ? 'Creating & uploading…'
                        : 'Creating…'
                      : 'Create Request'}
                  </Button>
                </>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
