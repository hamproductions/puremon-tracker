import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '~/hooks/useAuth';
import { bromideLabel, bromidesByCollection } from '~/utils/stats';
import { uploadTargetsForMode } from './uploadTargets';
import type { BatchPhoto, PhotoAddDialogProps, PhotoOption } from './photoTypes';
import { photoCanvas } from './photoQuad';

export function usePhotoBatchState({
  catalog,
  collection,
  initialTargetId,
  adminEdit = false,
  onBusy,
  onPending
}: Pick<PhotoAddDialogProps, 'catalog' | 'collection' | 'initialTargetId' | 'adminEdit'> & {
  onBusy: (busy: boolean) => void;
  onPending: (pending: boolean) => void;
}) {
  const { profile } = useAuth();
  const allTargets = useMemo(
    () => bromidesByCollection(catalog, collection.id),
    [catalog, collection.id]
  );
  const initialTarget = allTargets.find((target) => target.id === initialTargetId);
  const [size, setSize] = useState(initialTarget?.size ?? collection.sizes?.[0] ?? '');
  const [memberId, setMemberId] = useState('');
  const [missingOnly, setMissingOnly] = useState(!adminEdit || !initialTarget?.imageUrl);
  const [startId, setStartId] = useState(initialTargetId ?? '');
  const [photos, setPhotos] = useState<BatchPhoto[]>([]);
  const photosRef = useRef(photos);
  photosRef.current = photos;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const [preparing, setPreparing] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const splitInput = useRef<HTMLInputElement>(null);
  const replaceId = useRef<string | null>(null);
  const generation = useRef(0);
  const urls = useRef(new Set<string>());
  const sourceCanvases = useRef(new Map<string, HTMLCanvasElement>());
  const cancelled = useRef(false);
  const targetsById = useMemo(
    () => new Map(allTargets.map((target) => [target.id, target])),
    [allTargets]
  );
  const eligible = useMemo(
    () => uploadTargetsForMode(allTargets, { adminEdit }),
    [allTargets, adminEdit]
  );
  const targetOptions = useMemo<PhotoOption[]>(
    () => eligible.map((target) => ({ value: target.id, label: bromideLabel(catalog, target) })),
    [eligible, catalog]
  );
  const targets = eligible.filter(
    (target) =>
      (!size || target.size === size) &&
      (!memberId || target.memberId === memberId) &&
      (!missingOnly || !target.imageUrl)
  );
  const selected = photos.find((photo) => photo.id === selectedId);
  const selectedIndex = photos.findIndex((photo) => photo.id === selectedId);
  const savedCount = photos.filter((photo) => photo.status === 'saved').length;
  const detectingCount = photos.filter((photo) => photo.status === 'detecting').length;
  const pending = photos.filter((photo) => photo.status !== 'saved');
  const duplicateIds = new Set(
    photos
      .filter(
        (photo, index) =>
          photo.targetId &&
          photos.some(
            (other, otherIndex) => otherIndex !== index && other.targetId === photo.targetId
          )
      )
      .map((photo) => photo.targetId)
  );
  const invalidImages = pending.some((photo) => photo.status !== 'detecting' && !photo.decoded);
  const invalidTargets = pending.some(
    (photo) => !targetsById.has(photo.targetId) || duplicateIds.has(photo.targetId)
  );
  const invalidCrops = pending.some(
    (photo) =>
      photo.status !== 'detecting' &&
      ((photo.origin === 'split' && photo.mode === 'none') ||
        (photo.mode !== 'none' && photo.mode !== 'corners' && !photo.area))
  );

  useEffect(() => onBusy(working || preparing > 0), [working, preparing, onBusy]);
  useEffect(() => onPending(pending.length > 0), [pending.length, onPending]);
  useEffect(() => {
    const activeSources = new Set(
      photos.filter((photo) => photo.status !== 'saved').map((photo) => photo.src)
    );
    for (const [src, canvas] of sourceCanvases.current) {
      if (activeSources.has(src)) continue;
      canvas.width = 0;
      canvas.height = 0;
      sourceCanvases.current.delete(src);
    }
  }, [photos]);
  useEffect(
    () => () => {
      generation.current++;
      for (const url of urls.current) URL.revokeObjectURL(url);
      for (const canvas of sourceCanvases.current.values()) {
        canvas.width = 0;
        canvas.height = 0;
      }
      sourceCanvases.current.clear();
    },
    []
  );

  function objectUrl(blob: Blob) {
    const url = URL.createObjectURL(blob);
    urls.current.add(url);
    return url;
  }
  function revokeObjectUrl(url: string) {
    if (!urls.current.delete(url)) return;
    URL.revokeObjectURL(url);
  }
  async function getSourceCanvas(src: string) {
    const cached = sourceCanvases.current.get(src);
    if (cached) return cached;
    const canvas = await photoCanvas(src, 2400);
    sourceCanvases.current.set(src, canvas);
    return canvas;
  }
  function updatePhoto(id: string, changes: Partial<BatchPhoto>) {
    setPhotos((current) =>
      current.map((photo) => (photo.id === id ? { ...photo, ...changes } : photo))
    );
  }
  function openMultiple() {
    replaceId.current = null;
    if (fileInput.current) fileInput.current.multiple = true;
    fileInput.current?.click();
  }
  function openSplit() {
    replaceId.current = null;
    splitInput.current?.click();
  }
  function replaceSelected() {
    if (!selected) return;
    replaceId.current = selected.id;
    if (fileInput.current) fileInput.current.multiple = false;
    fileInput.current?.click();
  }

  return {
    profile,
    catalog,
    collection,
    adminEdit,
    allTargets,
    eligible,
    targets,
    targetOptions,
    targetsById,
    size,
    setSize,
    memberId,
    setMemberId,
    missingOnly,
    setMissingOnly,
    startId,
    setStartId,
    photos,
    photosRef,
    setPhotos,
    selected,
    selectedId,
    selectedIndex,
    setSelectedId,
    savedCount,
    detectingCount,
    pending,
    duplicateIds,
    invalidImages,
    invalidTargets,
    invalidCrops,
    working,
    setWorking,
    applying,
    setApplying,
    error,
    setError,
    preparing,
    setPreparing,
    fileInput,
    splitInput,
    replaceId,
    generation,
    urls,
    sourceCanvases,
    cancelled,
    objectUrl,
    revokeObjectUrl,
    getSourceCanvas,
    updatePhoto,
    openMultiple,
    openSplit,
    replaceSelected
  };
}

export type PhotoBatchState = ReturnType<typeof usePhotoBatchState>;
