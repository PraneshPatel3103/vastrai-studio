import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { errorJson, json } from "@/lib/http";

const DAYS = 14;
const IST_OFFSET_MS = 330 * 60 * 1000;

/** YYYY-MM-DD of an instant, in India time. */
function istDay(ms: number): string {
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Sign-up counts for the admin page: totals plus the last 14 days by IST date. Admins only. */
export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const admin = getSupabaseAdmin();

  const now = Date.now();
  const today = istDay(now);
  // Start of the IST day DAYS-1 days ago, as a UTC instant.
  const since = new Date(Date.parse(`${istDay(now - (DAYS - 1) * 86_400_000)}T00:00:00+05:30`)).toISOString();

  const [total, pro, trial, recent] = await Promise.all([
    admin.from("profiles").select("id", { count: "exact", head: true }),
    admin.from("profiles").select("id", { count: "exact", head: true }).gt("pro_expires_at", new Date(now).toISOString()),
    admin.from("profiles").select("id", { count: "exact", head: true }).eq("trial_granted", true),
    admin.from("profiles").select("created_at").gte("created_at", since).limit(10_000),
  ]);
  const err = total.error ?? pro.error ?? trial.error ?? recent.error;
  if (err) return errorJson(err.message, 500);

  const byDay = new Map<string, number>();
  for (let i = DAYS - 1; i >= 0; i--) byDay.set(istDay(now - i * 86_400_000), 0);
  for (const r of recent.data ?? []) {
    const d = istDay(Date.parse(r.created_at as string));
    if (byDay.has(d)) byDay.set(d, (byDay.get(d) ?? 0) + 1);
  }
  const days = [...byDay.entries()].map(([date, count]) => ({ date, count }));
  const last7 = days.slice(-7).reduce((s, d) => s + d.count, 0);

  return json({
    total: total.count ?? 0,
    today: byDay.get(today) ?? 0,
    last7,
    activePro: pro.count ?? 0,
    trialGranted: trial.count ?? 0,
    days,
  });
}
