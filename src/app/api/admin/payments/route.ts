import { requireAdmin } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { errorJson, json } from "@/lib/http";
import { getProvider, PaymentError, rejectPayment } from "@/lib/payments";

type Tab = "pending" | "paid" | "rejected";

/** List payments by tab, with user details and signed screenshot URLs. Admins only. */
export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const url = new URL(req.url);
  const tabParam = url.searchParams.get("status");
  const tab: Tab = tabParam === "paid" || tabParam === "rejected" ? tabParam : "pending";
  const admin = getSupabaseAdmin();

  let query = admin
    .from("payments")
    .select(
      "id, order_id, provider, amount_paise, utr, screenshot_path, status, reject_reason, reviewed_by, submitted_at, created_at, updated_at, user_id, profiles(email, shop_name, contact_phone)"
    )
    .eq("status", tab)
    .order(tab === "pending" ? "submitted_at" : "updated_at", { ascending: tab === "pending" })
    .limit(100);
  // Pending = submitted for review (has a UTR). Bare QR attempts are not shown.
  if (tab === "pending") query = query.not("utr", "is", null);

  const [{ data, error }, { count: pendingCount }] = await Promise.all([
    query,
    admin.from("payments").select("id", { count: "exact", head: true }).eq("status", "pending").not("utr", "is", null),
  ]);
  if (error) return errorJson(error.message, 500);

  const rows = await Promise.all(
    (data ?? []).map(async (p) => {
      let screenshotUrl: string | null = null;
      if (p.screenshot_path) {
        const { data: s } = await admin.storage.from("payments").createSignedUrl(p.screenshot_path, 600);
        screenshotUrl = s?.signedUrl ?? null;
      }
      const prof = (Array.isArray(p.profiles) ? p.profiles[0] : p.profiles) as
        | { email: string | null; shop_name: string | null; contact_phone: string | null }
        | null;
      return {
        id: p.id,
        orderId: p.order_id,
        provider: p.provider,
        amountPaise: p.amount_paise,
        utr: p.utr,
        status: p.status,
        rejectReason: p.reject_reason,
        reviewedBy: p.reviewed_by,
        submittedAt: p.submitted_at,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
        email: prof?.email ?? null,
        shopName: prof?.shop_name ?? null,
        phone: prof?.contact_phone ?? null,
        screenshotUrl,
      };
    })
  );
  return json({ tab, pendingCount: pendingCount ?? 0, payments: rows });
}

/** { action: "approve" | "reject", order_id, reason? } */
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  let body: { action?: string; order_id?: string; reason?: string };
  try {
    body = await req.json();
  } catch {
    return errorJson("Invalid request.");
  }
  const orderId = String(body.order_id ?? "");
  if (!orderId.startsWith("VASTR-")) return errorJson("Invalid order id.");
  const reviewer = auth.user.email ?? "admin";
  const admin = getSupabaseAdmin();

  try {
    if (body.action === "approve") {
      const r = await getProvider("upi_manual").confirm(admin, orderId, reviewer);
      return json({ ok: true, proExpiresAt: r.proExpiresAt ?? null });
    }
    if (body.action === "reject") {
      const reason = String(body.reason ?? "").trim();
      if (reason.length < 3) return errorJson("Give the user a reason (at least 3 characters).");
      await rejectPayment(admin, orderId, reason, reviewer);
      return json({ ok: true });
    }
    return errorJson("Unknown action.");
  } catch (e) {
    if (e instanceof PaymentError) return errorJson(e.message, e.status);
    return errorJson("Action failed.", 500);
  }
}
