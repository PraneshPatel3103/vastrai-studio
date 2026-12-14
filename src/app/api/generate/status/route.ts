import { requireUser } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { json } from "@/lib/http";
import { serverEnv } from "@/lib/env";
import { aiConfigured } from "@/lib/tryon";

/** Remaining global AI slots today (IST) and the caller's credits. */
export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const admin = getSupabaseAdmin();
  const cap = serverEnv.aiDailyCap();
  const { data: today } = await admin.rpc("ist_today");
  const [{ data: usage }, { data: profile }, { data: plan }] = await Promise.all([
    admin.from("daily_usage").select("ai_count").eq("day", today).maybeSingle(),
    admin.from("profiles").select("credits_remaining").eq("id", auth.user.id).maybeSingle(),
    admin.rpc("effective_plan", { p_user_id: auth.user.id }),
  ]);
  const used = usage?.ai_count ?? 0;
  return json({
    cap,
    used,
    slotsLeftToday: Math.max(cap - used, 0),
    credits: profile?.credits_remaining ?? 0,
    plan: plan ?? "expired",
    aiConfigured: aiConfigured(),
  });
}
