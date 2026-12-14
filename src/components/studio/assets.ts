"use client";

import { useEffect, useState } from "react";
import { loadImage } from "@/lib/catalogRender";
import type { ModelPreset } from "@/lib/types";

export interface StudioBg {
  id: string;
  label: string;
  file: string;
  textColor: string;
}
export interface FrameAsset {
  id: string;
  label: string;
  file: string;
}
export interface MannequinAsset {
  id: string;
  label: string;
  file: string | null;
  placement?: "behind" | "top";
}

export interface StudioAssets {
  studios: StudioBg[];
  frames: FrameAsset[];
  mannequins: MannequinAsset[];
  models: ModelPreset[];
}

const EMPTY: StudioAssets = { studios: [], frames: [], mannequins: [], models: [] };

async function getJson<T>(url: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(url);
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

export function useStudioAssets(): StudioAssets {
  const [assets, setAssets] = useState<StudioAssets>(EMPTY);
  useEffect(() => {
    let alive = true;
    Promise.all([
      getJson<StudioBg[]>("/studios/studios.json", []),
      getJson<FrameAsset[]>("/frames/frames.json", []),
      getJson<MannequinAsset[]>("/mannequins/mannequins.json", []),
      getJson<ModelPreset[]>("/models/models.json", []),
    ]).then(([studios, frames, mannequins, models]) => {
      if (alive) setAssets({ studios, frames, mannequins, models });
    });
    return () => {
      alive = false;
    };
  }, []);
  return assets;
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();

/** Cached image loader for static assets (backgrounds, frames, stands). */
export function getAssetImage(src: string): Promise<HTMLImageElement> {
  let p = imageCache.get(src);
  if (!p) {
    p = loadImage(src).catch((e) => {
      imageCache.delete(src);
      throw e;
    });
    imageCache.set(src, p);
  }
  return p;
}

export function useAssetImage(src: string | null | undefined): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    let alive = true;
    if (!src) {
      setImg(null);
      return;
    }
    getAssetImage(src)
      .then((i) => alive && setImg(i))
      .catch(() => alive && setImg(null));
    return () => {
      alive = false;
    };
  }, [src]);
  return img;
}
