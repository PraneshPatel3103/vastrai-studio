import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { business, formattedAddress } from "@/config/business";

export const metadata: Metadata = { title: "Privacy Policy" };
const b = business;

export default function PrivacyPolicyPage() {
  return (
    <LegalPage title="Privacy Policy">
      <p>
        {b.appName} (&quot;we&quot;, &quot;us&quot;) is operated by {b.ownerLegalName}, an individual based in {b.address.city}, {b.address.state}, India. This
        policy explains what personal data we collect, why, where it is stored, how long we keep it and your rights under India&apos;s{" "}
        <b>Digital Personal Data Protection Act, 2023 (DPDP Act)</b> and the Information Technology Act, 2000.
      </p>

      <h2>1. Data we collect</h2>
      <ul>
        <li><b>Account data:</b> your name, email address and profile picture from Google Sign-In.</li>
        <li><b>Shop details:</b> shop name and 10-digit mobile number you enter during onboarding.</li>
        <li><b>Anti-abuse data:</b> a one-way salted hash (SHA-256) of your IP address at sign-up. We do not store your raw IP address.</li>
        <li><b>Images:</b> garment photos you upload. In <i>Instant Studio</i>, photos are processed only on your device and never uploaded. For <i>AI Model Try-On</i>, the garment photo and chosen model photo are sent to our AI server to create the result.</li>
        <li><b>Exports:</b> for Pro users, final catalog images and small thumbnails are saved to cloud history. Others&apos; history stays on their own device (browser storage).</li>
        <li><b>Payment data:</b> payment reference, amount, UPI transaction reference (UTR), optional payment screenshot, and status. We never receive or store your UPI PIN, card number or bank password. Card/UPI checkout (if enabled) is handled by Cashfree Payments under its own privacy policy.</li>
        <li><b>Usage data:</b> number of AI generations and basic technical logs (errors, timestamps) needed to run the service.</li>
      </ul>

      <h2>2. Why we use it (purpose and legal basis)</h2>
      <ul>
        <li>To create and secure your account, provide the free trial and Pro pass (performance of the service you requested, with your consent).</li>
        <li>To prevent abuse of free trials (one trial per Google account and mobile number).</li>
        <li>To verify payments and contact you about them.</li>
        <li>To comply with legal obligations (for example, keeping payment records as required by law).</li>
      </ul>
      <p>We do not sell your data, use it for advertising, or train AI models on your photos.</p>

      <h2>3. Where your data is stored</h2>
      <ul>
        <li>Database and file storage: {b.dataLocations.database}.</li>
        <li>Application hosting: {b.dataLocations.app}.</li>
        <li>AI try-on processing: {b.dataLocations.ai}. Images are sent only for the duration of the request.</li>
      </ul>
      <p>All storage buckets are private. Images are served only through short-lived signed links.</p>

      <h2>4. How long we keep it</h2>
      <ul>
        <li>AI try-on results of non-Pro users: deleted automatically after {b.retention.tmpHours} hours.</li>
        <li>Pro cloud history: kept while your Pro pass is active and deleted automatically {b.retention.historyAfterProExpiryDays} days after it expires.</li>
        <li>Payment screenshots: deleted {b.retention.paymentScreenshotDays} days after the payment is approved or rejected.</li>
        <li>Payment records (reference, amount, UTR, status): kept as long as required for accounting and legal purposes.</li>
        <li>Account and shop details: kept until you ask us to delete your account.</li>
      </ul>

      <h2>5. Your rights</h2>
      <p>Under the DPDP Act you may: access a summary of your personal data; correct or update it; ask us to erase it; withdraw consent; nominate another person to exercise your rights; and raise a grievance. Deleting your account removes your profile, cloud history and screenshots; payment records we must keep by law are retained in minimal form.</p>
      <p>
        {b.supportEmail ? (
          <>
            To make a request, email{" "}
            <a className="text-gold underline" href={`mailto:${b.supportEmail}`}>
              {b.supportEmail}
            </a>{" "}
            from the email linked to your account with the subject &quot;Data request&quot;.
          </>
        ) : (
          <>To make a request, message {b.supportPhone} on WhatsApp with your registered email and the words &quot;Data request&quot;.</>
        )}{" "}
        We respond within 30 days.
      </p>

      <h2>6. Grievance Officer</h2>
      <p>
        {[b.grievanceOfficer, b.supportEmail, b.supportPhone, formattedAddress()].filter(Boolean).join(" · ")}. If you are not satisfied with our response, you may approach the
        Data Protection Board of India.
      </p>

      <h2>7. Children</h2>
      <p>The service is meant for businesses and is not directed at anyone under 18. We do not knowingly collect children&apos;s data.</p>

      <h2>8. Changes</h2>
      <p>We may update this policy. The date at the top shows the latest version; significant changes will be shown in the app.</p>
    </LegalPage>
  );
}
