import "server-only";
import { serverEnv } from "@/lib/env";
import type { GarmentCategory } from "@/lib/types";

/**
 * Minimal Gradio queue REST client for ONE self-owned Hugging Face ZeroGPU Space.
 *   1. POST /gradio_api/upload                 → server-side file paths
 *   2. POST /gradio_api/call/<endpoint>        → { event_id }
 *   3. GET  /gradio_api/call/<endpoint>/<id>   → SSE stream; "complete" event carries outputs
 * ZeroGPU quota is charged to the account that owns HF_TOKEN, so we never rotate
 * across other people's Spaces.
 *
 * Verified against fashn-ai/fashn-vton-1.5 (Dec 2026): endpoint /try_on with
 *   person_image, garment_image, category (tops|bottoms|one-pieces),
 *   garment_photo_type (model|flat-lay), num_timesteps, guidance_scale, seed,
 *   segmentation_free → one image.
 * Parameters are mapped by name from /gradio_api/info so the code keeps working
 * if the Space's parameter order changes. Set HF_SPACE_ENDPOINT to pin the api_name.
 */

export class HfError extends Error {
  constructor(message: string, public kind: "quota" | "timeout" | "upstream" | "config") {
    super(message);
  }
}

interface GradioParam {
  label?: string;
  parameter_name?: string;
  parameter_has_default?: boolean;
  parameter_default?: unknown;
  component?: string;
  type?: { type?: string; enum?: string[] } | string;
  python_type?: { type?: string };
}
interface GradioInfo {
  named_endpoints?: Record<string, { parameters: GradioParam[] }>;
}

export function spaceBaseUrl(spaceId: string): string {
  const [owner, name] = spaceId.split("/");
  if (!owner || !name) throw new HfError("HF_SPACE_ID must look like owner/space-name", "config");
  const host = `${owner}-${name}`.toLowerCase().replace(/[^a-z0-9-]/g, "-");
  return `https://${host}.hf.space`;
}

function authHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${serverEnv.hfToken()}` };
}

let infoCache: { at: number; base: string; info: GradioInfo } | null = null;

async function getInfo(base: string, signal: AbortSignal): Promise<GradioInfo> {
  if (infoCache && infoCache.base === base && Date.now() - infoCache.at < 10 * 60 * 1000) return infoCache.info;
  const res = await fetch(`${base}/gradio_api/info`, { headers: authHeaders(), signal });
  if (!res.ok) throw new HfError(`Space info unavailable (${res.status}). Is the Space running?`, "upstream");
  const info = (await res.json()) as GradioInfo;
  infoCache = { at: Date.now(), base, info };
  return info;
}

function paramText(p: GradioParam): string {
  return `${p.parameter_name ?? ""} ${p.label ?? ""}`.toLowerCase();
}
function isImageParam(p: GradioParam): boolean {
  const c = (p.component ?? "").toLowerCase();
  const t = typeof p.type === "string" ? p.type : JSON.stringify(p.type ?? {});
  return c === "image" || /filedata|image/i.test(t) || /image/i.test(p.python_type?.type ?? "");
}
function allowsValue(p: GradioParam, value: string): boolean {
  const t = typeof p.type === "object" ? p.type?.enum : undefined;
  if (t?.length) return t.includes(value);
  return (p.python_type?.type ?? "").includes(value);
}

function pickEndpoint(info: GradioInfo): { name: string; params: GradioParam[] } {
  const endpoints = info.named_endpoints ?? {};
  const pinned = serverEnv.hfEndpoint();
  if (pinned) {
    const ep = endpoints[`/${pinned}`];
    if (!ep) throw new HfError(`Endpoint /${pinned} not found on the Space`, "config");
    return { name: pinned, params: ep.parameters };
  }
  // Auto-detect: the endpoint with at least two image inputs (person + garment).
  for (const [name, ep] of Object.entries(endpoints)) {
    if (ep.parameters.filter(isImageParam).length >= 2) return { name: name.replace(/^\//, ""), params: ep.parameters };
  }
  throw new HfError("Could not find a try-on endpoint on the Space. Set HF_SPACE_ENDPOINT.", "config");
}

async function uploadFile(base: string, file: Blob, filename: string, signal: AbortSignal) {
  const fd = new FormData();
  fd.append("files", file, filename);
  const res = await fetch(`${base}/gradio_api/upload`, { method: "POST", headers: authHeaders(), body: fd, signal });
  if (!res.ok) throw new HfError(`Upload to Space failed (${res.status})`, "upstream");
  const paths = (await res.json()) as string[];
  return {
    path: paths[0],
    orig_name: filename,
    mime_type: file.type || "image/png",
    meta: { _type: "gradio.FileData" },
  };
}

function buildData(
  params: GradioParam[],
  person: unknown,
  garment: unknown,
  category: GarmentCategory
): unknown[] {
  const imageParams = params.filter(isImageParam);
  let personIdx = params.findIndex((p) => isImageParam(p) && /person|model|human|subject|body/.test(paramText(p)));
  let garmentIdx = params.findIndex((p) => isImageParam(p) && /garment|cloth|product|dress|apparel|outfit/.test(paramText(p)));
  if (personIdx < 0) personIdx = params.indexOf(imageParams[0]);
  if (garmentIdx < 0 || garmentIdx === personIdx) {
    garmentIdx = params.findIndex((p, i) => isImageParam(p) && i !== personIdx);
  }
  if (personIdx < 0 || garmentIdx < 0) throw new HfError("Space endpoint needs two image inputs", "config");

  return params.map((p, i) => {
    const t = paramText(p);
    if (i === personIdx) return person;
    if (i === garmentIdx) return garment;
    if (/category/.test(t)) return category;
    if (/photo.?type/.test(t)) return allowsValue(p, "flat-lay") ? "flat-lay" : p.parameter_default ?? null;
    if (/seed/.test(t) && !p.parameter_has_default) return 42;
    // 30 steps ≈ 40% less ZeroGPU time than the Space default (50) with similar quality.
    if (/timestep|sampling steps/.test(t)) return 30;
    return p.parameter_has_default ? p.parameter_default : null;
  });
}

/** Recursively finds the first output file URL / path in Gradio outputs. */
function findOutputUrl(base: string, value: unknown): string | null {
  if (!value) return null;
  if (Array.isArray(value)) {
    for (const v of value) {
      const u = findOutputUrl(base, v);
      if (u) return u;
    }
    return null;
  }
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    if (typeof o.url === "string" && o.url) return o.url;
    if (typeof o.path === "string" && o.path) return `${base}/gradio_api/file=${o.path}`;
    for (const k of ["image", "value", "data"]) {
      const u = findOutputUrl(base, o[k]);
      if (u) return u;
    }
  }
  return null;
}

function classifyError(msg: string): HfError {
  if (/quota|exceeded|zerogpu|gpu task aborted|rate limit|429/i.test(msg)) return new HfError(msg, "quota");
  return new HfError(msg || "The AI Space returned an error", "upstream");
}

async function readSseResult(res: Response): Promise<unknown> {
  if (!res.body) throw new HfError("Empty response from Space", "upstream");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let event = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).replace(/\r$/, "");
      buffer = buffer.slice(nl + 1);
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) {
        const payload = line.slice(5).trim();
        if (event === "complete") {
          reader.cancel().catch(() => undefined);
          return JSON.parse(payload);
        }
        if (event === "error") {
          reader.cancel().catch(() => undefined);
          let msg = payload;
          try {
            const parsed = JSON.parse(payload);
            msg = typeof parsed === "string" ? parsed : parsed?.message ?? parsed?.error ?? "";
          } catch {
            /* plain text */
          }
          throw classifyError(msg || "Space error (possibly GPU quota)");
        }
      }
    }
  }
  throw new HfError("Space closed the stream without a result", "upstream");
}

export async function runTryOn(opts: {
  person: Blob;
  garment: Blob;
  category: GarmentCategory;
  timeoutMs?: number;
}): Promise<{ bytes: ArrayBuffer; contentType: string }> {
  const base = spaceBaseUrl(serverEnv.hfSpaceId());
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 90_000);
  try {
    const info = await getInfo(base, controller.signal);
    const { name, params } = pickEndpoint(info);
    const [personFile, garmentFile] = await Promise.all([
      uploadFile(base, opts.person, "person.webp", controller.signal),
      uploadFile(base, opts.garment, "garment.webp", controller.signal),
    ]);
    const data = buildData(params, personFile, garmentFile, opts.category);

    const call = await fetch(`${base}/gradio_api/call/${name}`, {
      method: "POST",
      headers: { ...authHeaders(), "content-type": "application/json" },
      body: JSON.stringify({ data }),
      signal: controller.signal,
    });
    if (call.status === 429) throw new HfError("Space rate limited", "quota");
    if (!call.ok) throw new HfError(`Space call failed (${call.status})`, "upstream");
    const { event_id } = (await call.json()) as { event_id: string };

    const stream = await fetch(`${base}/gradio_api/call/${name}/${event_id}`, {
      headers: { ...authHeaders(), accept: "text/event-stream" },
      signal: controller.signal,
    });
    if (!stream.ok) throw new HfError(`Space result failed (${stream.status})`, "upstream");
    const outputs = await readSseResult(stream);
    const url = findOutputUrl(base, outputs);
    if (!url) throw new HfError("Space returned no image", "upstream");

    const img = await fetch(url, { headers: authHeaders(), signal: controller.signal });
    if (!img.ok) throw new HfError(`Could not download result (${img.status})`, "upstream");
    const contentType = img.headers.get("content-type")?.split(";")[0] || "image/webp";
    return { bytes: await img.arrayBuffer(), contentType };
  } catch (e) {
    if (e instanceof HfError) throw e;
    if (controller.signal.aborted) throw new HfError("AI took longer than 90 seconds", "timeout");
    throw new HfError(e instanceof Error ? e.message : "Unknown Space error", "upstream");
  } finally {
    clearTimeout(timer);
  }
}
