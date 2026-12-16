"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronLeft,
  Download,
  Film,
  ImagePlus,
  Trash2,
  Loader2,
  RotateCcw,
  Share2,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";
import { useProfile } from "@/components/ProfileProvider";
import { business } from "@/config/business";
import { compressImage, encodeCanvas, makeThumbnail, canvasToBlob, type CompressedImage } from "@/lib/compressImage";
import { preloadBgRemoval, removeBg, unsubscribeBgProgress } from "@/lib/bgRemoval";
import {
  ASPECT_SIZES,
  blobToImage,
  defaultTransform,
  formatPrice,
  loadImage,
  ensureCanvasFonts,
  renderCatalog,
  type Scene,
  type SubjectTransform,
} from "@/lib/catalogRender";
import { canExportReel, exportReel, WEBM_WARNING, type ReelResult } from "@/lib/reelExporter";
import { downloadBlob, shareFileOrDownload } from "@/lib/share";
import { addLocalHistory } from "@/lib/historyDB";
import type { Aspect, GarmentCategory } from "@/lib/types";
import { publicEnv } from "@/lib/env";
import { compressLogo, loadBrand, saveBrand } from "@/lib/brandStore";
import { CanvasPreview } from "./CanvasPreview";
import { ProgressBar } from "./ProgressBar";
import { useAssetImage, useStudioAssets } from "./assets";

type Mode = "studio" | "ai";
type Step = 1 | 2 | 3;

const SIZES = ["S", "M", "L", "XL", "XXL"];
const ASPECTS: Aspect[] = ["9:16", "4:5", "1:1"];
const CATEGORIES: { id: GarmentCategory; label: string }[] = [
  { id: "tops", label: "Tops / Kurtis" },
  { id: "bottoms", label: "Bottoms" },
  { id: "one-pieces", label: "Full dress / One-piece" },
];

const FALLBACK_TEXT: Record<string, string> = {
  GLOBAL_CAP_REACHED: "Today's AI slots are used up.",
  NO_CREDITS: "You have no AI credits left.",
  PLAN_EXPIRED: "Your trial has ended.",
  AI_QUOTA: "The AI server hit its GPU limit.",
  AI_TIMEOUT: "The AI took too long (90 s).",
  AI_UNAVAILABLE: "The AI server is unavailable.",
  AI_NOT_CONFIGURED: "AI try-on isn't set up yet.",
  STORAGE: "Could not save the AI result.",
  NETWORK: "You seem to be offline.",
};

interface AiStatus {
  slotsLeftToday: number;
  credits: number;
  aiConfigured: boolean;
}

