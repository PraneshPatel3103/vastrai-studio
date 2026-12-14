"use client";

/**
 * The customer's own logo + description line, kept on this device only
 * (localStorage, per user). The logo is resized to max 320 px and stored as
 * WebP with transparency (PNG fallback), typically 10–40 KB.
 */

export interface StoredBrand {
  logoDataUrl: string | null;
  description: string;
}

const key = (userId: string) => `vastrai:brand:${userId}`;

export function loadBrand(userId: string): StoredBrand {
  try {
    const raw = localStorage.getItem(key(userId));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredBrand>;
      return { logoDataUrl: parsed.logoDataUrl ?? null, description: parsed.description ?? "" };
    }
  } catch {
    /* corrupted or blocked storage */
  }
  return { logoDataUrl: null, description: "" };
}

export function saveBrand(userId: string, brand: StoredBrand): boolean {
  try {
    localStorage.setItem(key(userId), JSON.stringify(brand));
    return true;
  } catch {
    return false; // quota exceeded / private mode
  }
}

/** Resize a logo file to max `maxSide` px keeping transparency; returns a data URL. */
export async function compressLogo(file: Blob, maxSide = 320): Promise<string> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * scale));
    c.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const webp = c.toDataURL("image/webp", 0.9);
    return webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/png");
  } finally {
    bmp.close();
  }
}
