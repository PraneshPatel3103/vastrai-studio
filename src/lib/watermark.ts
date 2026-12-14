/**
 * "VastrAI Studio • Free Trial" watermark for non-Pro exports (images + reels).
 *
 * NOTE: client-side watermarking is a SOFT gate — a determined user could
 * strip it by editing client code. The HARD-gated Pro features are enforced
 * on the server: AI credits (decrement_credit_safe) and cloud history
 * (/api/history checks effective_plan). That's an intentional trade-off so
 * Instant Studio can run fully in the browser for ₹0.
 */
export const WATERMARK_TEXT = "VastrAI Studio • Free Trial";

export function drawWatermark(ctx: CanvasRenderingContext2D, width: number, height: number, opacity = 0.55) {
  const fontSize = Math.round(Math.max(14, width * 0.03));
  const padX = fontSize * 0.7;
  const padY = fontSize * 0.45;
  const margin = Math.round(width * 0.03);
  ctx.save();
  ctx.font = `600 ${fontSize}px "Noto Sans", system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  const textW = ctx.measureText(WATERMARK_TEXT).width;
  const boxW = textW + padX * 2;
  const boxH = fontSize + padY * 2;
  const x = width - margin - boxW;
  const y = height - margin - boxH;
  ctx.globalAlpha = opacity;
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  roundRect(ctx, x, y, boxW, boxH, boxH / 2);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(WATERMARK_TEXT, x + padX, y + boxH / 2 + 1);
  ctx.restore();
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
