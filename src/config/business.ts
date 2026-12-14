/**
 * Single source of truth for business / legal details shown on the
 * landing page, legal pages and payment screens.
 *
 * Payment gateways (Cashfree) check that these pages show a real name,
 * email, phone and address. The public support email comes from
 * NEXT_PUBLIC_SUPPORT_EMAIL (set at build time) so it isn't stored in git.
 */
export const business = {
  appName: "VastrAI Studio",
  tagline: "Studio photos, model try-ons and WhatsApp reels from a single hanger photo.",

  /** Full legal name as on PAN / bank account. */
  ownerLegalName: "Pranesh Patel",
  /** How you trade. You are an individual (sole proprietor, unregistered). */
  tradeName: "VastrAI Studio",
  entityType: "Individual sole proprietor",
  /** Shown on pricing/terms. Update if you register for GST later. */
  gstNote: "The service is provided by an individual who is not registered under GST, so no GST is charged.",

  /** Public support email, from NEXT_PUBLIC_SUPPORT_EMAIL. Pages fall back to phone/WhatsApp if unset. */
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "",
  /** Support phone, display format. */
  supportPhone: "+91 90990 48263",
  /** Public business location (city level). */
  address: {
    city: "Surat",
    state: "Gujarat",
    country: "India",
  },
  supportHours: "Mon–Sat, 10:00 AM – 7:00 PM IST",
  /** Jurisdiction for disputes in the Terms. */
  jurisdiction: "Surat, Gujarat",
  /** Grievance Officer under DPDP Act 2023 / IT Rules (can be you). */
  grievanceOfficer: "Pranesh Patel",

  pricing: {
    proPassName: "Pro 30-Day Pass",
    proPassPriceInr: 499,
    proPassAmountPaise: 49900,
    proPassDays: 30,
    proPassCredits: 60,
    trialHours: 24,
    trialCredits: 5,
  },

  refund: {
    /** Window in which an unused pass can be refunded in full. */
    fullRefundHours: 48,
    /** Max AI credits a user may have consumed and still get a full refund. */
    maxCreditsUsedForRefund: 3,
    processingDays: "5–7 working days",
  },

  /** Data retention numbers (keep in sync with supabase/schema.sql cron jobs). */
  retention: {
    tmpHours: 24,
    historyAfterProExpiryDays: 30,
    paymentScreenshotDays: 30,
  },

  /** Where data is hosted (keep in sync with your Supabase region). */
  dataLocations: {
    database: "Supabase (AWS ap-south-1, Mumbai, India)",
    app: "Cloudflare Workers (global edge network)",
    ai: "Hugging Face Spaces (servers may be outside India)",
  },

  lastUpdated: "14 December 2026",
} as const;

export type Business = typeof business;

/** Email if configured, otherwise the phone number. */
export function primaryContact(): string {
  return business.supportEmail || business.supportPhone;
}

export function formattedAddress(): string {
  const a = business.address;
  return `${a.city}, ${a.state}, ${a.country}`;
}
