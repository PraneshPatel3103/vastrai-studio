/**
 * Typed env access. Server values are read lazily (at request time) so the
 * Workers runtime picks up `wrangler secret` values. NEXT_PUBLIC_* values are
 * inlined at build time by Next.js and must be referenced literally.
 */

export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  upiId: process.env.NEXT_PUBLIC_UPI_ID ?? "",
  upiPayeeName: process.env.NEXT_PUBLIC_UPI_PAYEE_NAME ?? "",
  whatsappNumber: (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "").replace(/\D/g, ""),
  enableCashfree: process.env.NEXT_PUBLIC_ENABLE_CASHFREE === "true",
  /** AI Model Try-On is on unless NEXT_PUBLIC_ENABLE_AI_TRYON=false. */
  enableAiTryOn: process.env.NEXT_PUBLIC_ENABLE_AI_TRYON !== "false",
  cashfreeMode: (process.env.NEXT_PUBLIC_CASHFREE_MODE === "production" ? "production" : "sandbox") as
    | "production"
    | "sandbox",
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  sourceRepoUrl: process.env.NEXT_PUBLIC_SOURCE_REPO_URL ?? "",
};

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required server env var ${name}`);
  return v;
}

export const serverEnv = {
  serviceRoleKey: () => required("SUPABASE_SERVICE_ROLE_KEY"),
  hfSpaceId: () => required("HF_SPACE_ID"),
  hfToken: () => required("HF_TOKEN"),
  hfEndpoint: () => (process.env.HF_SPACE_ENDPOINT ?? "").replace(/^\//, ""),
  aiDailyCap: () => {
    const n = Number.parseInt(process.env.AI_DAILY_GLOBAL_CAP ?? "50", 10);
    return Number.isFinite(n) && n >= 0 ? n : 50;
  },
  ipHashSalt: () => required("IP_HASH_SALT"),
  adminEmails: () =>
    (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  cashfreeAppId: () => required("CASHFREE_APP_ID"),
  cashfreeSecret: () => required("CASHFREE_SECRET_KEY"),
  cashfreeEnv: () => (process.env.CASHFREE_ENV === "production" ? "production" : "sandbox") as
    | "production"
    | "sandbox",
  cronSecret: () => required("CRON_SECRET"),
  /** "cf" = Workers AI FLUX.2 klein first; "modal" = own Modal GPU endpoint first; both fall back to HF. "hf" = HF Space only. */
  tryonProvider: (): "cf" | "modal" | "hf" => {
    const p = process.env.TRYON_PROVIDER;
    return p === "cf" || p === "modal" ? p : "hf";
  },
  modalEndpointUrl: () => process.env.MODAL_ENDPOINT_URL ?? "",
  modalSecret: () => process.env.MODAL_SECRET ?? "",
};
