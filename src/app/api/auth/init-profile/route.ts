import { requireUser } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { clientIp, errorJson, json } from "@/lib/http";
import { sha256Hex } from "@/lib/crypto";
import { serverEnv } from "@/lib/env";
import { PHONE_REGEX } from "@/lib/payments/upiLink";
import { business } from "@/config/business";

const MAX_TRIALS_PER_IP_7D = 3;

/** Creates the caller's profile (service role). One trial per Google account, phone and IP-hash window. */
export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const user = auth.user;

  let body: { shop_name?: unknown; phone?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorJson("Invalid request.");
  }
  const shopName = typeof body.shop_name === "string" ? body.shop_name.trim().replace(/\s+/g, " ") : "";
  const phone = typeof body.phone === "string" ? body.phone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "") : "";
  if (shopName.length < 2 || shopName.length > 80) return errorJson("Shop name should be 2–80 characters.");
  if (!PHONE_REGEX.test(phone)) return errorJson("Enter a valid 10-digit Indian mobile number.");

  const admin = getSupabaseAdmin();

  const { data: existing } = await admin.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (existing) return json({ profile: existing, created: false });

  const ipHash = await sha256Hex(`${clientIp(req)}${serverEnv.ipHashSalt()}`);

  const [{ data: phoneOwner }, { count: ipTrials }] = await Promise.all([
    admin.from("profiles").select("id").eq("phone", phone).maybeSingle(),
    admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("signup_ip_hash", ipHash)
      .eq("trial_granted", true)
      .gt("created_at", new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()),
  ]);

  const phoneUsed = Boolean(phoneOwner);
  const ipBlocked = (ipTrials ?? 0) >= MAX_TRIALS_PER_IP_7D;
  const grantTrial = !phoneUsed && !ipBlocked;
  const now = new Date();

  const base = {
    id: user.id,
    email: user.email ?? null,
    shop_name: shopName,
    contact_phone: phone,
    signup_ip_hash: ipHash,
  };
  const trialRow = {
    ...base,
    phone,
    plan_status: "trial",
    trial_starts_at: now.toISOString(),
    trial_expires_at: new Date(now.getTime() + business.pricing.trialHours * 3600 * 1000).toISOString(),
    trial_granted: true,
    credits_remaining: business.pricing.trialCredits,
  };
  const noTrialRow = {
    ...base,
    // Keep UNIQUE phone for the account that actually claimed the trial.
    phone: phoneUsed ? null : phone,
    plan_status: "expired",
    trial_starts_at: now.toISOString(),
    trial_expires_at: now.toISOString(),
    trial_granted: false,
    credits_remaining: 0,
  };

  let { data: profile, error } = await admin
    .from("profiles")
    .insert(grantTrial ? trialRow : noTrialRow)
    .select("*")
    .single();

  // Race: the same phone claimed a trial a moment ago → fall back to no-trial.
  if (error && /duplicate key.*phone/i.test(error.message)) {
    ({ data: profile, error } = await admin
      .from("profiles")
      .insert({ ...noTrialRow, phone: null })
      .select("*")
      .single());
  }
  if (error && /duplicate key.*pkey/i.test(error.message)) {
    const { data } = await admin.from("profiles").select("*").eq("id", user.id).single();
    return json({ profile: data, created: false });
  }
  if (error) return errorJson(`Could not create profile: ${error.message}`, 500);

  return json({
    profile,
    created: true,
    trialGranted: grantTrial,
    reason: grantTrial ? null : phoneUsed ? "phone_used" : "ip_limit",
  });
}
