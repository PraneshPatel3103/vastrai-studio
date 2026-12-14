import { requireUser } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { errorJson, json } from "@/lib/http";
import { publicEnv } from "@/lib/env";
import { getProvider, PaymentError } from "@/lib/payments";

/** Return-URL check: fetch the order from Cashfree server-side and activate if PAID. */
export async function POST(req: Request) {
  if (!publicEnv.enableCashfree) return errorJson("Cashfree checkout is disabled.", 404);
  const auth = await requireUser();
  if (auth.error) return auth.error;
  let body: { order_id?: string };
  try {
    body = await req.json();
  } catch {
    return errorJson("Invalid request.");
  }
  const orderId = String(body.order_id ?? "");
  if (!orderId.startsWith("VASTR-")) return errorJson("Invalid order id.");

  const admin = getSupabaseAdmin();
  const { data: pay } = await admin
    .from("payments")
    .select("user_id, provider, status")
    .eq("order_id", orderId)
    .maybeSingle();
  if (!pay || pay.user_id !== auth.user.id || pay.provider !== "cashfree") return errorJson("Order not found.", 404);
  if (pay.status === "paid") return json({ orderId, activated: true, status: "paid" });

  try {
    const r = await getProvider("cashfree").confirm(admin, orderId);
    return json(r);
  } catch (e) {
    if (e instanceof PaymentError) return errorJson(e.message, e.status);
    return errorJson("Could not verify payment.", 500);
  }
}
