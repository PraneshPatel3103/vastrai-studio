"use client";

import type { Aspect } from "@/lib/types";
import { drawWatermark, roundRect } from "@/lib/watermark";

export const ASPECT_SIZES: Record<Aspect, { w: number; h: number }> = {
  "9:16": { w: 1080, h: 1920 },
  "4:5": { w: 1080, h: 1350 },
  "1:1": { w: 1080, h: 1080 },
};

export type Drawable = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export interface SubjectTransform {
  /** centre x as a fraction of canvas width */
  x: number;
  /** centre y as a fraction of canvas height */
  y: number;
  /** subject height as a fraction of canvas height */
  scale: number;
}

export interface CatalogText {
  shopName: string;
  sku: string;
  fabric: string;
  price: string;
  sizes: string[];
}

/** Customer's own branding, drawn bottom-right on every export. */
export interface Brand {
  logo: Drawable | null;
  description: string;
}

export interface Scene {
  subject: { image: Drawable; kind: "cutout" | "photo" } | null;
  background: Drawable | null;
  mannequin: { image: Drawable; placement: "behind" | "top" } | null;
  transform: SubjectTransform;
  frame: Drawable | null;
  text: CatalogText;
  brand?: Brand;
}

export function drawableSize(d: Drawable): { w: number; h: number } {
  if (d instanceof HTMLImageElement) return { w: d.naturalWidth || d.width, h: d.naturalHeight || d.height };
  return { w: d.width, h: d.height };
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

export async function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    return img;
  } finally {
    // Safe to revoke after decode: the decoded bitmap stays attached to the element.
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

/** Font family resolved from next/font so canvas text matches the UI (Noto Sans / Gujarati). */
export function canvasFontFamily(): string {
  if (typeof document === "undefined") return "sans-serif";
  const ff = getComputedStyle(document.body).fontFamily;
  return ff || '"Noto Sans", "Noto Sans Gujarati", system-ui, sans-serif';
}

/**
 * Gujarati / Devanagari font files are not preloaded (they are large), so make sure the
 * ones this scene's text needs are downloaded before drawing it on a canvas.
 * Resolves immediately for Latin-only text.
 */
export function ensureCanvasFonts(scene: Pick<Scene, "text" | "brand">): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return Promise.resolve();
  const t = scene.text;
  const text = [t.shopName, t.sku, t.fabric, t.price, ...t.sizes, scene.brand?.description ?? ""].join(" ");
  if (!/[^\u0000-\u024F\u2000-\u20CF]/.test(text)) return Promise.resolve();
  const ff = canvasFontFamily();
  return Promise.all(["400", "600", "700", "800"].map((w) => document.fonts.load(`${w} 32px ${ff}`, text)))
    .then(() => undefined)
    .catch(() => undefined);
}

/** Default transform: cut-outs sit centred on the floor; photos cover the canvas. */
export function defaultTransform(kind: "cutout" | "photo", subject: Drawable, aspect: Aspect): SubjectTransform {
  if (kind === "cutout") {
    const tall = aspect === "9:16";
    return { x: 0.5, y: tall ? 0.5 : 0.52, scale: tall ? 0.62 : 0.7 };
  }
  const { w: W, h: H } = ASPECT_SIZES[aspect];
  const { w, h } = drawableSize(subject);
  const ar = w / h;
  const scale = Math.max(1, W / (H * ar));
  return { x: 0.5, y: 0.5, scale };
}

