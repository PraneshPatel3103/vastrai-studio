import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { json } from "@/lib/http";
import { settleCashfreeOrder, verifyCashfreeWebhook } from "@/lib/payments/cashfree";

interface CashfreeWebhook {
  type?: string;
  data?: {
    order?: { order_id?: string; order_amount?: number | string };
    payment?: { payment_status?: string; payment_amount?: number | string };
  };
}

/**
 * Cashfree PG webhook. Signature = Base64(HMAC-SHA256(timestamp + rawBody, secret)).
 * Idempotent on order_id (activate_pro_pass never grants twice). Always 200 for
 * verified events we choose to ignore, so Cashfree stops retrying.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const verdict = await verifyCashfreeWebhook(
    raw,
    req.headers.get("x-webhook-signature"),
    req.headers.get("x-webhook-timestamp")
  );
  if (!verdict.ok) return json({ error: verdict.reason }, 401);

  let event: CashfreeWebhook;
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: "bad json" }, 400);
  }

  const orderId = event.data?.order?.order_id;
  if (!orderId || !orderId.startsWith("VASTR-")) return json({ ok: true, ignored: "no order" });

  const admin = getSupabaseAdmin();

  if (event.type === "PAYMENT_SUCCESS_WEBHOOK" && event.data?.payment?.payment_status === "SUCCESS") {
    const amount = event.data.order?.order_amount ?? event.data.payment?.payment_amount ?? 0;
    const r = await settleCashfreeOrder(admin, orderId, amount, event);
    return json({ ok: true, activated: r.activated, reason: r.reason ?? null });
  }

  if (event.type === "PAYMENT_FAILED_WEBHOOK" || event.type === "PAYMENT_USER_DROPPED_WEBHOOK") {
    await admin
      .from("payments")
      .update({ status: "failed", raw: event })
      .eq("order_id", orderId)
      .eq("status", "pending");
  }
  return json({ ok: true });
}
