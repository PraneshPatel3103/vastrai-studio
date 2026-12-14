import "server-only";
import { serverEnv } from "@/lib/env";
import { HfError, runTryOn } from "@/lib/hfSpace";
import { runModalTryOn } from "@/lib/modalTryOn";
import type { GarmentCategory } from "@/lib/types";

const TOTAL_BUDGET_MS = 90_000;
/** Only fall back to HF when enough of the 90 s budget is left for it to finish. */
const MIN_HF_BUDGET_MS = 40_000;

export function modalConfigured() {
  return Boolean(serverEnv.modalEndpointUrl() && serverEnv.modalSecret());
}
export function hfConfigured() {
  return Boolean(process.env.HF_SPACE_ID && process.env.HF_TOKEN);
}
export function aiConfigured() {
  return modalConfigured() || hfConfigured();
}

/**
 * TRYON_PROVIDER=modal → our Modal GPU endpoint first, HF Space as fallback.
 * TRYON_PROVIDER=hf (default) → HF Space only.
 * Everything stays inside one 90 s budget; any thrown HfError makes
 * /api/generate refund the credit and suggest Instant Studio.
 */
export async function generateTryOn(opts: {
  person: Blob;
  garment: Blob;
  category: GarmentCategory;
}): Promise<{ bytes: ArrayBuffer; contentType: string; provider: "modal" | "hf" }> {
  const start = Date.now();
  if (serverEnv.tryonProvider() === "modal" && modalConfigured()) {
    try {
      const r = await runModalTryOn({ ...opts, timeoutMs: TOTAL_BUDGET_MS });
      return { ...r, provider: "modal" };
    } catch (e) {
      const remaining = TOTAL_BUDGET_MS - (Date.now() - start);
      console.error("[tryon] modal failed", e instanceof Error ? e.message : e, "remaining ms", remaining);
      if (hfConfigured() && remaining >= MIN_HF_BUDGET_MS) {
        const r = await runTryOn({ ...opts, timeoutMs: remaining });
        return { ...r, provider: "hf" };
      }
      throw e;
    }
  }
  if (!hfConfigured()) throw new HfError("No AI try-on provider configured", "config");
  const r = await runTryOn({ ...opts, timeoutMs: TOTAL_BUDGET_MS });
  return { ...r, provider: "hf" };
}
