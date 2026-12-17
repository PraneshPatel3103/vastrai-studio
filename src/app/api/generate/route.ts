import { requireUser } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { errorJson, json, pgErrorCode } from "@/lib/http";
import { publicEnv, serverEnv } from "@/lib/env";
import { HfError } from "@/lib/hfSpace";
import { generateTryOn } from "@/lib/tryon";
import type { GarmentCategory } from "@/lib/types";

const CATEGORIES: GarmentCategory[] = ["tops", "bottoms", "one-pieces"];
const MAX_BYTES = 4 * 1024 * 1024;

const MESSAGES: Record<string, string> = {
  NO_CREDITS: "You have no AI credits left. Instant Studio is still unlimited.",
  PLAN_EXPIRED: "Your trial has ended. Go Pro for more AI try-ons, or use Instant Studio.",
  GLOBAL_CAP_REACHED: "Today's AI slots are used up. Instant Studio is ready instead — try AI again after midnight IST.",
};

/**
 * Mode A — AI Model Try-On.
 * verify auth → effective plan → decrement_credit_safe (cap + credits, atomic)
 * → FASHN API (active Pro only, if funded) → Workers AI / Modal GPU / HF Space (TRYON_PROVIDER, 90 s budget) → upload result + insert generation; on any HF failure → refund_credit.
 */
export async function POST(req: Request) {
  if (!publicEnv.enableAiTryOn) {
    return json({ error: "AI try-on is not available yet.", fallbackSuggested: true, reason: "AI_NOT_CONFIGURED" }, 404);
  }
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const userId = auth.user.id;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return errorJson("Invalid upload.");
  }
  const garment = form.get("garment");
  const person = form.get("person");
  const category = String(form.get("category") ?? "") as GarmentCategory;
  const garmentRef = form.get("garment_ref");
  const personRef = form.get("person_ref");
  const presetId = String(form.get("preset_id") ?? "").slice(0, 64) || null;

  if (!(garment instanceof Blob) || !(person instanceof Blob)) return errorJson("Garment and model photos are required.");
  if (!CATEGORIES.includes(category)) return errorJson("Choose a garment category.");
  for (const f of [garment, person]) {
    if (f.size > MAX_BYTES) return errorJson("Image too large (max 4 MB after compression).");
    if (f.type && !f.type.startsWith("image/")) return errorJson("Only images are allowed.");
  }
  const refs: (Blob | null)[] = [garmentRef, personRef].map((f) =>
    f instanceof Blob && f.size <= MAX_BYTES && (!f.type || f.type.startsWith("image/")) ? f : null
  );

  const admin = getSupabaseAdmin();

  const { data: plan, error: planErr } = await admin.rpc("effective_plan", { p_user_id: userId });
  if (planErr) return errorJson("Could not check your plan. Try again.", 500);
  if (plan === "expired") {
    return json({ error: MESSAGES.PLAN_EXPIRED, code: "PLAN_EXPIRED", fallbackSuggested: true, reason: "PLAN_EXPIRED" }, 402);
  }

  const { data: remaining, error: decErr } = await admin.rpc("decrement_credit_safe", {
    p_user_id: userId,
    p_cap: serverEnv.aiDailyCap(),
  });
  if (decErr) {
    const code = pgErrorCode(decErr) ?? "UNKNOWN";
    return json(
      { error: MESSAGES[code] ?? "Could not start AI generation.", code, fallbackSuggested: true, reason: code },
      code === "GLOBAL_CAP_REACHED" ? 429 : 402
    );
  }

  let result: { bytes: ArrayBuffer; contentType: string };
  try {
    result = await generateTryOn({
      person,
      garment,
      garmentRef: refs[0],
      personRef: refs[1],
      category,
      pro: plan === "active_pro",
    });
  } catch (e) {
    await admin.rpc("refund_credit", { p_user_id: userId });
    const kind = e instanceof HfError ? e.kind : "upstream";
    const reason =
      kind === "quota"
        ? "AI_QUOTA"
        : kind === "timeout"
          ? "AI_TIMEOUT"
          : kind === "config"
            ? "AI_NOT_CONFIGURED"
            : "AI_UNAVAILABLE";
    console.error("[generate] try-on failure", kind, e instanceof Error ? e.message : e);
    return json(
      {
        error: "AI try-on is busy right now. Your credit was refunded — switching to Instant Studio.",
        fallbackSuggested: true,
        reason,
      },
      503
    );
  }

  // Pro users keep cloud history; everyone else gets a 24 h tmp object.
  const { data: planNow } = await admin.rpc("effective_plan", { p_user_id: userId });
  const isPro = planNow === "active_pro";
  const genId = crypto.randomUUID();
  const ext = result.contentType.includes("png") ? "png" : result.contentType.includes("jpeg") ? "jpg" : "webp";
  const path = isPro ? `${userId}/ai/${genId}.${ext}` : `tmp/${userId}/${genId}.${ext}`;

  const { error: upErr } = await admin.storage
    .from("catalog")
    .upload(path, result.bytes, { contentType: result.contentType, upsert: false });
  if (upErr) {
    await admin.rpc("refund_credit", { p_user_id: userId });
    return json({ error: "Could not save the AI result. Credit refunded.", fallbackSuggested: true, reason: "STORAGE" }, 500);
  }

  await admin.from("generations").insert({
    id: genId,
    user_id: userId,
    mode: "ai_tryon",
    preset_id: presetId,
    output_path: path,
  });

  const { data: signed } = await admin.storage.from("catalog").createSignedUrl(path, 3600);
  return json({
    generationId: genId,
    resultUrl: signed?.signedUrl ?? null,
    creditsRemaining: remaining as number,
  });
}
