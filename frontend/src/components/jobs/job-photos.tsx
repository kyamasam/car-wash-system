"use client";

import * as React from "react";
import { CameraIcon, ImagePlusIcon, Loader2Icon, Trash2Icon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { MAX_JOB_PHOTOS, deleteJobPhoto, uploadJobPhotos } from "@/hooks/jobs/job-photos";
import { cn } from "@/lib/utils";
import type { JobPhoto } from "@/types/jobs/job";

// ---------------------------------------------------------------------------
// Capture / upload buttons
// ---------------------------------------------------------------------------

interface PhotoCaptureButtonsProps {
  onFiles: (files: File[]) => void;
  /** How many more photos may be added; buttons disable at 0. */
  remaining: number;
  disabled?: boolean;
}

/**
 * "Take photo" opens the rear camera on phones/tablets (falls back to a file
 * picker on desktop); "Upload" picks several images from the gallery or disk.
 */
export function PhotoCaptureButtons({ onFiles, remaining, disabled }: PhotoCaptureButtonsProps) {
  const cameraRef = React.useRef<HTMLInputElement>(null);
  const uploadRef = React.useRef<HTMLInputElement>(null);
  const isDisabled = disabled || remaining <= 0;

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/"));
    // Reset so picking the same file again still fires onChange.
    e.target.value = "";
    if (files.length) onFiles(files.slice(0, remaining));
  }

  return (
    <div className="flex items-center gap-2">
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleChange}
      />
      <input
        ref={uploadRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleChange}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isDisabled}
        onClick={() => cameraRef.current?.click()}
      >
        <CameraIcon className="size-4" />
        Take photo
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isDisabled}
        onClick={() => uploadRef.current?.click()}
      >
        <ImagePlusIcon className="size-4" />
        Upload
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Thumbnail
// ---------------------------------------------------------------------------

function PhotoThumb({
  src,
  alt,
  onOpen,
  onRemove,
  removing,
}: {
  src: string;
  alt: string;
  onOpen?: () => void;
  onRemove?: () => void;
  removing?: boolean;
}) {
  return (
    <div className="group relative aspect-square overflow-hidden rounded-lg border border-border bg-muted">
      <button type="button" className="size-full" onClick={onOpen} disabled={!onOpen}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="size-full object-cover" loading="lazy" />
      </button>
      {onRemove && (
        <button
          type="button"
          aria-label="Remove photo"
          onClick={onRemove}
          disabled={removing}
          className="absolute right-1 top-1 inline-flex size-6 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
        >
          {removing ? <Loader2Icon className="size-3.5 animate-spin" /> : <XIcon className="size-3.5" />}
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pending photos (new sale — uploaded after the job is created)
// ---------------------------------------------------------------------------

export function PendingPhotoPicker({
  files,
  onChange,
  disabled,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
}) {
  const previews = React.useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  React.useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  return (
    <div className="space-y-2">
      <PhotoCaptureButtons
        remaining={MAX_JOB_PHOTOS - files.length}
        disabled={disabled}
        onFiles={(added) => onChange([...files, ...added])}
      />
      {files.length > 0 && (
        <div className="grid grid-cols-4 gap-2">
          {previews.map((src, i) => (
            <PhotoThumb
              key={src}
              src={src}
              alt={files[i].name}
              onRemove={disabled ? undefined : () => onChange(files.filter((_, j) => j !== i))}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Saved photos (job detail page)
// ---------------------------------------------------------------------------

export function JobPhotoGallery({
  jobId,
  photos,
  readOnly,
  onChanged,
}: {
  jobId: string;
  photos: JobPhoto[];
  readOnly?: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const [uploading, setUploading] = React.useState(0);
  const [removing, setRemoving] = React.useState<Set<string>>(new Set());
  const [viewing, setViewing] = React.useState<JobPhoto | null>(null);

  async function handleFiles(files: File[]) {
    setUploading(files.length);
    try {
      await uploadJobPhotos(jobId, files);
      await onChanged();
    } catch {
      // The API interceptor already shows the error toast.
    } finally {
      setUploading(0);
    }
  }

  async function handleRemove(photo: JobPhoto) {
    setRemoving((prev) => new Set(prev).add(photo.id));
    try {
      await deleteJobPhoto(photo.id);
      if (viewing?.id === photo.id) setViewing(null);
      await onChanged();
    } catch {
      // Toast shown by the interceptor.
    } finally {
      setRemoving((prev) => {
        const s = new Set(prev);
        s.delete(photo.id);
        return s;
      });
    }
  }

  return (
    <div className="rounded-xl border border-border p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
          Photos{photos.length > 0 && ` (${photos.length})`}
        </p>
        {!readOnly && (
          <PhotoCaptureButtons
            remaining={MAX_JOB_PHOTOS - photos.length}
            disabled={uploading > 0}
            onFiles={handleFiles}
          />
        )}
      </div>

      {photos.length > 0 || uploading > 0 ? (
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          {photos.map((photo) => (
            <PhotoThumb
              key={photo.id}
              src={photo.image}
              alt={photo.caption ?? "Job photo"}
              onOpen={() => setViewing(photo)}
              onRemove={readOnly ? undefined : () => handleRemove(photo)}
              removing={removing.has(photo.id)}
            />
          ))}
          {Array.from({ length: uploading }).map((_, i) => (
            <div
              key={`uploading-${i}`}
              className="flex aspect-square items-center justify-center rounded-lg border border-dashed border-border bg-muted/50"
            >
              <Loader2Icon className="size-5 animate-spin text-muted-foreground" />
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground/50">No photos</p>
      )}

      <Dialog open={!!viewing} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="sm:max-w-3xl p-2">
          <DialogTitle className="sr-only">Job photo</DialogTitle>
          {viewing && (
            <div className="flex flex-col gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={viewing.image}
                alt={viewing.caption ?? "Job photo"}
                className="max-h-[75vh] w-full rounded-md object-contain bg-black"
              />
              <div className={cn("flex items-center gap-2 px-2 pb-1", viewing.caption ? "justify-between" : "justify-end")}>
                {viewing.caption && <p className="text-sm text-muted-foreground">{viewing.caption}</p>}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    {new Date(viewing.created_at).toLocaleString()}
                  </span>
                  {!readOnly && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-destructive text-destructive hover:bg-destructive/10"
                      disabled={removing.has(viewing.id)}
                      onClick={() => handleRemove(viewing)}
                    >
                      <Trash2Icon className="size-4" />
                      Delete
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
