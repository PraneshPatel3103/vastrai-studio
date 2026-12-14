import "server-only";
import { cashfreeProvider } from "./cashfree";
import { upiManualProvider } from "./upiManual";
import type { PaymentProvider, ProviderId } from "./types";

export const providers: Record<ProviderId, PaymentProvider> = {
  upi_manual: upiManualProvider,
  cashfree: cashfreeProvider,
};

export function getProvider(id: ProviderId): PaymentProvider {
  return providers[id];
}

export * from "./types";
export { activateProPass, rejectPayment } from "./activate";
