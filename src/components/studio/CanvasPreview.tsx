"use client";

import { useEffect, useRef } from "react";
import { ASPECT_SIZES, ensureCanvasFonts, renderCatalog, type Scene, type SubjectTransform } from "@/lib/catalogRender";
import type { Aspect } from "@/lib/types";

const PREVIEW_SCALE = 0.5;

/**
 * Live preview of the catalog card. Drag to move, pinch (or mouse wheel) to scale.
 * Rendered at half resolution for smooth gestures; exports render at full size.
 */
export function CanvasPreview({
  scene,
  aspect,
  watermark,
  onTransform,
}: {
  scene: Scene;
  aspect: Aspect;
  watermark: boolean;
  onTransform: (t: SubjectTransform) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const startDist = useRef(0);
  const startScale = useRef(1);
  const transformRef = useRef(scene.transform);
  transformRef.current = scene.transform;
  const { w, h } = ASPECT_SIZES[aspect];
  const W = Math.round(w * PREVIEW_SCALE);
  const H = Math.round(h * PREVIEW_SCALE);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let id = requestAnimationFrame(() => renderCatalog(ctx, W, H, scene, { watermark }));
    let alive = true;
    // Re-draw once Gujarati/Hindi fonts arrive (they load on demand, not up front).
    void ensureCanvasFonts(scene).then(() => {
      if (!alive) return;
      cancelAnimationFrame(id);
      id = requestAnimationFrame(() => renderCatalog(ctx, W, H, scene, { watermark }));
    });
    return () => {
      alive = false;
      cancelAnimationFrame(id);
    };
  }, [scene, W, H, watermark]);

  const clampScale = (s: number) => Math.min(3, Math.max(0.15, s));

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!scene.subject) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      startDist.current = Math.hypot(a.x - b.x, a.y - b.y);
      startScale.current = transformRef.current.scale;
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const rect = e.currentTarget.getBoundingClientRect();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const t = transformRef.current;
    if (pointers.current.size === 1) {
      const dx = (e.clientX - prev.x) / rect.width;
      const dy = (e.clientY - prev.y) / rect.height;
      onTransform({ ...t, x: Math.min(1.2, Math.max(-0.2, t.x + dx)), y: Math.min(1.2, Math.max(-0.2, t.y + dy)) });
    } else if (pointers.current.size === 2 && startDist.current > 0) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      onTransform({ ...t, scale: clampScale(startScale.current * (dist / startDist.current)) });
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) startDist.current = 0;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const t = transformRef.current;
      onTransform({ ...t, scale: clampScale(t.scale * Math.exp(-e.deltaY * 0.0015)) });
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [onTransform]);

  return (
    <div className="flex justify-center">
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="max-h-[62dvh] w-auto max-w-full touch-none select-none rounded-xl border border-line shadow-xl"
        style={{ aspectRatio: `${w} / ${h}`, cursor: scene.subject ? "grab" : "default" }}
        aria-label="Catalog preview. Drag to move, pinch to resize."
      />
    </div>
  );
}
