/** Shared (client + server) helpers for the manual UPI rail. */

import { business } from "@/config/business";

export const PRO_AMOUNT_PAISE = business.pricing.proPassAmountPaise;
export const PRO_AMOUNT_RUPEES = (PRO_AMOUNT_PAISE / 100).toFixed(2);

export function buildUpiUri(opts: { upiId: string; payeeName: string; orderId: string; amount?: string }): string {
  // Built by hand: URLSearchParams encodes '@' in pa, which some UPI apps reject.
  const enc = (s: string) => encodeURIComponent(s).replace(/%40/g, "@");
  const parts = [
    `pa=${enc(opts.upiId)}`,
    `pn=${enc(opts.payeeName)}`,
    `am=${opts.amount ?? PRO_AMOUNT_RUPEES}`,
    `cu=INR`,
    `tn=${enc(opts.orderId)}`,
  ];
  return `upi://pay?${parts.join("&")}`;
}

export const UTR_REGEX = /^\d{12}$/;
export const PHONE_REGEX = /^[6-9]\d{9}$/;
