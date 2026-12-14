import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { business } from "@/config/business";

export const metadata: Metadata = { title: "Refund & Cancellation Policy" };
const b = business;
const P = b.pricing;
const R = b.refund;

export default function RefundPolicyPage() {
  return (
    <LegalPage title="Refund & Cancellation Policy">
      <p>
        This policy applies to the {P.proPassName} (₹{P.proPassPriceInr}, one-time, {P.proPassDays} days) sold by {b.ownerLegalName}. There are no subscriptions or auto-debits,
        so there is nothing to cancel — your pass simply ends after {P.proPassDays} days unless you buy another one.
      </p>

      <h2>Full refund</h2>
      <ul>
        <li>
          If you request a refund within <b>{R.fullRefundHours} hours</b> of your pass being activated <b>and</b> you have used no more than <b>{R.maxCreditsUsedForRefund} AI credits</b> from the pass, you get a full refund of ₹{P.proPassPriceInr}.
        </li>
        <li>If you were charged twice for the same pass, or paid but your pass was never activated, the extra/unactivated payment is refunded in full.</li>
        <li>If a manual UPI payment is rejected but the money did reach us (for example, a wrong reference), we either activate the pass or refund in full — your choice.</li>
      </ul>

      <h2>No refund</h2>
      <ul>
        <li>After {R.fullRefundHours} hours from activation, or once more than {R.maxCreditsUsedForRefund} AI credits from the pass are used.</li>
        <li>For days left on a pass you stop using.</li>
        <li>Because the daily AI limit was reached on some days. AI credits are never deducted when AI is unavailable, and Instant Studio remains available.</li>
        <li>For accounts suspended for breaking the Terms of Service.</li>
      </ul>

      <h2>How to request</h2>
      <p>
        {b.supportEmail && (
          <>
            Email{" "}
            <a className="text-gold underline" href={`mailto:${b.supportEmail}`}>
              {b.supportEmail}
            </a>{" "}
            or{" "}
          </>
        )}
        Message {b.supportPhone} on WhatsApp with your registered email, payment reference
        (VASTR-…) and UTR. We reply within 2 working days.
      </p>

      <h2>Refund timeline</h2>
      <p>
        Approved refunds are sent to the original UPI account / payment method within {R.processingDays}. When a refund is issued, the Pro pass and its unused credits are removed.
      </p>

      <h2>Contact</h2>
      <p>
        {[b.ownerLegalName, b.supportEmail, b.supportPhone, b.supportHours].filter(Boolean).join(" · ")}
      </p>
    </LegalPage>
  );
}
