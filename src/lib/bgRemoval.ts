"use client";

/**
 * Wrapper around @imgly/background-removal (AGPL-3.0, runs fully in-browser).
 * Model + ONNX WASM are self-hosted under /public/bg-removal (copied at
 * npm install by scripts/copy-bg-removal-assets.mjs) — no third-party CDN.
 */

type Progress = (fraction: number, label: string) => void;

let preloadPromise: Promise<void> | null = null;
const listeners = new Set<Progress>();
let lastFraction = 0;
let ready = false;

function config(onProgress?: (key: string, current: number, total: number) => void) {
  return {
    publicPath: `${window.location.origin}/bg-removal/`,
    model: "small" as const,
    debug: false,
    output: { format: "image/png" as const, quality: 1 },
    progress: onProgress,
  };
}

const totals = new Map<string, { current: number; total: number }>();

function emit(key: string, current: number, total: number) {
  totals.set(key, { current, total });
  let c = 0;
  let t = 0;
  for (const v of totals.values()) {
    c += v.current;
    t += v.total;
  }
  lastFraction = t > 0 ? Math.min(1, c / t) : 0;
  const label = key.includes("model") ? "Downloading AI cut-out model" : "Preparing engine";
  for (const l of listeners) l(lastFraction, label);
}

export function isBgRemovalReady() {
  return ready;
}

/** Starts (once) downloading the model so Step 2 is instant. Subscribe for progress. */
export function preloadBgRemoval(onProgress?: Progress): Promise<void> {
  if (onProgress) {
    listeners.add(onProgress);
    onProgress(ready ? 1 : lastFraction, ready ? "Ready" : "Preparing engine");
  }
  if (!preloadPromise) {
    preloadPromise = import("@imgly/background-removal")
      .then(({ preload }) => preload(config(emit)))
      .then(() => {
        ready = true;
        for (const l of listeners) l(1, "Ready");
      })
      .catch((e) => {
        preloadPromise = null;
        throw e;
      });
  }
  return preloadPromise;
}

export function unsubscribeBgProgress(onProgress: Progress) {
  listeners.delete(onProgress);
}

/** Returns a transparent PNG cutout of the garment. */
export async function removeBg(image: Blob, onProgress?: Progress): Promise<Blob> {
  await preloadBgRemoval(onProgress);
  const { removeBackground } = await import("@imgly/background-removal");
  return removeBackground(image, config((key, current, total) => onProgress?.(total ? current / total : 0, "Removing background")));
}
