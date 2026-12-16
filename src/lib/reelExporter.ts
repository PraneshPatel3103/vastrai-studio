"use client";

import {
  ASPECT_SIZES,
  canvasFontFamily,
  ensureCanvasFonts,
  drawBaseLayer,
  drawBrand,
  drawFrame,
  drawHeader,
  drawSizeChips,
  formatPrice,
  layoutFor,
  type Scene,
} from "@/lib/catalogRender";
import { drawWatermark, roundRect } from "@/lib/watermark";

/** Ordered by WhatsApp compatibility: MP4/H.264 first, WebM last. */
export const REEL_MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm",
] as const;

export const REEL_DURATION_MS = 6000;
export const REEL_FPS = 30;
export const WEBM_WARNING =
  "WhatsApp may not accept this file on some phones. Download the image instead, or use the latest Chrome/Safari.";

export function pickReelMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const m of REEL_MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* some browsers throw for unknown codecs */
    }
  }
  return null;
}

export function canExportReel(): boolean {
  return (
    typeof HTMLCanvasElement !== "undefined" &&
    "captureStream" in HTMLCanvasElement.prototype &&
    pickReelMime() !== null
  );
}

function fitWidth(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);
const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1);

/** Animated SKU / price badge: slides in from the left with a fade. */
function drawBadge(ctx: CanvasRenderingContext2D, W: number, H: number, scene: Scene, t: number) {
  const sku = scene.text.sku.trim();
  const price = formatPrice(scene.text.price);
  if (!sku && !price) return;
  const p = easeOutCubic((t - 800) / 800);
  if (p <= 0) return;
  const ff = canvasFontFamily();
  // Leave the right side free for the customer's logo block.
  const hasBrand = Boolean(scene.brand && (scene.brand.logo || scene.brand.description.trim()));
  const maxBoxW = hasBrand ? W * 0.54 : W * 0.86;
  const skuFont = W * 0.048;
  const priceFont = W * 0.085;
  const padX = W * 0.05;
  const padY = W * 0.035;
  ctx.save();
  ctx.font = `700 ${skuFont}px ${ff}`;
  const skuW = sku ? ctx.measureText(`Design No. ${sku}`).width : 0;
  ctx.font = `800 ${priceFont}px ${ff}`;
  const priceW = price ? ctx.measureText(price).width : 0;
  const boxW = Math.min(maxBoxW, Math.max(skuW, priceW) + padX * 2);
  const boxH = padY * 2 + (sku ? skuFont * 1.35 : 0) + (price ? priceFont * 1.1 : 0);
  const targetX = W * 0.07;
  const x = targetX - (1 - p) * (boxW + targetX);
  const y = H - boxH - H * 0.16;
  ctx.globalAlpha = p;
  ctx.fillStyle = "rgba(9,9,11,0.78)";
  roundRect(ctx, x, y, boxW, boxH, W * 0.03);
  ctx.fill();
  ctx.fillStyle = "#D4AF37";
  ctx.fillRect(x, y + W * 0.02, W * 0.012, boxH - W * 0.04);
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  let ty = y + padY;
  if (sku) {
    ctx.font = `700 ${skuFont}px ${ff}`;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(fitWidth(ctx, `Design No. ${sku}`, boxW - padX * 2), x + padX, ty);
    ty += skuFont * 1.35;
  }
  if (price) {
    ctx.font = `800 ${priceFont}px ${ff}`;
    ctx.fillStyle = "#D4AF37";
    ctx.fillText(price, x + padX, ty);
  }
  ctx.restore();
  // Sizes + fabric fade in under the badge
  const p2 = clamp01((t - 1600) / 600);
  if (p2 > 0) {
    const chipFont = W * 0.034;
    drawSizeChips(ctx, scene.text.sizes, targetX, y + boxH + W * 0.03, maxBoxW, chipFont, p2);
    if (scene.text.fabric) {
      ctx.save();
      ctx.globalAlpha = p2;
      ctx.font = `600 ${W * 0.036}px ${ff}`;
      ctx.fillStyle = "#FFFFFF";
      ctx.textBaseline = "bottom";
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 8;
      ctx.fillText(scene.text.fabric, targetX, y - W * 0.02);
      ctx.restore();
    }
  }
}

export interface ReelResult {
  blob: Blob;
  mimeType: string;
  extension: "mp4" | "webm";
  isWebm: boolean;
}

/**
 * Renders a 6 s 1080×1920 Ken Burns reel with an animated SKU/price badge,
 * recorded via canvas.captureStream(30) + MediaRecorder. Stops at exactly 6 s.
 */
export async function exportReel(
  scene: Scene,
  opts: { watermark: boolean; onProgress?: (fraction: number) => void }
): Promise<ReelResult> {
  const mimeType = pickReelMime();
  if (!mimeType || !("captureStream" in HTMLCanvasElement.prototype)) {
    throw new Error("Video export isn't supported in this browser. Use Download Image, or the latest Chrome/Safari.");
  }
  const { w: W, h: H } = ASPECT_SIZES["9:16"];
  await ensureCanvasFonts(scene);

  // Static base layer rendered once (subject transform is resolution independent).
  const base = document.createElement("canvas");
  base.width = W;
  base.height = H;
  drawBaseLayer(base.getContext("2d")!, W, H, scene);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  // Safari needs the canvas in the DOM for captureStream to produce frames.
  canvas.style.cssText = "position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none;";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;
  const L = layoutFor(W, H);

  // Gentle zoom-in with a slow diagonal pan.
  const drawFrameAt = (t: number) => {
    const k = clamp01(t / REEL_DURATION_MS);
    const ease = 0.5 - Math.cos(Math.PI * k) / 2;
    const zoom = 1 + 0.14 * ease;
    const panX = -0.025 * W * ease;
    const panY = -0.035 * H * ease;
    ctx.save();
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2 + panX, H / 2 + panY);
    ctx.scale(zoom, zoom);
    ctx.drawImage(base, -W / 2, -H / 2, W, H);
    ctx.restore();
    drawFrame(ctx, W, H, scene.frame);
    drawHeader(ctx, W, H, L, scene.text.shopName, clamp01((t - 200) / 600));
    drawBadge(ctx, W, H, scene, t);
    drawBrand(ctx, scene.brand, { ...L.brandArea, right: W * 0.95, bottom: H - L.footerH - W * 0.02 }, clamp01((t - 400) / 600));
    if (opts.watermark) drawWatermark(ctx, W, H, 0.6);
  };

  drawFrameAt(0);
  const stream = canvas.captureStream(REEL_FPS);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType.split(";")[0] }));
    recorder.onerror = (e) => reject((e as unknown as { error?: Error }).error ?? new Error("Recording failed"));
  });

  try {
    recorder.start(250);
    const start = performance.now();
    await new Promise<void>((resolve) => {
      const tick = () => {
        const elapsed = performance.now() - start;
        if (elapsed >= REEL_DURATION_MS) {
          drawFrameAt(REEL_DURATION_MS);
          opts.onProgress?.(1);
          resolve();
          return;
        }
        drawFrameAt(elapsed);
        opts.onProgress?.(elapsed / REEL_DURATION_MS);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    recorder.stop();
    const blob = await done;
    const isWebm = mimeType.startsWith("video/webm");
    return { blob, mimeType, extension: isWebm ? "webm" : "mp4", isWebm };
  } finally {
    for (const track of stream.getTracks()) track.stop();
    canvas.remove();
  }
}
