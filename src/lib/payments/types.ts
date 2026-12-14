import type { SupabaseClient } from "@supabase/supabase-js";

export type ProviderId = "upi_manual" | "cashfree";

export interface CustomerInfo {
  userId: string;
  email: string;
  phone: string;
  name: string;
}

export interface CreateOrderInput {
  admin: SupabaseClient;
  customer: CustomerInfo;
  returnUrl: string;
  notifyUrl: string;
}

export type CreateOrderResult =
  | { provider: "upi_manual"; orderId: string; amountPaise: number; upiUri: string }
  | { provider: "cashfree"; orderId: string; amountPaise: number; paymentSessionId: string };

export interface ConfirmResult {
  orderId: string;
  activated: boolean;
  status: "paid" | "pending" | "failed" | "rejected";
  proExpiresAt?: string | null;
}

/**
 * Every rail implements this and ends in activate_pro_pass(order_id).
 * - upi_manual: confirm() is called by an admin after checking the UTR.
 * - cashfree:   confirm() fetches the order from Cashfree server-side.
 */
export interface PaymentProvider {
  readonly id: ProviderId;
  readonly enabled: boolean;
  createOrder(input: CreateOrderInput): Promise<CreateOrderResult>;
  confirm(admin: SupabaseClient, orderId: string, reviewer?: string | null): Promise<ConfirmResult>;
}

export class PaymentError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}