export function StudioEditor() {
  const { profile, user, isPro, refresh } = useProfile();
  const assets = useStudioAssets();

  const [step, setStep] = useState<Step>(1);
  const [original, setOriginal] = useState<(CompressedImage & { url: string }) | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [engine, setEngine] = useState<{ progress: number; label: string; ready: boolean; error?: string }>({
    progress: 0,
    label: "Preparing engine",
    ready: false,
  });

  const [mode, setMode] = useState<Mode>("studio");
  const [studioId, setStudioId] = useState("ivory-seamless");
  const [mannequinId, setMannequinId] = useState("none");
  const [presetId, setPresetId] = useState<string | null>(null);
  const [category, setCategory] = useState<GarmentCategory>("one-pieces");
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);

  const [processing, setProcessing] = useState<{ label: string; progress: number | null } | null>(null);
  const [subject, setSubject] = useState<Scene["subject"]>(null);
  const [cutout, setCutout] = useState<HTMLImageElement | null>(null);
  const [transform, setTransform] = useState<SubjectTransform>({ x: 0.5, y: 0.5, scale: 0.65 });

  const [shopName, setShopName] = useState("");
  const [sku, setSku] = useState("");
  const [fabric, setFabric] = useState("");
  const [price, setPrice] = useState("");
  const [sizes, setSizes] = useState<string[]>(["M", "L", "XL"]);
  const [frameId, setFrameId] = useState("gold-classic");
  const [aspect, setAspect] = useState<Aspect>("9:16");

  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [brandLine, setBrandLine] = useState("");
  const [brandLoaded, setBrandLoaded] = useState(false);
  const logoImg = useAssetImage(logoUrl);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState<null | "image" | "share" | "reel">(null);
  const [reelProgress, setReelProgress] = useState(0);
  const [reel, setReel] = useState<ReelResult | null>(null);
  const lastSavedKey = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // ---------- assets ----------
  const studio = assets.studios.find((s) => s.id === studioId) ?? assets.studios[0];
  const frameAsset = assets.frames.find((f) => f.id === frameId);
  const mannequinAsset = assets.mannequins.find((m) => m.id === mannequinId);
  const bgImg = useAssetImage(studio?.file);
  const frameImg = useAssetImage(frameAsset && frameAsset.id !== "none" ? frameAsset.file : null);
  const mannequinImg = useAssetImage(mannequinAsset?.file ?? null);
  // Placeholder silhouettes are never shown; only licensed model photos appear.
  const models = useMemo(() => assets.models.filter((m) => !m.placeholder), [assets.models]);
  const preset = models.find((m) => m.id === presetId) ?? null;

  useEffect(() => {
    if (profile?.shop_name && !shopName) setShopName(profile.shop_name);
  }, [profile?.shop_name, shopName]);

  useEffect(() => {
    if (!presetId && models.length) setPresetId(models[0].id);
  }, [models, presetId]);

  // ---------- Customer logo + description (saved on this device, per user) ----------
  useEffect(() => {
    if (!user?.id || brandLoaded) return;
    const b = loadBrand(user.id);
    setLogoUrl(b.logoDataUrl);
    setBrandLine(b.description);
    setBrandLoaded(true);
  }, [user?.id, brandLoaded]);

  useEffect(() => {
    if (!user?.id || !brandLoaded) return;
    const t = setTimeout(() => {
      if (!saveBrand(user.id, { logoDataUrl: logoUrl, description: brandLine })) {
        toast.error("Couldn't save your logo on this device.");
      }
    }, 400);
    return () => clearTimeout(t);
  }, [user?.id, brandLoaded, logoUrl, brandLine]);

  const onLogo = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Please choose an image for your logo.");
    try {
      setLogoUrl(await compressLogo(file));
      setReel(null);
      toast.success("Logo added — it appears bottom-right on every export.");
    } catch {
      toast.error("Could not read this logo. Try a PNG or JPG.");
    }
  };

  // ---------- Step 1: preload bg-removal model with progress ----------
  // The cut-out model is ~55 MB. Downloading it the moment the page opens fights the page's own
  // JS, fonts and images for a phone's bandwidth, so it starts once the page has finished loading
  // and the browser is idle, or right away when the seller picks a photo, whichever comes first.
  // The service worker caches the files it downloads, so it is a one-time download.
  const startEngineRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    let started = false;
    let cancelled = false;
    const onProgress = (progress: number, label: string) =>
      setEngine((e) => ({ ...e, progress, label, ready: progress >= 1 }));
    const start = () => {
      if (started || cancelled) return;
      started = true;
      preloadBgRemoval(onProgress)
        .then(() => setEngine({ progress: 1, label: "Ready", ready: true }))
        .catch((e) => {
          console.error(e);
          setEngine((s) => ({ ...s, error: "Could not load the cut-out engine. Check your connection and reload." }));
        });
    };
    startEngineRef.current = start;

    let idleId: number | undefined;
    let timerId: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if ("requestIdleCallback" in window) idleId = window.requestIdleCallback(start, { timeout: 3000 });
      else timerId = setTimeout(start, 1500);
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });

    return () => {
      cancelled = true;
      window.removeEventListener("load", schedule);
      if (idleId !== undefined) window.cancelIdleCallback(idleId);
      if (timerId !== undefined) clearTimeout(timerId);
      unsubscribeBgProgress(onProgress);
    };
  }, []);

  const refreshAiStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/generate/status", { cache: "no-store" });
      if (res.ok) setAiStatus(await res.json());
    } catch {
      /* offline */
    }
  }, []);

  useEffect(() => {
    if (step === 2 && publicEnv.enableAiTryOn) void refreshAiStatus();
  }, [step, refreshAiStatus]);

  // ---------- Step 1: upload / camera ----------
  const onFile = async (file: File | undefined | null) => {
    if (!file) return;
    startEngineRef.current();
    if (!file.type.startsWith("image/") && !/\.(heic|heif)$/i.test(file.name)) {
      toast.error("Please choose a photo.");
      return;
    }
    setCompressing(true);
    try {
      const c = await compressImage(file, 1024);
      if (original) URL.revokeObjectURL(original.url);
      setOriginal({ ...c, url: URL.createObjectURL(c.blob) });
      setSubject(null);
      setCutout(null);
      setReel(null);
      setFallbackReason(null);
      toast.success(`Photo ready — compressed to ${c.sizeKB} KB (${c.width}×${c.height})`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read this photo.");
    } finally {
      setCompressing(false);
    }
  };

  // ---------- Mode B: Instant Studio ----------
  const runInstantStudio = useCallback(
    async (blob: Blob) => {
      setProcessing({ label: "Removing background…", progress: null });
      try {
        let img = cutout;
        if (!img) {
          const png = await removeBg(blob, (p, label) => setProcessing({ label: `${label}…`, progress: p }));
          img = await blobToImage(png);
          setCutout(img);
        }
        setSubject({ image: img, kind: "cutout" });
        setTransform(defaultTransform("cutout", img, aspect));
        setReel(null);
        setStep(3);
        toast.success("Studio shot ready! Drag to move, pinch to resize.");
      } catch (e) {
        console.error(e);
        toast.error("Background removal failed. Try a clearer photo with the dress in full view.");
      } finally {
        setProcessing(null);
      }
    },
    [cutout, aspect]
  );

  // ---------- Mode A: AI Model Try-On ----------
  const runAiTryOn = async () => {
    if (!original || !preset) return;
    setProcessing({ label: "Sending to AI studio… (up to 90 seconds)", progress: null });
    const switchToFallback = async (reason: string, message?: string) => {
      setFallbackReason(reason);
      setMode("studio");
      toast.message(message ?? `${FALLBACK_TEXT[reason] ?? "AI is unavailable."} Switching to Instant Studio.`);
      await runInstantStudio(original.blob);
    };
    try {
      const personSrc = await fetch(preset.file);
      if (!personSrc.ok) throw new Error("Could not load model photo");
      const personBlob = await personSrc.blob();
      // Full-size copies for FASHN; under-512 px JPEG references for Workers AI FLUX.2 klein.
      const [person, personRef, garmentRef] = await Promise.all([
        compressImage(personBlob, 1024),
        compressImage(personBlob, 504, { jpeg: true }),
        compressImage(original.blob, 504, { jpeg: true }),
      ]);

      const fd = new FormData();
      fd.append("garment", original.blob, "garment.webp");
      fd.append("person", person.blob, "person.webp");
      fd.append("garment_ref", garmentRef.blob, "garment.jpg");
      fd.append("person_ref", personRef.blob, "person.jpg");
      fd.append("category", category);
      fd.append("preset_id", preset.id);

      const tick = setInterval(() => {
        setProcessing((p) => (p ? { ...p, label: rotateAiLabel(p.label) } : p));
      }, 6000);
      let res: Response;
      try {
        res = await fetch("/api/generate", { method: "POST", body: fd });
      } finally {
        clearInterval(tick);
      }
      const data = (await res.json().catch(() => ({}))) as {
        resultUrl?: string;
        creditsRemaining?: number;
        fallbackSuggested?: boolean;
        reason?: string;
        error?: string;
      };
      void refresh();
      void refreshAiStatus();
      if (!res.ok || !data.resultUrl) {
        if (data.fallbackSuggested) {
          setProcessing(null);
          await switchToFallback(data.reason ?? "AI_UNAVAILABLE", data.error);
          return;
        }
        throw new Error(data.error ?? "AI try-on failed");
      }
      setProcessing({ label: "Loading result…", progress: null });
      const img = await loadImage(data.resultUrl);
      setSubject({ image: img, kind: "photo" });
      setTransform(defaultTransform("photo", img, aspect));
      setReel(null);
      setStep(3);
      toast.success(`AI try-on ready! ${data.creditsRemaining ?? 0} credits left.`);
    } catch (e) {
      console.error(e);
      setProcessing(null);
      if (!navigator.onLine) {
        await switchToFallback("NETWORK");
        return;
      }
      toast.error(e instanceof Error ? e.message : "AI try-on failed");
    } finally {
      setProcessing(null);
    }
  };

  const onGenerate = () => {
    if (!original) return;
    if (mode === "ai" && publicEnv.enableAiTryOn) void runAiTryOn();
    else void runInstantStudio(original.blob);
  };

  // ---------- Step 3 helpers ----------
  const scene: Scene = useMemo(
    () => ({
      subject,
      background: bgImg,
      mannequin:
        mannequinImg && mannequinAsset?.placement && subject?.kind === "cutout"
          ? { image: mannequinImg, placement: mannequinAsset.placement }
          : null,
      transform,
      frame: frameImg,
      text: { shopName, sku, fabric, price, sizes },
      brand: { logo: logoImg, description: brandLine },
    }),
    [subject, bgImg, mannequinImg, mannequinAsset?.placement, transform, frameImg, shopName, sku, fabric, price, sizes, logoImg, brandLine]
  );

  const watermark = !isPro;

  const changeAspect = (a: Aspect) => {
    setAspect(a);
    if (subject?.kind === "photo") setTransform(defaultTransform("photo", subject.image, a));
    setReel(null);
  };

  const resetPosition = () => {
    if (subject) setTransform(defaultTransform(subject.kind, subject.image, aspect));
  };

  const renderFull = (): HTMLCanvasElement => {
    const { w, h } = ASPECT_SIZES[aspect];
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    renderCatalog(c.getContext("2d")!, w, h, scene, { watermark });
    return c;
  };

  const caption = () =>
    [
      shopName && `*${shopName}*`,
      sku && `Design No. ${sku}`,
      fabric && `Fabric: ${fabric}`,
      price && `Rate: ${formatPrice(price)}`,
      sizes.length ? `Sizes: ${sizes.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");

  const fileBase = () => `vastrai-${(sku || "catalog").replace(/[^a-z0-9-]+/gi, "-").toLowerCase()}`;

  /** Saves each distinct export once: cloud for Pro (server-gated), IndexedDB for everyone else. */
  const saveToHistory = async (canvas: HTMLCanvasElement) => {
    const key = JSON.stringify({ t: transform, aspect, studioId, frameId, shopName, sku, fabric, price, sizes, mannequinId, k: subject?.kind, logo: logoUrl?.length ?? 0, brandLine });
    if (lastSavedKey.current === key) return;
    lastSavedKey.current = key;
    const historyMode = subject?.kind === "photo" ? "ai_tryon" : "studio";
    try {
      const [{ blob: image }, thumb] = await Promise.all([encodeCanvas(canvas), makeThumbnail(canvas)]);
      if (isPro) {
        const fd = new FormData();
        fd.append("image", image, "export.webp");
        fd.append("thumb", thumb, "thumb.webp");
        fd.append("mode", historyMode);
        fd.append("aspect", aspect);
        fd.append("sku_code", sku);
        fd.append("fabric", fabric);
        fd.append("price", price);
        fd.append("sizes", JSON.stringify(sizes));
        if (presetId && historyMode === "ai_tryon") fd.append("preset_id", presetId);
        const res = await fetch("/api/history", { method: "POST", body: fd });
        if (res.ok) return;
      }
      await addLocalHistory({ image, thumb, mode: historyMode, sku_code: sku, fabric, price, sizes, aspect });
    } catch (e) {
      console.warn("history save failed", e);
      lastSavedKey.current = null;
    }
  };

  const onDownloadImage = async () => {
    if (!subject) return;
    setBusy("image");
    try {
      await ensureCanvasFonts(scene);
      const canvas = renderFull();
      const blob = await canvasToBlob(canvas, "image/jpeg", 0.92);
      downloadBlob(blob, `${fileBase()}.jpg`);
      toast.success("Image downloaded");
      void saveToHistory(canvas);
    } catch {
      toast.error("Could not create the image.");
    } finally {
      setBusy(null);
    }
  };

  const onShareWhatsApp = async () => {
    if (!subject) return;
    setBusy("share");
    try {
      await ensureCanvasFonts(scene);
      const canvas = renderFull();
      const useReel = reel && !reel.isWebm;
      const blob = useReel ? reel.blob : await canvasToBlob(canvas, "image/jpeg", 0.92);
      const name = useReel ? `${fileBase()}.${reel.extension}` : `${fileBase()}.jpg`;
      const result = await shareFileOrDownload(blob, name, caption());
      if (result === "downloaded") toast.success("Saved. Attach it in the WhatsApp chat that just opened.");
      if (result === "shared") toast.success("Shared!");
      void saveToHistory(canvas);
    } catch {
      toast.error("Sharing failed. Use Download instead.");
    } finally {
      setBusy(null);
    }
  };

  const onExportReel = async () => {
    if (!subject) return;
    if (!canExportReel()) {
      toast.error("Video export isn't supported in this browser. Use Download Image, or the latest Chrome/Safari.");
      return;
    }
    setBusy("reel");
    setReelProgress(0);
    try {
      const result = await exportReel(scene, { watermark, onProgress: setReelProgress });
      setReel(result);
      if (result.isWebm) toast.warning(WEBM_WARNING, { duration: 9000 });
      else toast.success("6-second reel ready!");
      void saveToHistory(renderFull());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Reel export failed");
    } finally {
      setBusy(null);
    }
  };

  const toggleSize = (s: string) =>
    setSizes((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : SIZES.filter((x) => x === s || prev.includes(x))));

  const aiDisabledReason = !aiStatus
    ? null
    : !aiStatus.aiConfigured
      ? "AI try-on isn't set up yet."
      : aiStatus.credits <= 0
        ? "No AI credits left."
        : aiStatus.slotsLeftToday <= 0
          ? "Today's AI slots are used up."
          : null;

  // ---------- render ----------
  return (
    <div className="mx-auto max-w-3xl">
      <Stepper step={step} onStep={(s) => (s < step || (s === 2 && original) || (s === 3 && subject)) && setStep(s)} />

      {step === 1 && (
        <section className="card mt-4 p-4">
          <h1 className="text-lg font-bold">1. Add your dress photo</h1>
          <p className="mt-1 text-sm text-zinc-400">Hanger or floor photo is fine. Keep the full garment in view.</p>

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          <div className="mt-4 grid grid-cols-2 gap-3">
            <button className="btn-gold h-24 flex-col text-base" onClick={() => cameraInputRef.current?.click()} disabled={compressing}>
              <Camera className="h-6 w-6" /> Take photo
            </button>
            <button className="btn-ghost h-24 flex-col text-base" onClick={() => fileInputRef.current?.click()} disabled={compressing}>
              <Upload className="h-6 w-6" /> Upload
            </button>
          </div>

          {compressing && (
            <p className="mt-4 flex items-center gap-2 text-sm text-zinc-300">
              <Loader2 className="h-4 w-4 animate-spin" /> Compressing photo…
            </p>
          )}

          {original && (
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-line bg-ink p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={original.url} alt="Your garment" className="h-24 w-20 rounded-lg object-cover" />
              <div className="flex-1 text-sm">
                <p className="font-semibold text-emerald">
                  <Check className="mr-1 inline h-4 w-4" />
                  Compressed to {original.sizeKB} KB
                </p>
                <p className="text-zinc-400">
                  {original.width}×{original.height} · {original.type === "image/webp" ? "WebP" : "JPEG"}
                </p>
              </div>
            </div>
          )}

          <div className="mt-4">
            {engine.error ? (
              <p className="text-sm text-red-400">{engine.error}</p>
            ) : engine.ready ? (
              <p className="text-xs text-emerald">
                <Check className="mr-1 inline h-3.5 w-3.5" /> Instant Studio engine ready (works offline)
              </p>
            ) : (
              <ProgressBar value={engine.progress} label={`${engine.label} (one-time download)`} />
            )}
          </div>

          <button className="btn-emerald mt-4 w-full" disabled={!original || compressing} onClick={() => setStep(2)}>
            Next: choose style
          </button>
        </section>
      )}

      {step === 2 && original && (
        <section className="card mt-4 p-4">
          <h1 className="text-lg font-bold">2. Choose a style</h1>

          {fallbackReason && (
            <div className="mt-3 flex gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                {FALLBACK_TEXT[fallbackReason] ?? "AI try-on is unavailable."} We switched you to <b>Instant Studio</b> — your photo and
                settings are kept. Any used credit was refunded.
              </p>
            </div>
          )}

          {publicEnv.enableAiTryOn && (
          <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-ink p-1" role="tablist">
            <button
              role="tab"
              aria-selected={mode === "ai"}
              className={`btn ${mode === "ai" ? "bg-gold text-ink" : "text-zinc-300"}`}
              onClick={() => setMode("ai")}
            >
              <Sparkles className="h-4 w-4" /> AI Model Try-On
            </button>
            <button
              role="tab"
              aria-selected={mode === "studio"}
              className={`btn ${mode === "studio" ? "bg-gold text-ink" : "text-zinc-300"}`}
              onClick={() => setMode("studio")}
            >
              <Wand2 className="h-4 w-4" /> Instant Studio
            </button>
          </div>
          )}

          {mode === "ai" && publicEnv.enableAiTryOn ? (
            <div className="mt-4 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full bg-emerald/15 px-3 py-1 font-semibold text-emerald">
                  {aiStatus ? `${aiStatus.slotsLeftToday} AI slots left today` : "Checking AI slots…"}
                </span>
                {aiStatus && <span className="rounded-full border border-line px-3 py-1 text-zinc-300">{aiStatus.credits} credits</span>}
              </div>

              <div>
                <span className="label">Model</span>
                {(["ethnic", "western"] as const).map((cat) => {
                  const list = models.filter((m) => m.category === cat);
                  if (!list.length) return null;
                  return (
                    <div key={cat} className="mb-3">
                      <p className="mb-2 text-xs capitalize text-zinc-500">{cat}</p>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {list.map((m) => (
                          <button
                            key={m.id}
                            onClick={() => setPresetId(m.id)}
                            className={`relative overflow-hidden rounded-xl border-2 ${presetId === m.id ? "border-gold" : "border-transparent"}`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={m.file} alt={m.label} className="aspect-[3/4] w-full object-cover" loading="lazy" />
                            <span className="absolute inset-x-0 bottom-0 bg-black/60 px-1 py-0.5 text-[11px]">{m.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
                {models.length === 0 && (
                  <p className="rounded-xl border border-line bg-ink p-3 text-sm text-zinc-300">
                    New AI models are being added. Use Instant Studio for now — it&apos;s unlimited and your credits stay safe.
                  </p>
                )}
              </div>

              <div>
                <span className="label">Garment type</span>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setCategory(c.id)}
                      className={`chip ${category === c.id ? "border-gold bg-gold/15 text-gold" : "border-line text-zinc-300"}`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              {aiDisabledReason && (
                <p className="text-sm text-amber-300">
                  {aiDisabledReason} Instant Studio is still unlimited.{" "}
                  {!isPro && (
                    <Link href="/pro" className="underline">
                      Go Pro for {business.pricing.proPassCredits} more credits.
                    </Link>
                  )}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <BackgroundPicker
                studios={assets.studios}
                value={studioId}
                onChange={(id) => {
                  setStudioId(id);
                  setReel(null);
                }}
              />
              <div>
                <span className="label">Stand</span>
                <div className="flex flex-wrap gap-2">
                  {assets.mannequins.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => setMannequinId(m.id)}
                      className={`chip ${mannequinId === m.id ? "border-gold bg-gold/15 text-gold" : "border-line text-zinc-300"}`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {processing ? (
            <div className="mt-5 rounded-xl border border-line bg-ink p-4">
              <p className="mb-2 flex items-center gap-2 text-sm text-zinc-200">
                <Loader2 className="h-4 w-4 animate-spin text-gold" /> {processing.label}
              </p>
              {processing.progress !== null ? (
                <ProgressBar value={processing.progress} />
              ) : (
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div className="h-full w-1/3 animate-pulse rounded-full bg-gold" />
                </div>
              )}
            </div>
          ) : (
            <div className="mt-5 flex gap-2">
              <button className="btn-ghost" onClick={() => setStep(1)}>
                <ChevronLeft className="h-4 w-4" /> Back
              </button>
              <button
                className="btn-emerald flex-1"
                onClick={onGenerate}
                disabled={mode === "ai" && (!preset || Boolean(aiDisabledReason))}
              >
                {mode === "ai" && publicEnv.enableAiTryOn ? (
                  <>
                    <Sparkles className="h-4 w-4" /> Generate try-on (1 credit)
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" /> Create studio shot
                  </>
                )}
              </button>
            </div>
          )}
        </section>
      )}

      {step === 3 && subject && (
        <section className="mt-4 grid gap-4 md:grid-cols-[1fr_1fr]">
          <div className="space-y-3">
            <CanvasPreview scene={scene} aspect={aspect} watermark={watermark} onTransform={setTransform} />
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Drag to move · pinch or scroll to resize</span>
              <button className="btn-ghost !min-h-[36px] !px-2 text-xs" onClick={resetPosition}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </div>
            {watermark && (
              <p className="text-xs text-zinc-500">
                Free exports include a small watermark.{" "}
                <Link href="/pro" className="text-gold underline">
                  Remove it with Pro
                </Link>
              </p>
            )}
          </div>

          <div className="card space-y-4 p-4">
            <h1 className="text-lg font-bold">3. Catalog details</h1>

            <div className="grid grid-cols-2 gap-3">
              <label className="col-span-2">
                <span className="label">Shop name</span>
                <input className="input" value={shopName} maxLength={40} onChange={(e) => setShopName(e.target.value)} />
              </label>
              <label>
                <span className="label">Design no. / SKU</span>
                <input className="input" value={sku} maxLength={24} onChange={(e) => setSku(e.target.value)} placeholder="D-1024" />
              </label>
              <label>
                <span className="label">Wholesale rate (₹)</span>
                <input
                  className="input"
                  inputMode="decimal"
                  value={price}
                  maxLength={10}
                  onChange={(e) => setPrice(e.target.value.replace(/[^\d.,/a-zA-Z ]/g, ""))}
                  placeholder="450"
                />
              </label>
              <label className="col-span-2">
                <span className="label">Fabric</span>
                <input className="input" value={fabric} maxLength={40} onChange={(e) => setFabric(e.target.value)} placeholder="Rayon, Georgette, Cotton…" />
              </label>
            </div>

            <div>
              <span className="label">Sizes</span>
              <div className="flex flex-wrap gap-2">
                {SIZES.map((s) => (
                  <button
                    key={s}
                    onClick={() => toggleSize(s)}
                    aria-pressed={sizes.includes(s)}
                    className={`chip ${sizes.includes(s) ? "border-emerald bg-emerald/15 text-emerald" : "border-line text-zinc-400"}`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="label">Your logo (bottom right)</span>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  void onLogo(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <div className="flex items-center gap-2">
                {logoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logoUrl} alt="Your logo" className="h-11 w-11 rounded-lg bg-white object-contain p-1" />
                )}
                <button className="btn-ghost flex-1" onClick={() => logoInputRef.current?.click()}>
                  <ImagePlus className="h-4 w-4" /> {logoUrl ? "Change logo" : "Add logo"}
                </button>
                {logoUrl && (
                  <button
                    className="btn-ghost !min-w-tap !px-2 text-red-300"
                    aria-label="Remove logo"
                    onClick={() => {
                      setLogoUrl(null);
                      setReel(null);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <input
                className="input mt-2"
                value={brandLine}
                maxLength={60}
                onChange={(e) => {
                  setBrandLine(e.target.value);
                  setReel(null);
                }}
                placeholder="Line under logo, e.g. Wholesale only · Ring Road, Surat"
              />
              <p className="mt-1 text-xs text-zinc-500">Saved on this phone for next time.</p>
            </div>

            <div>
              <span className="label">Aspect</span>
              <div className="grid grid-cols-3 gap-2">
                {ASPECTS.map((a) => (
                  <button
                    key={a}
                    onClick={() => changeAspect(a)}
                    className={`chip !rounded-xl ${aspect === a ? "border-gold bg-gold/15 text-gold" : "border-line text-zinc-300"}`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="label">Frame</span>
              <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {assets.frames.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setFrameId(f.id)}
                    className={`chip shrink-0 ${frameId === f.id ? "border-gold bg-gold/15 text-gold" : "border-line text-zinc-300"}`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {subject.kind === "cutout" && (
              <BackgroundPicker
                studios={assets.studios}
                value={studioId}
                onChange={(id) => {
                  setStudioId(id);
                  setReel(null);
                }}
                compact
              />
            )}

            {busy === "reel" && <ProgressBar value={reelProgress} label="Recording 6-second reel" />}

            <div className="grid gap-2">
              <button className="btn-gold" onClick={onDownloadImage} disabled={Boolean(busy)}>
                {busy === "image" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download Image
              </button>
              <button className="btn-ghost" onClick={onExportReel} disabled={Boolean(busy)}>
                {busy === "reel" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />} Export 6s Reel
              </button>
              {reel && (
                <div className="rounded-xl border border-line bg-ink p-3 text-sm">
                  <p className="mb-2 font-semibold text-emerald">
                    Reel ready ({reel.extension.toUpperCase()}, {(reel.blob.size / 1024 / 1024).toFixed(1)} MB)
                  </p>
                  {reel.isWebm && <p className="mb-2 text-amber-300">{WEBM_WARNING}</p>}
                  <button className="btn-ghost w-full" onClick={() => downloadBlob(reel.blob, `${fileBase()}.${reel.extension}`)}>
                    <Download className="h-4 w-4" /> Download reel
                  </button>
                </div>
              )}
              <button className="btn-emerald" onClick={onShareWhatsApp} disabled={Boolean(busy)}>
                {busy === "share" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />} Share to WhatsApp
                {reel && !reel.isWebm ? " (reel)" : ""}
              </button>
            </div>

            <div className="flex gap-2 border-t border-line pt-3">
              <button className="btn-ghost flex-1" onClick={() => setStep(2)}>
                <ChevronLeft className="h-4 w-4" /> Change style
              </button>
              <button
                className="btn-ghost flex-1"
                onClick={() => {
                  setOriginal(null);
                  setSubject(null);
                  setCutout(null);
                  setReel(null);
                  setFallbackReason(null);
                  setSku("");
                  setStep(1);
                }}
              >
                <ImagePlus className="h-4 w-4" /> New photo
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

const AI_LABELS = [
  "Sending to AI studio… (up to 90 seconds)",
  "Dressing the model…",
  "Matching fabric folds and drape…",
  "Adding studio lighting…",
  "Almost there…",
];
function rotateAiLabel(current: string) {
  const i = AI_LABELS.indexOf(current);
  return AI_LABELS[Math.min(AI_LABELS.length - 1, i + 1)];
}

function Stepper({ step, onStep }: { step: Step; onStep: (s: Step) => void }) {
  const items: { n: Step; label: string }[] = [
    { n: 1, label: "Photo" },
    { n: 2, label: "Style" },
    { n: 3, label: "Catalog" },
  ];
  return (
    <ol className="flex items-center gap-2">
      {items.map((it, i) => (
        <li key={it.n} className="flex flex-1 items-center gap-2">
          <button
            onClick={() => onStep(it.n)}
            className={`flex min-h-tap items-center gap-2 text-sm font-semibold ${step >= it.n ? "text-gold" : "text-zinc-500"}`}
          >
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs ${
                step > it.n ? "border-emerald bg-emerald text-white" : step === it.n ? "border-gold" : "border-zinc-700"
              }`}
            >
              {step > it.n ? <Check className="h-4 w-4" /> : it.n}
            </span>
            {it.label}
          </button>
          {i < items.length - 1 && <span className="h-px flex-1 bg-line" />}
        </li>
      ))}
    </ol>
  );
}

function BackgroundPicker({
  studios,
  value,
  onChange,
  compact,
}: {
  studios: { id: string; label: string; file: string }[];
  value: string;
  onChange: (id: string) => void;
  compact?: boolean;
}) {
  return (
    <div>
      <span className="label">Background</span>
      <div className={compact ? "flex gap-2 overflow-x-auto pb-1 no-scrollbar" : "grid grid-cols-3 gap-2"}>
        {studios.map((s) => (
          <button
            key={s.id}
            onClick={() => onChange(s.id)}
            className={`relative shrink-0 overflow-hidden rounded-xl border-2 ${value === s.id ? "border-gold" : "border-transparent"} ${
              compact ? "w-16" : ""
            }`}
            aria-label={s.label}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.file} alt="" className={`w-full object-cover ${compact ? "aspect-[3/4]" : "aspect-[9/12]"}`} />
            {!compact && <span className="absolute inset-x-0 bottom-0 bg-black/55 px-1 py-0.5 text-[11px]">{s.label}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
