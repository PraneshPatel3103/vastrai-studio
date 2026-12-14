import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { shortRef } from "@/lib/crypto";
import { activateProPass } from "./activate";
import { buildUpiUri, PRO_AMOUNT_PAISE } from "./upiLink";
import { PaymentError, type CreateOrderInput, type CreateOrderResult, type PaymentProvider } from "./types";

export const MAX_PENDING_SUBMISSIONS = 3;

export const upiManualProvider: PaymentProvider = {
  id: "upi_manual",
  enabled: true,

  async createOrder({ admin, customer }: CreateOrderInput): Promise<CreateOrderResult> {
    if (!publicEnv.upiId || !publicEnv.upiPayeeName) {
      throw new PaymentError("UPI payments are not configured yet.", 503);
    }
    // Reuse the latest un-submitted attempt so refreshing /pro doesn't spam rows.
    const { data: existing } = await admin
      .from("payments")
      .select("order_id, created_at")
      .eq("user_id", customer.userId)
      .eq("provider", "upi_manual")
      .eq("status", "pending")
      .is("utr", null)
      .gt("created_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let orderId = existing?.order_id as string | undefined;
    if (!orderId) {
      for (let attempt = 0; attempt < 3 && !orderId; attempt++) {
        const candidate = `VASTR-${shortRef(8)}`;
        const { error } = await admin.from("payments").insert({
          user_id: customer.userId,
          provider: "upi_manual",
          order_id: candidate,
          amount_paise: PRO_AMOUNT_PAISE,
          status: "pending",
        });
        if (!error) orderId = candidate;
        else if (!error.message.includes("duplicate")) throw new PaymentError(error.message, 500);
      }
      if (!orderId) throw new PaymentError("Could not create payment reference. Try again.", 500);
    }

    return {
      provider: "upi_manual",
      orderId,
      amountPaise: PRO_AMOUNT_PAISE,
      upiUri: buildUpiUri({ upiId: publicEnv.upiId, payeeName: publicEnv.upiPayeeName, orderId }),
    };
  },

  async confirm(admin: SupabaseClient, orderId: string, reviewer?: string | null) {
    const proExpiresAt = await activateProPass(admin, orderId, reviewer ?? null);
    return { orderId, activated: true, status: "paid" as const, proExpiresAt };
  },
};