function drawCover(ctx: CanvasRenderingContext2D, img: Drawable, W: number, H: number) {
  const { w, h } = drawableSize(img);
  const s = Math.max(W / w, H / h);
  const dw = w * s;
  const dh = h * s;
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

/** Background + mannequin + subject (with soft drop shadow). No text/frame/watermark. */
export function drawBaseLayer(ctx: CanvasRenderingContext2D, W: number, H: number, scene: Scene) {
  ctx.save();
  ctx.fillStyle = "#EDE6D8";
  ctx.fillRect(0, 0, W, H);
  if (scene.background && scene.subject?.kind !== "photo") drawCover(ctx, scene.background, W, H);

  const subj = scene.subject;
  const t = scene.transform;
  if (!subj) {
    ctx.restore();
    return;
  }
  const { w, h } = drawableSize(subj.image);
  const dh = t.scale * H;
  const dw = dh * (w / h);
  const cx = t.x * W;
  const cy = t.y * H;
  const x = cx - dw / 2;
  const y = cy - dh / 2;

  if (subj.kind === "cutout") {
    if (scene.mannequin?.placement === "behind") {
      const m = drawableSize(scene.mannequin.image);
      const mh = dh * 1.08;
      const mw = mh * (m.w / m.h);
      ctx.drawImage(scene.mannequin.image, cx - mw / 2, y - dh * 0.06, mw, mh);
    }
    // Floor contact shadow
    ctx.save();
    const floorY = y + dh * 0.985;
    const grad = ctx.createRadialGradient(cx, floorY, 0, cx, floorY, dw * 0.55);
    grad.addColorStop(0, "rgba(0,0,0,0.35)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, floorY, dw * 0.55, dh * 0.035, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (scene.mannequin?.placement === "top") {
      const m = drawableSize(scene.mannequin.image);
      const mw = dw * 0.9;
      const mh = mw * (m.h / m.w);
      ctx.drawImage(scene.mannequin.image, cx - mw / 2, y - mh * 0.72, mw, mh);
    }
    // Soft drop shadow
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.32)";
    ctx.shadowBlur = Math.round(W * 0.035);
    ctx.shadowOffsetX = Math.round(W * 0.008);
    ctx.shadowOffsetY = Math.round(W * 0.018);
    ctx.drawImage(subj.image, x, y, dw, dh);
    ctx.restore();
  } else {
    ctx.drawImage(subj.image, x, y, dw, dh);
  }
  ctx.restore();
}

export function drawFrame(ctx: CanvasRenderingContext2D, W: number, H: number, frame: Drawable | null) {
  if (frame) ctx.drawImage(frame, 0, 0, W, H);
}

interface Layout {
  headerH: number;
  shopFont: number;
  card: { x: number; y: number; w: number; h: number };
  pad: number;
  skuFont: number;
  bodyFont: number;
  priceFont: number;
  chipFont: number;
  twoColumn: boolean;
  /** Bottom strip kept free for the trial watermark. */
  footerH: number;
  /** Where the customer's logo block goes (right-aligned, bottom-anchored). */
  brandArea: BrandArea;
}

export interface BrandArea {
  right: number;
  bottom: number;
  maxW: number;
  logoMaxH: number;
  font: number;
}

/** Text layout adapts to the aspect ratio. A footer strip is kept for the watermark. */
export function layoutFor(W: number, H: number): Layout {
  const ratio = H / W;
  const footerH = W * 0.095;
  if (ratio > 1.5) {
    // 9:16 story: header band + tall bottom card, logo block above the card on the right
    const cardH = H * 0.2;
    const card = { x: W * 0.05, y: H - cardH - footerH, w: W * 0.9, h: cardH };
    return {
      headerH: H * 0.075,
      shopFont: W * 0.052,
      card,
      pad: W * 0.045,
      skuFont: W * 0.05,
      bodyFont: W * 0.036,
      priceFont: W * 0.075,
      chipFont: W * 0.032,
      twoColumn: false,
      footerH,
      brandArea: { right: card.x + card.w, bottom: card.y - W * 0.03, maxW: W * 0.34, logoMaxH: W * 0.15, font: W * 0.03 },
    };
  }
  if (ratio > 1.1) {
    // 4:5 feed: shorter two-column card, logo block above the card on the right
    const cardH = H * 0.2;
    const card = { x: W * 0.045, y: H - cardH - footerH, w: W * 0.91, h: cardH };
    return {
      headerH: H * 0.075,
      shopFont: W * 0.045,
      card,
      pad: W * 0.04,
      skuFont: W * 0.042,
      bodyFont: W * 0.032,
      priceFont: W * 0.065,
      chipFont: W * 0.028,
      twoColumn: true,
      footerH,
      brandArea: { right: card.x + card.w, bottom: card.y - W * 0.025, maxW: W * 0.3, logoMaxH: W * 0.12, font: W * 0.027 },
    };
  }
  // 1:1 square: compact card bottom-left, logo block bottom-right beside it
  const cardW = W * 0.56;
  const cardH = H * 0.3;
  const card = { x: W * 0.04, y: H - cardH - footerH, w: cardW, h: cardH };
  return {
    headerH: H * 0.08,
    shopFont: W * 0.04,
    card,
    pad: W * 0.032,
    skuFont: W * 0.038,
    bodyFont: W * 0.03,
    priceFont: W * 0.058,
    chipFont: W * 0.026,
    twoColumn: false,
    footerH,
    brandArea: { right: W * 0.96, bottom: card.y + card.h, maxW: W * 0.33, logoMaxH: W * 0.16, font: W * 0.026 },
  };
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= maxW || !line) line = next;
    else {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[maxLines - 1] = fitText(ctx, `${lines[maxLines - 1]}…`, maxW);
  }
  return lines;
}

