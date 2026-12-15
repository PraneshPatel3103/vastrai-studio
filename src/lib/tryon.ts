import "server-only";
import { serverEnv } from "@/lib/env";
import { cfConfigured, runCfTryOn } from "@/lib/cfTryOn";
import { HfError, runTryOn } from "@/lib/hfSpace";
import { runModalTryOn } from "@/lib/modalTryOn";
import type { GarmentCategory } from "@/lib/types";

const TOTAL_BUDGET_MS = 90_000;
/** Only fall back to HF when enough of the 90 s budget is left for it to finish. */
const MIN_HF_BUDGET_MS = 40_000;

export { cfConfigured };
export function modalConfigured() {
  return Boolean(serverEnv.modalEndpointUrl() && serverEnv.modalSecret());
}
export function hfConfigured() {
  return Boolean(process.env.HF_SPACE_ID && process.env.HF_TOKEN);
}
export function aiConfigured() {
  const p = serverEnv.tryonProvider();
  return (p === "cf" && cfConfigured()) || (p === "modal" && modalConfigured()) || hfConfigured();
}

export type TryOnProvider = "cf" | "modal" | "hf";

/**
 * TRYON_PROVIDER=cf    → Cloudflare Workers AI FLUX.2 [klein] first, HF Space as fallback.
 * TRYON_PROVIDER=modal → our Modal GPU endpoint first, HF Space as fallback.
 * TRYON_PROVIDER=hf    → HF Space only.
 * Everything stays inside one 90 s budget; any thrown HfError makes
 * /api/generate refund the credit and suggest Instant Studio.
 */
export async function generateTryOn(opts: {
  person: Blob;
  garment: Blob;
  /** Under-512 px copies for Workers AI reference inputs. */
  personRef?: Blob | null;
  garmentRef?: Blob | null;
  category: GarmentCategory;
}): Promise<{ bytes: ArrayBuffer; contentType: string; provider: TryOnProvider }> {
  const start = Date.now();
  const provider = serverEnv.tryonProvider();
  const hfOpts = { person: opts.person, garment: opts.garment, category: opts.category };

  let primary: (() => Promise<{ bytes: ArrayBuffer; contentType: string }>) | null = null;
  if (provider === "cf" && cfConfigured() && opts.personRef && opts.garmentRef) {
    const personRef = opts.personRef;
    const garmentRef = opts.garmentRef;
    primary = () => runCfTryOn({ person: personRef, garment: garmentRef, category: opts.category, timeoutMs: TOTAL_BUDGET_MS });
  } else if (provider === "modal" && modalConfigured()) {
    primary = () => runModalTryOn({ ...hfOpts, timeoutMs: TOTAL_BUDGET_MS });
  }

  if (primary) {
    try {
      return { ...(await primary()), provider: provider as TryOnProvider };
    } catch (e) {
      const remaining = TOTAL_BUDGET_MS - (Date.now() - start);
      console.error(`[tryon] ${provider} failed`, e instanceof Error ? e.message : e, "remaining ms", remaining);
      if (hfConfigured() && remaining >= MIN_HF_BUDGET_MS) {
        const r = await runTryOn({ ...hfOpts, timeoutMs: remaining });
        return { ...r, provider: "hf" };
      }
      throw e;
    }
  }
  if (!hfConfigured()) throw new HfError("No AI try-on provider configured", "config");
  const r = await runTryOn({ ...hfOpts, timeoutMs: TOTAL_BUDGET_MS });
  return { ...r, provider: "hf" };
}
