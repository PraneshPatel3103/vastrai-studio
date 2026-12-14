import { requireUser, isAdminEmail } from "@/lib/auth";
import { getSupabaseServer } from "@/lib/supabase/server";
import { json } from "@/lib/http";

/** Profile + server time (for clock-skew-safe countdowns) + latest submitted UPI payment. */
export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const supabase = await getSupabaseServer();
  const [{ data: profile }, { data: payments }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", auth.user.id).maybeSingle(),
    supabase
      .from("payments")
      .select("id, order_id, provider, status, utr, reject_reason, amount_paise, created_at, updated_at, submitted_at")
      .eq("user_id", auth.user.id)
      .not("utr", "is", null)
      .order("updated_at", { ascending: false })
      .limit(5),
  ]);
  return json({
    serverNow: new Date().toISOString(),
    user: { id: auth.user.id, email: auth.user.email, name: auth.user.user_metadata?.full_name ?? null },
    profile,
    payments: payments ?? [],
    isAdmin: isAdminEmail(auth.user.email),
  });
}
