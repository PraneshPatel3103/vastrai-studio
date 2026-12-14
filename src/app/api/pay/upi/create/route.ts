import { requireUser } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { errorJson, json } from "@/lib/http";
import { getProvider, PaymentError } from "@/lib/payments";

/** Creates (or reuses) a pending UPI attempt with a VASTR-<ref> order id. */
export async function POST() {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const admin = getSupabaseAdmin();
  const { data: profile } = await admin
    .from("profiles")
    .select("shop_name, contact_phone, email")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (!profile) return errorJson("Complete onboarding first.", 409);

  try {
    const order = await getProvider("upi_manual").createOrder({
      admin,
      customer: {
        userId: auth.user.id,
        email: auth.user.email ?? profile.email ?? "",
        phone: profile.contact_phone ?? "",
        name: profile.shop_name ?? "",
      },
      returnUrl: "",
      notifyUrl: "",
    });
    return json(order);
  } catch (e) {
    if (e instanceof PaymentError) return errorJson(e.message, e.status);
    return errorJson("Could not start payment.", 500);
  }
}
