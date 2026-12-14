import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";
import { business } from "@/config/business";
import { publicEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Terms of Service" };
const b = business;
const P = b.pricing;

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service">
      <p>
        These terms govern your use of {b.appName}, operated by {b.ownerLegalName} ({b.entityType}), {b.address.city}, {b.address.state}, India. By signing in you agree to them.
      </p>

      <h2>1. The service</h2>
      <p>{b.appName} turns garment photos into studio-style images, AI model try-on images, catalog cards and short videos. Features may change as we improve the product.</p>

      <h2>2. Accounts</h2>
      <ul>
        <li>You sign in with Google and must provide a valid Indian mobile number and your shop name.</li>
        <li>One free trial per person, Google account and mobile number. Creating multiple accounts to get extra trials is not allowed and may lead to suspension.</li>
        <li>You are responsible for activity on your account.</li>
      </ul>

      <h2>3. Free trial</h2>
      <p>The trial lasts {P.trialHours} hours from sign-up and includes {P.trialCredits} AI try-on credits. After the trial, Instant Studio remains available with a watermark.</p>

      <h2>4. {P.proPassName}</h2>
      <ul>
        <li>Price: ₹{P.proPassPriceInr} for {P.proPassDays} days, paid once. It does <b>not</b> renew automatically and there is no auto-debit.</li>
        <li>Includes: watermark-free exports, +{P.proPassCredits} AI try-on credits, and cloud history for the pass period.</li>
        <li>Paying again extends your pass by {P.proPassDays} days from the later of today or your current expiry date, and adds {P.proPassCredits} credits.</li>
        <li>AI try-on runs on shared GPU capacity with a daily limit across all users. Credits do not guarantee a number of generations on a given day. When AI is unavailable, the credit is not deducted (or is refunded automatically) and Instant Studio is offered instead.</li>
        <li>Unused credits do not carry cash value. {b.gstNote}</li>
        <li>For manual UPI payments, Pro is activated after we verify the transaction, usually within a few hours during {b.supportHours}.</li>
      </ul>

      <h2>5. Your content</h2>
      <ul>
        <li>You keep ownership of photos you upload and images you create.</li>
        <li>You confirm you have the right to use the garments, photos, brand names and prices you add.</li>
        <li>You may not upload illegal, obscene or infringing content, or use the service to deceive buyers about the product.</li>
        <li>AI images are generated representations. Please ensure your listings describe the actual product accurately.</li>
      </ul>

      <h2>6. Acceptable use</h2>
      <p>Do not attempt to bypass limits, watermarks or payments, reverse-engineer paid features, overload the service, or access other users&apos; data.</p>

      <h2>7. Open source</h2>
      <p>
        The {b.appName} software is licensed under the GNU Affero General Public License v3.0 (AGPL-3.0).
        {publicEnv.sourceRepoUrl && (
          <>
            {" "}
            Source code:{" "}
            <a className="text-gold underline" href={publicEnv.sourceRepoUrl} target="_blank" rel="noopener noreferrer">
              {publicEnv.sourceRepoUrl}
            </a>
            .
          </>
        )}{" "}
        These terms cover the hosted service, not your rights under that licence.
      </p>

      <h2>8. Disclaimer and liability</h2>
      <p>
        The service is provided &quot;as is&quot;. We work to keep it available but do not guarantee uninterrupted service or specific results from AI. To the extent permitted by law, our total
        liability for any claim is limited to the amount you paid us in the 30 days before the claim.
      </p>

      <h2>9. Suspension and termination</h2>
      <p>We may suspend accounts that break these terms. You may stop using the service and request account deletion at any time (see the <Link href="/privacy-policy" className="text-gold underline">Privacy Policy</Link>).</p>

      <h2>10. Refunds</h2>
      <p>See our <Link href="/refund-policy" className="text-gold underline">Refund Policy</Link>.</p>

      <h2>11. Governing law</h2>
      <p>These terms are governed by the laws of India. Courts at {b.jurisdiction} have exclusive jurisdiction.</p>

      <h2>12. Contact</h2>
      <p>
        {[b.supportEmail, b.supportPhone].filter(Boolean).join(" · ")} · <Link href="/contact" className="text-gold underline">Contact page</Link>
      </p>
    </LegalPage>
  );
}