/** Customer logo on a soft white plate, with a short description under it, right-aligned. */
export function drawBrand(ctx: CanvasRenderingContext2D, brand: Brand | undefined, area: BrandArea, alpha = 1) {
  if (!brand || (!brand.logo && !brand.description.trim())) return;
  const ff = canvasFontFamily();
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `600 ${area.font}px ${ff}`;
  const lines = brand.description.trim() ? wrapLines(ctx, brand.description, area.maxW, 2) : [];
  const lineH = area.font * 1.3;
  const textH = lines.length * lineH;
  let y = area.bottom - textH;

  if (lines.length) {
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.75)";
    ctx.shadowBlur = area.font * 0.5;
    ctx.fillStyle = "#FFFFFF";
    lines.forEach((l, i) => ctx.fillText(l, area.right, y + i * lineH));
    ctx.shadowColor = "transparent";
    y -= area.font * 0.4;
  }

  if (brand.logo) {
    const { w, h } = drawableSize(brand.logo);
    const pad = area.logoMaxH * 0.1;
    const s = Math.min((area.maxW - pad * 2) / w, (area.logoMaxH - pad * 2) / h);
    const lw = w * s;
    const lh = h * s;
    const plateW = lw + pad * 2;
    const plateH = lh + pad * 2;
    const px = area.right - plateW;
    const py = y - plateH;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    roundRect(ctx, px, py, plateW, plateH, pad);
    ctx.fill();
    ctx.drawImage(brand.logo, px + pad, py + pad, lw, lh);
  }
  ctx.restore();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

export function formatPrice(price: string): string {
  const p = price.trim();
  if (!p) return "";
  return p.startsWith("₹") ? p : `₹${p}`;
}

