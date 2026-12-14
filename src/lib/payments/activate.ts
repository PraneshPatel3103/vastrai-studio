import type { SupabaseClient } from "@supabase/supabase-js";
import { PaymentError } from "./types";

/** The single place every rail grants a Pro pass. Idempotent in SQL. */
export async function activateProPass(
  admin: SupabaseClient,
  orderId: string,
  reviewer: string | null = null
): Promise<string | null> {
  const { data, error } = await admin.rpc("activate_pro_pass", {
    p_order_id: orderId,
    p_reviewer: reviewer,
  });
  if (error) {
    if (error.message.includes("PAYMENT_NOT_FOUND")) throw new PaymentError("Payment not found.", 404);
    throw new PaymentError(`Could not activate pass: ${error.message}`, 500);
  }
  return (data as string | null) ?? null;
}

export async function rejectPayment(
  admin: SupabaseClient,
  orderId: string,
  reason: string,
  reviewer: string
): Promise<void> {
  const { error } = await admin.rpc("reject_payment", {
    p_order_id: orderId,
    p_reason: reason,
    p_reviewer: reviewer,
  });
  if (error) {
    if (error.message.includes("PAYMENT_NOT_FOUND")) throw new PaymentError("Payment not found.", 404);
    if (error.message.includes("PAYMENT_NOT_PENDING"))
      throw new PaymentError("Only pending payments can be rejected.", 409);
    throw new PaymentError(`Could not reject: ${error.message}`, 500);
  }
}
