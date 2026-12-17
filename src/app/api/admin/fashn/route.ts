import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { errorJson, json } from "@/lib/http";
import {
  FASHN_BILLING_URL,
  FASHN_USAGE_URL,
  FASHN_USD_PER_CREDIT,
  fashnAlertCredits,
  fashnAlertLevel,
  fashnConfigured,
  fashnMinCredits,
  getFashnCredits,
} from "@/lib/fashnApi";

/**
 * Pro users vs FASHN credits, for the admin page. Read-only: it never changes
 * any user, credit or payment row. Admins only.
 */
export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const admin = getSupabaseAdmin();
  const nowIso = new Date().toISOString();
  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();

  const [pro, approved] = await Promise.all([
    admin.from("profiles").select("credits_remaining").gt("pro_expires_at", nowIso).limit(10_000),
    admin.from("payments").select("id", { count: "exact", head: true }).eq("status", "paid").gte("updated_at", since30),
  ]);
  const err = pro.error ?? approved.error;
  if (err) return errorJson(err.message, 500);

  const activePro = pro.data?.length ?? 0;
  // Worst case: every Pro user uses every AI credit they have left, each one a FASHN image.
  const creditsNeeded = (pro.data ?? []).reduce((s, r) => s + Math.max(0, Number(r.credits_remaining) || 0), 0);

  let balance: number | null = null;
  let balanceError: string | null = null;
  const configured = fashnConfigured();
  if (configured) {
    try {
      balance = (await getFashnCredits()).total;
    } catch (e) {
      balanceError = e instanceof Error ? e.message : "Could not read FASHN balance";
    }
  }

  const alertCredits = fashnAlertCredits();
  const alert = fashnAlertLevel(balance, creditsNeeded);
  // Enough to cover every Pro user's remaining images and stay above the alert level.
  const target = Math.max(creditsNeeded, alertCredits + 1);
  const shortfall = balance === null ? target : Math.max(0, target - balance);
  // FASHN sells credits in blocks of 100.
  const topUpCredits = shortfall > 0 ? Math.max(100, Math.ceil(shortfall / 100) * 100) : 0;

  return json({
    configured,
    balance,
    balanceError,
    minCredits: fashnMinCredits(),
    alertCredits,
    alert,
    activePro,
    approvedLast30: approved.count ?? 0,
    creditsNeeded,
    shortfall,
    topUpCredits,
    topUpUsd: Math.round(topUpCredits * FASHN_USD_PER_CREDIT * 100) / 100,
    usdPerCredit: FASHN_USD_PER_CREDIT,
    billingUrl: FASHN_BILLING_URL,
    usageUrl: FASHN_USAGE_URL,
  });
}
