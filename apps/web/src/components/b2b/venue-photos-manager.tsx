'use client';

import { VENUE_PHOTO_MAX_BYTES, VENUE_PHOTOS_MAX_COUNT, type VenuePhotoDto } from '@canchi/shared';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  GripVertical,
  ImagePlus,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Badge, Button, Card } from '@/components/ui';
import { b2bApi } from '@/lib/b2b-api';
import { validatePhotoFile } from '@/lib/b2b-validation';
import { cn } from '@/lib/cn';

interface PendingUploadItem {
  tempId: string;
  fileName: string;
  previewUrl: string;
  progress: number;
}

export interface VenuePhotosManagerProps {
  venueId: string;
  canEdit: boolean;
  initialPhotos?: VenuePhotoDto[];
  onPhotosChange?: (photos: VenuePhotoDto[]) => void;
}

function moveItem<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  if (moved === undefined) return items;
  next.splice(toIndex, 0, moved);
  return next;
}

export function VenuePhotosManager({
  venueId,
  canEdit,
  initialPhotos = [],
  onPhotosChange,
}: VenuePhotosManagerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());

  const [photos, setPhotos] = useState<VenuePhotoDto[]>(initialPhotos);
  const [pendingUploads, setPendingUploads] = useState<PendingUploadItem[]>([]);
  const [isDragOverDropzone, setIsDragOverDropzone] = useState(false);
  const [draggedPhotoId, setDraggedPhotoId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMutating, setIsMutating] = useState(false);

  useEffect(() => {
    setPhotos(initialPhotos);
    setErrorMessage(null);
  }, [venueId, initialPhotos]);

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  function commitPhotos(nextPhotos: VenuePhotoDto[]) {
    setPhotos(nextPhotos);
    onPhotosChange?.(nextPhotos);
  }

  function releasePreviewUrl(url: string) {
    URL.revokeObjectURL(url);
    objectUrlsRef.current.delete(url);
  }

  async function processFiles(fileList: FileList | File[]) {
    if (!canEdit) return;
    setErrorMessage(null);

    const files = Array.from(fileList);
    if (files.length === 0) return;

    const validationErrors: string[] = [];
    const validFiles: File[] = [];

    for (const file of files) {
      const err = validatePhotoFile(file);
      if (err) {
        validationErrors.push(err);
      } else {
        validFiles.push(file);
      }
    }

    const availableSlots = Math.max(
      0,
      VENUE_PHOTOS_MAX_COUNT - photos.length - pendingUploads.length,
    );
    if (validFiles.length > availableSlots) {
      validationErrors.push(
        `Podés subir hasta ${VENUE_PHOTOS_MAX_COUNT} fotos por sede (quedan ${availableSlots} lugares disponibles).`,
      );
      validFiles.splice(availableSlots);
    }

    if (validationErrors.length > 0) {
      setErrorMessage(validationErrors.join(' '));
    }

    if (validFiles.length === 0) return;

    for (const file of validFiles) {
      const tempId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const previewUrl = URL.createObjectURL(file);
      objectUrlsRef.current.add(previewUrl);

      setPendingUploads((prev) => [
        ...prev,
        { tempId, fileName: file.name, previewUrl, progress: 10 },
      ]);

      try {
        const uploaded = await b2bApi.uploadVenuePhoto(venueId, file, {
          altText: file.name.replace(/\.[^.]+$/, ''),
          onProgress: (percent) => {
            setPendingUploads((prev) =>
              prev.map((item) => (item.tempId === tempId ? { ...item, progress: percent } : item)),
            );
          },
        });

        setPhotos((prev) => {
          const next = [...prev, uploaded];
          onPhotosChange?.(next);
          return next;
        });
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : `No pudimos subir "${file.name}". Intentá nuevamente.`,
        );
      } finally {
        releasePreviewUrl(previewUrl);
        setPendingUploads((prev) => prev.filter((item) => item.tempId !== tempId));
      }
    }
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) {
      void processFiles(event.target.files);
    }
    event.target.value = '';
  }

  function handleDropzoneDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragOverDropzone(false);
    if (!canEdit) return;
    if (event.dataTransfer.files?.length) {
      void processFiles(event.dataTransfer.files);
    }
  }

  async function applyReorder(nextPhotos: VenuePhotoDto[]) {
    if (!canEdit || isMutating) return;
    const previousPhotos = photos;
    const normalizedOptimistic = nextPhotos.map((p, idx) => ({
      ...p,
      sortOrder: idx,
      isPrimary: idx === 0,
    }));

    setErrorMessage(null);
    setIsMutating(true);
    commitPhotos(normalizedOptimistic);

    try {
      const serverPhotos = await b2bApi.reorderVenuePhotos(
        venueId,
        normalizedOptimistic.map((p) => p.id),
      );
      commitPhotos(serverPhotos);
    } catch (err) {
      commitPhotos(previousPhotos);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No pudimos guardar el nuevo orden de fotos. Intentá nuevamente.',
      );
    } finally {
      setIsMutating(false);
    }
  }

  async function handleDelete(photoId: string) {
    if (!canEdit || isMutating) return;
    const previousPhotos = photos;
    const remaining = photos
      .filter((p) => p.id !== photoId)
      .map((p, idx) => ({ ...p, sortOrder: idx, isPrimary: idx === 0 }));

    setErrorMessage(null);
    setIsMutating(true);
    commitPhotos(remaining);

    try {
      await b2bApi.deleteVenuePhoto(venueId, photoId);
    } catch (err) {
      commitPhotos(previousPhotos);
      setErrorMessage(
        err instanceof Error ? err.message : 'No pudimos eliminar la foto. Intentá nuevamente.',
      );
    } finally {
      setIsMutating(false);
    }
  }

  function handleCardDrop(targetPhotoId: string) {
    if (!draggedPhotoId || draggedPhotoId === targetPhotoId) {
      setDraggedPhotoId(null);
      return;
    }
    const fromIndex = photos.findIndex((p) => p.id === draggedPhotoId);
    const toIndex = photos.findIndex((p) => p.id === targetPhotoId);
    setDraggedPhotoId(null);
    if (fromIndex < 0 || toIndex < 0) return;
    void applyReorder(moveItem(photos, fromIndex, toIndex));
  }

  const maxMb = VENUE_PHOTO_MAX_BYTES / (1024 * 1024);
  const totalCount = photos.length + pendingUploads.length;

  return (
    <Card className="flex flex-col gap-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-text-primary">
            Galería de fotos de la sede
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            Optimizamos automáticamente cada foto a WebP (thumb, card y full) mediante{' '}
            <code className="font-mono text-xs">sharp</code>. La primera foto es la portada.
          </p>
        </div>
        <Badge variant="neutral" className="tabular-nums">
          {totalCount} / {VENUE_PHOTOS_MAX_COUNT} fotos
        </Badge>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-sm text-status-danger-text"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {canEdit && (
        <div
          data-testid="photo-dropzone"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOverDropzone(true);
          }}
          onDragLeave={() => setIsDragOverDropzone(false)}
          onDrop={handleDropzoneDrop}
          className={cn(
            'flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-6 text-center transition-colors',
            isDragOverDropzone
              ? 'border-brand-primary bg-brand-primary-soft/60'
              : 'border-border-strong bg-surface-canvas',
          )}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-border-default bg-surface-card text-brand-primary-text">
            <ImagePlus className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-text-primary">
              Arrastrá tus imágenes aquí o seleccionalas desde tu dispositivo
            </p>
            <p className="text-xs text-text-secondary">
              Formatos JPG, PNG o WebP · Máximo {maxMb} MB por imagen · Hasta{' '}
              {VENUE_PHOTOS_MAX_COUNT} fotos
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            aria-label="Seleccionar fotos para subir"
            onChange={handleFileInputChange}
            className="sr-only"
          />
          <Button
            type="button"
            variant="secondary"
            leftIcon={<Upload className="h-4 w-4" aria-hidden="true" />}
            onClick={() => fileInputRef.current?.click()}
            disabled={totalCount >= VENUE_PHOTOS_MAX_COUNT}
            className="min-h-12"
          >
            Elegir fotos
          </Button>
        </div>
      )}

      {photos.length === 0 && pendingUploads.length === 0 ? (
        <p className="rounded-xl border border-border-default bg-surface-canvas p-6 text-center text-sm text-text-secondary">
          Todavía no subiste fotos para esta sede. Una buena portada aumenta la conversión de
          reservas.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map((photo, index) => (
            <div
              key={photo.id}
              draggable={canEdit}
              onDragStart={() => setDraggedPhotoId(photo.id)}
              onDragOver={(e) => {
                if (canEdit) e.preventDefault();
              }}
              onDrop={() => handleCardDrop(photo.id)}
              className={cn(
                'overflow-hidden rounded-xl border border-border-default bg-surface-card transition-shadow',
                canEdit && 'hover:shadow-[var(--shadow-card-hover)]',
                draggedPhotoId === photo.id && 'opacity-50',
              )}
            >
              <div className="relative aspect-video bg-surface-muted">
                <img
                  src={photo.cardUrl}
                  alt={photo.altText ?? `Foto ${index + 1} de la sede`}
                  className="h-full w-full object-cover"
                />
                <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                  {photo.isPrimary || index === 0 ? (
                    <Badge variant="success" icon={<Star className="h-3 w-3" />}>
                      Portada
                    </Badge>
                  ) : (
                    <Badge variant="neutral" className="tabular-nums">
                      #{index + 1}
                    </Badge>
                  )}
                </div>
                {canEdit && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2.5 right-2.5 inline-flex h-8 w-8 items-center justify-center rounded-md bg-surface-card/90 text-text-secondary"
                  >
                    <GripVertical className="h-4 w-4" />
                  </span>
                )}
              </div>

              {canEdit && (
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border-default p-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={index === 0 || isMutating}
                      aria-label={`Mover foto ${index + 1} a la izquierda`}
                      onClick={() => void applyReorder(moveItem(photos, index, index - 1))}
                      className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md border border-border-default text-text-primary transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === photos.length - 1 || isMutating}
                      aria-label={`Mover foto ${index + 1} a la derecha`}
                      onClick={() => void applyReorder(moveItem(photos, index, index + 1))}
                      className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md border border-border-default text-text-primary transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                    {index > 0 && (
                      <button
                        type="button"
                        disabled={isMutating}
                        aria-label={`Usar foto ${index + 1} como portada`}
                        onClick={() => void applyReorder(moveItem(photos, index, 0))}
                        className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md border border-border-default px-2.5 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Star className="h-3.5 w-3.5 text-brand-primary-text" aria-hidden="true" />
                        <span>Portada</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isMutating}
                    aria-label={`Eliminar foto ${index + 1}`}
                    onClick={() => void handleDelete(photo.id)}
                    className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md text-status-danger-text transition-colors hover:bg-status-danger-bg disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          ))}

          {pendingUploads.map((item) => (
            <div
              key={item.tempId}
              className="overflow-hidden rounded-xl border border-brand-primary/50 bg-surface-card"
            >
              <div className="relative aspect-video bg-surface-muted">
                <img
                  src={item.previewUrl}
                  alt={`Subiendo ${item.fileName}`}
                  className="h-full w-full object-cover opacity-70"
                />
              </div>
              <div className="space-y-2 border-t border-border-default p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-text-primary">{item.fileName}</span>
                  <span className="shrink-0 font-bold text-brand-primary-text tabular-nums">
                    {item.progress}%
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`Progreso de subida de ${item.fileName}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={item.progress}
                  className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
                >
                  <div
                    className="h-full rounded-full bg-brand-primary transition-[width] duration-150"
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
