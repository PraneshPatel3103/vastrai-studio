import "server-only";
import { serverEnv } from "@/lib/env";
import { HfError } from "@/lib/hfSpace";
import type { GarmentCategory } from "@/lib/types";

/** Base64 without Node Buffer (Workers runtime). Chunked to keep the call stack small. */
function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

/**
 * Calls our own FASHN VTON v1.5 endpoint on Modal (modal/modal_app.py).
 * Auth: shared secret in the Authorization header. Scale-to-zero GPU, so the
 * first request after idle includes a cold start (~30–60 s).
 */
export async function runModalTryOn(opts: {
  person: Blob;
  garment: Blob;
  category: GarmentCategory;
  timeoutMs: number;
}): Promise<{ bytes: ArrayBuffer; contentType: string }> {
  const url = serverEnv.modalEndpointUrl();
  const secret = serverEnv.modalSecret();
  if (!url || !secret) throw new HfError("Modal endpoint not configured", "config");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
  try {
    const [person, garment] = await Promise.all([opts.person.arrayBuffer(), opts.garment.arrayBuffer()]);
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
      body: JSON.stringify({
        person: toBase64(person),
        garment: toBase64(garment),
        category: opts.category,
        garment_photo_type: "flat-lay",
        num_timesteps: 30,
        seed: 42,
      }),
      signal: controller.signal,
    });
    if (res.status === 401 || res.status === 404) throw new HfError(`Modal endpoint rejected the request (${res.status})`, "config");
    if (res.status === 429) throw new HfError("Modal rate limited", "quota");
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      // Modal returns 402/403-style errors when workspace credits run out.
      const kind = /credit|billing|quota|limit/i.test(text) || res.status === 402 ? "quota" : "upstream";
      throw new HfError(`Modal error ${res.status}`, kind);
    }
    const contentType = res.headers.get("content-type")?.split(";")[0] || "image/webp";
    if (!contentType.startsWith("image/")) throw new HfError("Modal returned no image", "upstream");
    return { bytes: await res.arrayBuffer(), contentType };
  } catch (e) {
    if (e instanceof HfError) throw e;
    if (controller.signal.aborted) throw new HfError("AI took longer than 90 seconds", "timeout");
    throw new HfError(e instanceof Error ? e.message : "Modal request failed", "upstream");
  } finally {
    clearTimeout(timer);
  }
}
