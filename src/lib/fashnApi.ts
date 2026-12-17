import "server-only";
import { HfError } from "@/lib/hfSpace";
import type { GarmentCategory } from "@/lib/types";

/**
 * FASHN API (paid, https://docs.fashn.ai) — used only for active Pro users.
 * 1 credit per image ($0.075 each, bought in 100-credit top-ups that last
 * 12 months). The key lives only in the FASHN_API_KEY Cloudflare secret.
 */
const BASE = "https://api.fashn.ai/v1";
export const FASHN_BILLING_URL = "https://app.fashn.ai/billing";
export const FASHN_USAGE_URL = "https://app.fashn.ai/api/analytics";
export const FASHN_USD_PER_CREDIT = 0.075;
const POLL_MS = 1500;

function apiKey(): string {
  return process.env.FASHN_API_KEY ?? "";
}

export function fashnConfigured(): boolean {
  return Boolean(apiKey());
}

/** Below this balance Pro users quietly go to the free model instead. */
export function fashnMinCredits(): number {
  const n = Number.parseInt(process.env.FASHN_MIN_CREDITS ?? "3", 10);
  return Number.isFinite(n) && n >= 0 ? n : 3;
}

/** Warn the admin to top up once the balance falls to this many credits (or can't cover Pro users). */
export function fashnAlertCredits(): number {
  const n = Number.parseInt(process.env.FASHN_ALERT_CREDITS ?? "30", 10);
  return Number.isFinite(n) && n >= 0 ? n : 30;
}

/**
 * ok       — enough for every Pro user's remaining images and above the alert level.
 * low      — top up soon: below the alert level, or can't cover Pro users' remaining images.
 * critical — below FASHN_MIN_CREDITS (or unreadable/no key): Pro users are on the free model now.
 */
export type FashnAlert = "ok" | "low" | "critical";
export function fashnAlertLevel(balance: number | null, creditsNeeded: number): FashnAlert {
  if (balance === null || balance < fashnMinCredits()) return "critical";
  if (balance <= fashnAlertCredits() || balance < creditsNeeded) return "low";
  return "ok";
}

export interface FashnCredits {
  total: number;
  subscription: number;
  onDemand: number;
}

/** GET /v1/credits. Throws on any failure. */
export async function getFashnCredits(timeoutMs = 8000): Promise<FashnCredits> {
  const res = await fetch(`${BASE}/credits`, {
    headers: { Authorization: `Bearer ${apiKey()}` },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as {
    credits?: { total?: number; subscription?: number; on_demand?: number };
    message?: string;
    error?: string;
  } | null;
  if (!res.ok || !data?.credits) {
    throw new Error(`FASHN credits ${res.status}: ${data?.message ?? data?.error ?? "no data"}`);
  }
  return {
    total: Number(data.credits.total ?? 0),
    subscription: Number(data.credits.subscription ?? 0),
    onDemand: Number(data.credits.on_demand ?? 0),
  };
}

// A short per-isolate cache so a busy minute doesn't hit /v1/credits for every try-on.
let cached: { at: number; total: number } | null = null;
const CACHE_MS = 60_000;

/** True when FASHN has enough credits left to serve a Pro try-on. Never throws. */
export async function fashnHasCredits(): Promise<boolean> {
  if (!fashnConfigured()) return false;
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.total >= fashnMinCredits();
  try {
    const c = await getFashnCredits(4000);
    cached = { at: Date.now(), total: c.total };
    return c.total >= fashnMinCredits();
  } catch (e) {
    console.error("[fashn] balance check failed", e instanceof Error ? e.message : e);
    return false;
  }
}

function markEmpty() {
  cached = { at: Date.now(), total: 0 };
}

async function toDataUri(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return `data:${blob.type || "image/jpeg"};base64,${btoa(bin)}`;
}

function base64ToBytes(b64: string): ArrayBuffer {
  const bin = atob(b64.replace(/^data:[^;]+;base64,/, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

interface FashnStatus {
  id?: string;
  status?: "starting" | "in_queue" | "processing" | "completed" | "failed";
  output?: string[];
  error?: { name?: string; message?: string } | string | null;
  message?: string;
}

/** tryon-v1.6: submit, then poll /v1/status/{id} until done or the budget runs out. */
export async function runFashnTryOn(opts: {
  person: Blob;
  garment: Blob;
  category: GarmentCategory;
  timeoutMs: number;
}): Promise<{ bytes: ArrayBuffer; contentType: string }> {
  if (!fashnConfigured()) throw new HfError("FASHN_API_KEY not set", "config");
  const deadline = Date.now() + opts.timeoutMs;
  const headers = { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json" };

  const run = await fetch(`${BASE}/run`, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(Math.max(1000, deadline - Date.now())),
    body: JSON.stringify({
      model_name: "tryon-v1.6",
      inputs: {
        model_image: await toDataUri(opts.person),
        garment_image: await toDataUri(opts.garment),
        category: opts.category,
        mode: "balanced",
        garment_photo_type: "auto",
        num_samples: 1,
        output_format: "jpeg",
        return_base64: true,
        seed: Math.floor(Math.random() * 2_147_483_647),
      },
    }),
  });
  const submitted = (await run.json().catch(() => null)) as (FashnStatus & { error?: unknown }) | null;
  if (!run.ok || !submitted?.id) {
    const name = typeof submitted?.error === "string" ? submitted.error : "";
    if (run.status === 429 && /credit/i.test(`${name} ${submitted?.message ?? ""}`)) markEmpty();
    throw new HfError(`FASHN run ${run.status}: ${name} ${submitted?.message ?? ""}`.trim(), run.status === 429 ? "quota" : "upstream");
  }

  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    const res = await fetch(`${BASE}/status/${encodeURIComponent(submitted.id)}`, {
      headers,
      signal: AbortSignal.timeout(Math.max(1000, Math.min(10_000, deadline - Date.now()))),
      cache: "no-store",
    }).catch(() => null);
    if (!res || !res.ok) continue;
    const s = (await res.json().catch(() => null)) as FashnStatus | null;
    if (!s) continue;
    if (s.status === "failed") {
      const err = typeof s.error === "object" && s.error ? `${s.error.name}: ${s.error.message}` : String(s.error);
      throw new HfError(`FASHN failed: ${err.slice(0, 200)}`, "upstream");
    }
    if (s.status === "completed") {
      const out = s.output?.[0];
      if (!out) throw new HfError("FASHN returned no image", "upstream");
      if (out.startsWith("http")) {
        const img = await fetch(out, { signal: AbortSignal.timeout(15_000) });
        if (!img.ok) throw new HfError(`FASHN image download ${img.status}`, "upstream");
        return { bytes: await img.arrayBuffer(), contentType: img.headers.get("content-type") || "image/jpeg" };
      }
      const type = /^data:([^;]+);/.exec(out)?.[1] ?? "image/jpeg";
      return { bytes: base64ToBytes(out), contentType: type };
    }
  }
  throw new HfError("FASHN took too long", "timeout");
}
