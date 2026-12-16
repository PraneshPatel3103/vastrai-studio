import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { publicEnv, serverEnv } from "@/lib/env";
import { hmacSha256Base64, timingSafeEqual } from "@/lib/crypto";
import { activateProPass } from "./activate";
import { PRO_AMOUNT_PAISE } from "./upiLink";
import { PaymentError, type CreateOrderInput, type CreateOrderResult, type PaymentProvider } from "./types";

export const CASHFREE_API_VERSION = "2025-01-01";
const WEBHOOK_MAX_AGE_MS = 5 * 60 * 1000;

function baseUrl(): string {
  return serverEnv.cashfreeEnv() === "production"
    ? "https://api.cashfree.com/pg"
    : "https://sandbox.cashfree.com/pg";
}

function headers(): Record<string, string> {
  return {
    "content-type": "application/json",
    accept: "application/json",
    "x-api-version": CASHFREE_API_VERSION,
    "x-client-id": serverEnv.cashfreeAppId(),
    "x-client-secret": serverEnv.cashfreeSecret(),
  };
}

export interface CashfreeOrder {
  order_id: string;
  order_amount: number;
  order_currency: string;
  order_status: "ACTIVE" | "PAID" | "EXPIRED" | "TERMINATED" | "TERMINATION_REQUESTED";
  payment_session_id?: string;
}

export async function fetchCashfreeOrder(orderId: string): Promise<CashfreeOrder> {
  const res = await fetch(`${baseUrl()}/orders/${encodeURIComponent(orderId)}`, {
    method: "GET",
    headers: headers(),
  });
  if (!res.ok) throw new PaymentError(`Cashfree order lookup failed (${res.status})`, 502);
  return (await res.json()) as CashfreeOrder;
}

/** amount check in paise to avoid float issues: 799.00 → 79900 */
export function amountMatches(amountRupees: number | string): boolean {
  return Math.round(Number(amountRupees) * 100) === PRO_AMOUNT_PAISE;
}

/**
 * Verifies a Cashfree webhook:
 *   signature = Base64(HMAC-SHA256(timestamp + rawBody, CASHFREE_SECRET_KEY))
 * and rejects timestamps older than 5 minutes (timestamp is epoch ms).
 */
export async function verifyCashfreeWebhook(
  rawBody: string,
  signature: string | null,
  timestamp: string | null
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!signature || !timestamp) return { ok: false, reason: "missing signature headers" };
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum)) return { ok: false, reason: "bad timestamp" };
  // Cashfree sends ms; tolerate seconds too.
  const tsMs = tsNum < 1e12 ? tsNum * 1000 : tsNum;
  if (Math.abs(Date.now() - tsMs) > WEBHOOK_MAX_AGE_MS) return { ok: false, reason: "stale timestamp" };
  const expected = await hmacSha256Base64(timestamp + rawBody, serverEnv.cashfreeSecret());
  if (!timingSafeEqual(expected, signature)) return { ok: false, reason: "signature mismatch" };
  return { ok: true };
}

/** Marks a cashfree payment row paid (if amount OK) and grants the pass. Idempotent. */
export async function settleCashfreeOrder(
  admin: SupabaseClient,
  orderId: string,
  amountRupees: number | string,
  raw: unknown
): Promise<{ activated: boolean; proExpiresAt: string | null; reason?: string }> {
  const { data: pay } = await admin
    .from("payments")
    .select("status, provider")
    .eq("order_id", orderId)
    .maybeSingle();
  if (!pay || pay.provider !== "cashfree") return { activated: false, proExpiresAt: null, reason: "unknown order" };
  if (!amountMatches(amountRupees)) {
    await admin.from("payments").update({ status: "failed", raw }).eq("order_id", orderId).neq("status", "paid");
    return { activated: false, proExpiresAt: null, reason: "amount mismatch" };
  }
  if (pay.status !== "paid") {
    await admin.from("payments").update({ raw }).eq("order_id", orderId);
  }
  const proExpiresAt = await activateProPass(admin, orderId, "cashfree");
  return { activated: true, proExpiresAt };
}

export const cashfreeProvider: PaymentProvider = {
  id: "cashfree",
  get enabled() {
    return publicEnv.enableCashfree;
  },

  async createOrder({ admin, customer, returnUrl, notifyUrl }: CreateOrderInput): Promise<CreateOrderResult> {
    if (!publicEnv.enableCashfree) throw new PaymentError("Card/UPI checkout is not enabled yet.", 503);
    const orderId = `VASTR-${crypto.randomUUID()}`;
    const { error: insErr } = await admin.from("payments").insert({
      user_id: customer.userId,
      provider: "cashfree",
      order_id: orderId,
      amount_paise: PRO_AMOUNT_PAISE,
      status: "pending",
    });
    if (insErr) throw new PaymentError(insErr.message, 500);

    const body = {
      order_id: orderId,
      order_amount: PRO_AMOUNT_PAISE / 100,
      order_currency: "INR",
      customer_details: {
        customer_id: customer.userId.replace(/-/g, "").slice(0, 32),
        customer_email: customer.email,
        customer_phone: customer.phone,
        customer_name: customer.name.slice(0, 100),
      },
      order_meta: {
        return_url: `${returnUrl}${returnUrl.includes("?") ? "&" : "?"}order_id=${orderId}`,
        notify_url: notifyUrl,
      },
      order_note: "VastrAI Studio Pro 30-Day Pass",
    };
    const res = await fetch(`${baseUrl()}/orders`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<CashfreeOrder> & { message?: string };
    if (!res.ok || !data.payment_session_id) {
      await admin.from("payments").update({ status: "failed", raw: data }).eq("order_id", orderId);
      throw new PaymentError(data.message ?? `Cashfree order failed (${res.status})`, 502);
    }
    return {
      provider: "cashfree",
      orderId,
      amountPaise: PRO_AMOUNT_PAISE,
      paymentSessionId: data.payment_session_id,
    };
  },

  async confirm(admin: SupabaseClient, orderId: string) {
    const order = await fetchCashfreeOrder(orderId);
    if (order.order_status === "PAID") {
      const r = await settleCashfreeOrder(admin, orderId, order.order_amount, order);
      return { orderId, activated: r.activated, status: r.activated ? "paid" : "failed", proExpiresAt: r.proExpiresAt } as const;
    }
    if (order.order_status === "EXPIRED" || order.order_status === "TERMINATED") {
      await admin.from("payments").update({ status: "failed", raw: order }).eq("order_id", orderId).eq("status", "pending");
      return { orderId, activated: false, status: "failed" as const };
    }
    return { orderId, activated: false, status: "pending" as const };
  },
};
