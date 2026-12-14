import { requireUser } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { errorJson, json } from "@/lib/http";
import { UTR_REGEX } from "@/lib/payments/upiLink";
import { MAX_PENDING_SUBMISSIONS } from "@/lib/payments/upiManual";

const MAX_SCREENSHOT_BYTES = 1.5 * 1024 * 1024;

/** User submits the 12-digit UTR (+ optional compressed screenshot) for a pending attempt. */
export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const userId = auth.user.id;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return errorJson("Invalid form.");
  }
  const orderId = String(form.get("order_id") ?? "").trim();
  const utr = String(form.get("utr") ?? "").replace(/\s/g, "");
  const screenshot = form.get("screenshot");

  if (!/^VASTR-[A-Z0-9]{8}$/.test(orderId)) return errorJson("Payment reference missing. Refresh the page.");
  if (!UTR_REGEX.test(utr)) return errorJson("UTR must be exactly 12 digits (find it in your UPI app's payment details).");
  if (screenshot instanceof Blob) {
    if (screenshot.size > MAX_SCREENSHOT_BYTES) return errorJson("Screenshot is too large.");
    if (screenshot.type && !screenshot.type.startsWith("image/")) return errorJson("Screenshot must be an image.");
  }

  const admin = getSupabaseAdmin();

  const { data: payment } = await admin
    .from("payments")
    .select("id, user_id, status, utr, provider")
    .eq("order_id", orderId)
    .maybeSingle();
  if (!payment || payment.user_id !== userId || payment.provider !== "upi_manual") {
    return errorJson("Payment reference not found.", 404);
  }
  if (payment.status !== "pending" || payment.utr) {
    return errorJson("This payment was already submitted. Start a new payment if you paid again.", 409);
  }

  const { count: pendingCount } = await admin
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "pending")
    .not("utr", "is", null);
  if ((pendingCount ?? 0) >= MAX_PENDING_SUBMISSIONS) {
    return errorJson(`You already have ${MAX_PENDING_SUBMISSIONS} payments under review. Please wait for approval.`, 429);
  }

  const { data: dup } = await admin.from("payments").select("id").eq("utr", utr).maybeSingle();
  if (dup) return errorJson("This UTR has already been submitted. Each UPI payment can be used only once.", 409);

  let screenshotPath: string | null = null;
  if (screenshot instanceof Blob && screenshot.size > 0) {
    const ext = screenshot.type === "image/jpeg" ? "jpg" : screenshot.type === "image/png" ? "png" : "webp";
    screenshotPath = `${userId}/${orderId}.${ext}`;
    const { error: upErr } = await admin.storage
      .from("payments")
      .upload(screenshotPath, await screenshot.arrayBuffer(), {
        contentType: screenshot.type || "image/webp",
        upsert: true,
      });
    if (upErr) return errorJson("Could not upload screenshot. Try again without it.", 500);
  }

  const { error: updErr } = await admin
    .from("payments")
    .update({ utr, screenshot_path: screenshotPath, submitted_at: new Date().toISOString() })
    .eq("id", payment.id)
    .eq("status", "pending")
    .is("utr", null);
  if (updErr) {
    if (/duplicate key.*utr/i.test(updErr.message)) {
      return errorJson("This UTR has already been submitted. Each UPI payment can be used only once.", 409);
    }
    return errorJson("Could not save your payment details.", 500);
  }

  return json({ ok: true, orderId, status: "pending" });
}