export function drawHeader(ctx: CanvasRenderingContext2D, W: number, _H: number, L: Layout, shopName: string, alpha = 1) {
  if (!shopName.trim()) return;
  const ff = canvasFontFamily();
  ctx.save();
  ctx.globalAlpha = alpha;
  const g = ctx.createLinearGradient(0, 0, 0, L.headerH * 1.6);
  g.addColorStop(0, "rgba(9,9,11,0.7)");
  g.addColorStop(1, "rgba(9,9,11,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, L.headerH * 1.6);
  ctx.font = `700 ${L.shopFont}px ${ff}`;
  ctx.fillStyle = "#D4AF37";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(fitText(ctx, shopName.trim().toUpperCase(), W * 0.86), W / 2, L.headerH * 0.62);
  ctx.restore();
}

export function drawSizeChips(
  ctx: CanvasRenderingContext2D,
  sizes: string[],
  x: number,
  y: number,
  maxW: number,
  font: number,
  alpha = 1
) {
  if (!sizes.length) return;
  const ff = canvasFontFamily();
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `700 ${font}px ${ff}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  const h = font * 1.7;
  let cx = x;
  for (const s of sizes) {
    const w = Math.max(h * 1.25, ctx.measureText(s).width + font * 1.2);
    if (cx + w > x + maxW) break;
    ctx.strokeStyle = "#10B981";
    ctx.lineWidth = Math.max(2, font * 0.09);
    ctx.fillStyle = "rgba(16,185,129,0.16)";
    roundRect(ctx, cx, y, w, h, h / 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(s, cx + w / 2, y + h / 2 + 1);
    cx += w + font * 0.5;
  }
  ctx.restore();
}

/** Bottom info card: design no., fabric, wholesale rate, sizes. */
export function drawInfoCard(
  ctx: CanvasRenderingContext2D,
  L: Layout,
  text: CatalogText,
  opts: { alpha?: number; offsetX?: number } = {}
) {
  const hasAny = text.sku || text.fabric || text.price || text.sizes.length;
  if (!hasAny) return;
  const ff = canvasFontFamily();
  const { x: cx0, y, w, h } = L.card;
  const x = cx0 + (opts.offsetX ?? 0);
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.fillStyle = "rgba(9,9,11,0.72)";
  roundRect(ctx, x, y, w, h, L.pad * 0.8);
  ctx.fill();
  ctx.strokeStyle = "rgba(212,175,55,0.65)";
  ctx.lineWidth = Math.max(2, w * 0.003);
  ctx.stroke();

  const p = L.pad;
  const innerW = w - p * 2;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  let ty = y + p * 0.9;

  const leftW = L.twoColumn ? innerW * 0.58 : innerW;
  if (text.sku) {
    ctx.font = `700 ${L.skuFont}px ${ff}`;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(fitText(ctx, `Design No. ${text.sku}`, leftW), x + p, ty);
    ty += L.skuFont * 1.3;
  }
  if (text.fabric) {
    ctx.font = `500 ${L.bodyFont}px ${ff}`;
    ctx.fillStyle = "#D4D4D8";
    ctx.fillText(fitText(ctx, `Fabric: ${text.fabric}`, leftW), x + p, ty);
    ty += L.bodyFont * 1.4;
  }
  const price = formatPrice(text.price);
  if (price) {
    ctx.font = `800 ${L.priceFont}px ${ff}`;
    ctx.fillStyle = "#D4AF37";
    if (L.twoColumn) {
      ctx.textAlign = "right";
      ctx.fillText(price, x + w - p, y + p * 0.9);
      ctx.font = `500 ${L.bodyFont * 0.85}px ${ff}`;
      ctx.fillStyle = "#A1A1AA";
      ctx.fillText("Wholesale rate", x + w - p, y + p * 0.9 + L.priceFont * 1.1);
      ctx.textAlign = "left";
    } else {
      ctx.fillText(price, x + p, ty);
      const pw = ctx.measureText(price).width;
      ctx.font = `500 ${L.bodyFont * 0.85}px ${ff}`;
      ctx.fillStyle = "#A1A1AA";
      ctx.fillText(" wholesale", x + p + pw + 6, ty + L.priceFont - L.bodyFont * 1.05);
      ty += L.priceFont * 1.15;
    }
  }
  const chipH = L.chipFont * 1.7;
  drawSizeChips(ctx, text.sizes, x + p, Math.min(ty + p * 0.1, y + h - chipH - p * 0.6), innerW, L.chipFont);
  ctx.restore();
}

/** Full catalog card render used for preview and "Download Image". */
export function renderCatalog(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  scene: Scene,
  opts: { watermark: boolean }
) {
  ctx.clearRect(0, 0, W, H);
  drawBaseLayer(ctx, W, H, scene);
  drawFrame(ctx, W, H, scene.frame);
  const L = layoutFor(W, H);
  drawHeader(ctx, W, H, L, scene.text.shopName);
  drawInfoCard(ctx, L, scene.text);
  drawBrand(ctx, scene.brand, L.brandArea);
  // The watermark sits in the reserved footer strip, so it never covers the card or logo.
  if (opts.watermark) drawWatermark(ctx, W, H);
}
