import { requireUser } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { errorJson, json } from "@/lib/http";
import { publicEnv } from "@/lib/env";
import { getProvider, PaymentError } from "@/lib/payments";

/** Rail 2: creates a Cashfree PG order and returns payment_session_id. Disabled unless flag is on. */
export async function POST() {
  if (!publicEnv.enableCashfree) return errorJson("Cashfree checkout is disabled.", 404);
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const admin = getSupabaseAdmin();
  const { data: profile } = await admin
    .from("profiles")
    .select("shop_name, contact_phone, email")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (!profile?.contact_phone) return errorJson("Complete onboarding first.", 409);

  try {
    const order = await getProvider("cashfree").createOrder({
      admin,
      customer: {
        userId: auth.user.id,
        email: auth.user.email ?? profile.email ?? "",
        phone: profile.contact_phone,
        name: profile.shop_name ?? "VastrAI customer",
      },
      returnUrl: `${publicEnv.siteUrl}/pro`,
      notifyUrl: `${publicEnv.siteUrl}/api/pay/cashfree/webhook`,
    });
    return json(order);
  } catch (e) {
    if (e instanceof PaymentError) return errorJson(e.message, e.status);
    return errorJson("Could not create order.", 500);
  }
}
