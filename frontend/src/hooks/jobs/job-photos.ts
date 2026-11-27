import { axiosInstance } from "@/hooks/use-api";
import type { JobPhoto } from "@/types/jobs/job";

export const MAX_JOB_PHOTOS = 20;

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.8;

/**
 * Downscales a photo to at most MAX_DIMENSION px on its long side and re-encodes
 * it as JPEG. Phone camera shots are often 4–8 MB; this brings them to a few
 * hundred KB. Falls back to the original file if the browser can't decode it.
 */
export async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** Uploads one or more photos to a job in a single request. */
export async function uploadJobPhotos(jobId: string, files: File[]): Promise<JobPhoto[]> {
  const compressed = await Promise.all(files.map(compressImage));
  const form = new FormData();
  form.append("job", jobId);
  compressed.forEach((file) => form.append("images", file));
  const { data } = await axiosInstance.post<JobPhoto[]>("/jobs/photos/", form);
  return data;
}

export async function deleteJobPhoto(photoId: string): Promise<void> {
  await axiosInstance.delete(`/jobs/photos/${photoId}/`);
}
