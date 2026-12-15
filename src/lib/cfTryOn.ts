import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { HfError } from "@/lib/hfSpace";
import type { GarmentCategory } from "@/lib/types";

export const CF_TRYON_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
/** Portrait 3:4, matching the model preset photos. */
const OUT_W = 768;
const OUT_H = 1024;

const GARMENT: Record<GarmentCategory, { item: string; region: string }> = {
  tops: {
    item: "top (kurti, kurta, blouse or shirt)",
    region: "upper-body garment only; keep her lower-body clothing unchanged",
  },
  bottoms: {
    item: "bottom wear (salwar, palazzo, skirt or trousers)",
    region: "lower-body garment only; keep her upper-body clothing unchanged",
  },
  "one-pieces": {
    item: "full outfit (saree, lehenga, gown, dress or kurta set), including any dupatta or pallu shown",
    region: "whole outfit",
  },
};

/**
 * Prompt follows BFL's try-on guidance: reference images by position, say
 * exactly what changes, and list explicitly what must stay the same.
 */
export function buildTryOnPrompt(category: GarmentCategory): string {
  const g = GARMENT[category];
  return [
    `The woman from the first image is wearing the exact ${g.item} from the second image.`,
    `Replace her ${g.region}.`,
    "Keep her face, identity, skin tone, hairstyle, jewellery, expression, body shape and pose exactly the same as in the first image.",
    "Keep the background, camera framing and lighting exactly the same as in the first image.",
    "Copy the garment from the second image faithfully: same colours, print, embroidery, borders, buttons, neckline, sleeve length and fabric texture, with natural folds and drape on her body.",
    "Ignore any hanger, mannequin, hands, tags or background in the second image.",
    "Photorealistic fashion catalogue photograph, sharp focus, true-to-life fabric colour.",
  ].join(" ");
}

function getAi() {
  try {
    return getCloudflareContext().env.AI ?? null;
  } catch {
    return null; // not running on Workers (build / plain next dev)
  }
}

export function cfConfigured() {
  return Boolean(getAi());
}

function base64ToBytes(b64: string): ArrayBuffer {
  const bin = atob(b64.replace(/^data:image\/\w+;base64,/, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

function sniffType(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf, 0, Math.min(12, buf.byteLength));
  if (b[0] === 0x89 && b[1] === 0x50) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) return "image/webp";
  return "";
}

/**
 * FLUX.2 [klein] 4B on Cloudflare Workers AI (Apache-2.0, free 10k neurons/day).
 * Reference images must be under 512×512, so the browser sends small JPEG
 * copies (person_ref / garment_ref) alongside the full-size uploads.
 */
export async function runCfTryOn(opts: {
  person: Blob;
  garment: Blob;
  category: GarmentCategory;
  timeoutMs: number;
}): Promise<{ bytes: ArrayBuffer; contentType: string }> {
  const ai = getAi();
  if (!ai) throw new HfError("Workers AI binding not configured", "config");

  const form = new FormData();
  form.append("prompt", buildTryOnPrompt(opts.category));
  form.append("input_image_0", opts.person, "person.jpg");
  form.append("input_image_1", opts.garment, "garment.jpg");
  form.append("width", String(OUT_W));
  form.append("height", String(OUT_H));
  form.append("seed", String(Math.floor(Math.random() * 2_147_483_647)));
  // The multipart boundary must travel in the content type.
  const body = new Response(form);
  const contentTypeHeader = body.headers.get("content-type") ?? "multipart/form-data";

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      ai.run(CF_TRYON_MODEL, { multipart: { body: body.body, contentType: contentTypeHeader } }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new HfError("AI took longer than 90 seconds", "timeout")), opts.timeoutMs);
      }),
    ]);
    const image =
      typeof result === "string"
        ? result
        : result && typeof result === "object" && "image" in result
          ? (result as { image?: unknown }).image
          : null;
    if (typeof image !== "string" || !image) throw new HfError("Workers AI returned no image", "upstream");
    const bytes = base64ToBytes(image);
    const contentType = sniffType(bytes);
    if (!contentType) throw new HfError("Workers AI returned an unknown image format", "upstream");
    return { bytes, contentType };
  } catch (e) {
    if (e instanceof HfError) throw e;
    const msg = e instanceof Error ? e.message : String(e);
    // 3036 = daily free neuron allocation used up; 3040 = out of capacity.
    const kind = /3036|3040|neuron|allocation|quota|rate limit|capacity|429/i.test(msg) ? "quota" : "upstream";
    throw new HfError(`Workers AI error: ${msg.slice(0, 200)}`, kind);
  } finally {
    clearTimeout(timer);
  }
}
