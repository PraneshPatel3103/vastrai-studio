"use client";

export interface CompressedImage {
  blob: Blob;
  width: number;
  height: number;
  sizeKB: number;
  type: "image/webp" | "image/jpeg";
}

let webpSupport: boolean | null = null;

/** Some Safari versions silently return PNG for toBlob('image/webp'); detect once. */
async function canEncodeWebp(): Promise<boolean> {
  if (webpSupport !== null) return webpSupport;
  const c = document.createElement("canvas");
  c.width = c.height = 2;
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.8));
  webpSupport = Boolean(blob && blob.type === "image/webp");
  return webpSupport;
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode image"))), type, quality)
  );
}

/** Encodes WebP 0.82, or JPEG 0.85 where WebP encoding is unsupported. */
export async function encodeCanvas(canvas: HTMLCanvasElement): Promise<{ blob: Blob; type: "image/webp" | "image/jpeg" }> {
  if (await canEncodeWebp()) return { blob: await canvasToBlob(canvas, "image/webp", 0.82), type: "image/webp" };
  return { blob: await canvasToBlob(canvas, "image/jpeg", 0.85), type: "image/jpeg" };
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if ("createImageBitmap" in window) {
    try {
      // imageOrientation: 'from-image' applies EXIF rotation (phone camera photos).
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall through to <img> (older Safari / HEIC handled by the OS) */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    // Modern browsers apply EXIF orientation to <img> by default (image-orientation: from-image).
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw new Error("This photo format isn't supported. Try a JPG or PNG.");
  }
}

/**
 * Resizes to max `maxSide` px (default 1024) and encodes WebP 0.82 (JPEG 0.85 fallback).
 * Keeps Supabase storage + egress tiny and speeds up background removal / AI upload.
 */
export async function compressImage(
  file: Blob,
  maxSide = 1024,
  opts: { jpeg?: boolean } = {}
): Promise<CompressedImage> {
  const { source, width, height, close } = await decode(file);
  try {
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, w, h);
    const { blob, type } = opts.jpeg
      ? { blob: await canvasToBlob(canvas, "image/jpeg", 0.9), type: "image/jpeg" as const }
      : await encodeCanvas(canvas);
    return { blob, width: w, height: h, sizeKB: Math.round((blob.size / 1024) * 10) / 10, type };
  } finally {
    close();
  }
}

/** 320px WebP thumbnail for history grids. */
export async function makeThumbnail(source: HTMLCanvasElement, maxSide = 320): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  const c = document.createElement("canvas");
  c.width = Math.round(source.width * scale);
  c.height = Math.round(source.height * scale);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return (await encodeCanvas(c)).blob;
}
