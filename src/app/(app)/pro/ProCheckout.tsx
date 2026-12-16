"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import QRCode from "qrcode";
import { toast } from "sonner";
import { AlertTriangle, Check, CheckCircle2, Copy, CreditCard, Crown, Hourglass, ImagePlus, Loader2, MessageCircle, Smartphone, XCircle } from "lucide-react";
import { useProfile } from "@/components/ProfileProvider";
import { business } from "@/config/business";
import { publicEnv } from "@/lib/env";
import { formatShortDate, istDateTime } from "@/lib/plan";
import { compressImage } from "@/lib/compressImage";
import { UTR_REGEX } from "@/lib/payments/upiLink";
import { whatsappTextUrl } from "@/lib/share";

const P = business.pricing;

interface UpiOrder {
  orderId: string;
  upiUri: string;
}

export function ProCheckout() {
  const { profile, user, isPro, payments, pendingPayment, refresh, loading } = useProfile();
  const router = useRouter();
  const search = useSearchParams();
  const [order, setOrder] = useState<UpiOrder | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [utr, setUtr] = useState("");
  const [shot, setShot] = useState<{ blob: Blob; sizeKB: number; url: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedUtr, setSubmittedUtr] = useState<string | null>(null);
  const [cfLoading, setCfLoading] = useState(false);
  const verifiedRef = useRef(false);

  useEffect(() => {
    setIsMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.matchMedia("(pointer: coarse)").matches);
  }, []);

  const createOrder = useCallback(async () => {
    setOrderError(null);
    try {
      const res = await fetch("/api/pay/upi/create", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not start payment");
      setOrder({ orderId: data.orderId, upiUri: data.upiUri });
      setQr(await QRCode.toDataURL(data.upiUri, { width: 320, margin: 1, color: { dark: "#09090B", light: "#FFFFFF" } }));
    } catch (e) {
      setOrderError(e instanceof Error ? e.message : "Could not start payment");
    }
  }, []);

  // Create the order once a profile is known (not again every time the profile refreshes).
  const hasProfile = !!profile;
  useEffect(() => {
    if (!loading && hasProfile) void createOrder();
  }, [loading, hasProfile, createOrder]);

  // Cashfree return URL: verify server-side (never trust the client).
  useEffect(() => {
    const orderId = search.get("order_id");
    if (!orderId || verifiedRef.current || !publicEnv.enableCashfree) return;
    verifiedRef.current = true;
    (async () => {
      const t = toast.loading("Confirming your payment…");
      try {
        const res = await fetch("/api/pay/cashfree/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ order_id: orderId }),
        });
        const data = await res.json();
        if (data.activated) toast.success("Payment successful — Pro is active! 🎉", { id: t });
        else if (data.status === "pending") toast.message("Payment is still processing. We'll activate Pro as soon as it's confirmed.", { id: t });
        else toast.error(data.error ?? "Payment was not completed.", { id: t });
        await refresh();
      } catch {
        toast.error("Could not confirm payment. If money was debited, contact us.", { id: t });
      } finally {
        router.replace("/pro");
      }
    })();
  }, [search, refresh, router]);

  const payWithCashfree = async () => {
    setCfLoading(true);
    try {
      const res = await fetch("/api/pay/cashfree/create-order", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not start checkout");
      const { load } = await import("@cashfreepayments/cashfree-js");
      const cashfree = await load({ mode: publicEnv.cashfreeMode });
      await cashfree.checkout({ paymentSessionId: data.paymentSessionId, redirectTarget: "_self" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Checkout failed");
      setCfLoading(false);
    }
  };

  const onScreenshot = async (file?: File | null) => {
    if (!file) return;
    try {
      const c = await compressImage(file, 1280);
      if (shot) URL.revokeObjectURL(shot.url);
      setShot({ blob: c.blob, sizeKB: c.sizeKB, url: URL.createObjectURL(c.blob) });
    } catch {
      toast.error("Could not read the screenshot.");
    }
  };

  const submitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    const clean = utr.replace(/\s/g, "");
    if (!UTR_REGEX.test(clean)) return toast.error("UTR must be exactly 12 digits.");
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("order_id", order.orderId);
      fd.append("utr", clean);
      if (shot) fd.append("screenshot", shot.blob, "screenshot.webp");
      const res = await fetch("/api/pay/upi/submit", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not submit");
      toast.success("Submitted! Payment under review — usually approved within a few hours.");
      setSubmittedUtr(clean);
      setUtr("");
      setShot(null);
      await refresh();
      setOrder(null);
      setQr(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit");
    } finally {
      setSubmitting(false);
    }
  };

  const receiptText = (ref: string, utrValue: string) =>
    [
      `Hi, I paid ₹${P.proPassPriceInr} for the VastrAI Studio ${P.proPassName}.`,
      `Name/Shop: ${profile?.shop_name ?? user?.name ?? ""}`,
      `Email: ${user?.email ?? ""}`,
      `Ref: ${ref}`,
      `UTR: ${utrValue}`,
    ].join("\n");

  const latest = payments[0];
  const qrBlock = qr && order && (
    <div className="flex flex-col items-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={qr} alt={`UPI QR for ₹${P.proPassPriceInr}`} className="h-56 w-56 rounded-xl bg-white p-2" />
      <p className="mt-2 text-xs text-zinc-400">Scan with GPay, PhonePe, Paytm or BHIM — ₹{P.proPassPriceInr}.00 is pre-filled</p>
    </div>
  );
  const upiButton = order && (
    <a href={order.upiUri} className="btn-emerald w-full text-base">
      <Smartphone className="h-5 w-5" /> Pay ₹{P.proPassPriceInr} with UPI app
    </a>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <section className="card p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-bold">
              <Crown className="h-5 w-5 text-gold" /> {P.proPassName}
            </h1>
            <p className="mt-1 text-3xl font-extrabold">
              ₹{P.proPassPriceInr}
              <span className="text-base font-medium text-zinc-400"> / {P.proPassDays} days · one-time</span>
            </p>
          </div>
          {isPro && profile?.pro_expires_at && (
            <span className="rounded-full bg-gold/15 px-3 py-1 text-sm font-semibold text-gold">Active till {formatShortDate(profile.pro_expires_at)}</span>
          )}
        </div>
        <ul className="mt-4 grid gap-2 text-sm text-zinc-300 sm:grid-cols-2">
          {["No watermark on images & reels", `+${P.proPassCredits} AI try-on credits${publicEnv.enableAiTryOn ? "" : " (coming soon)"}`, "Cloud history across devices", "Not auto-debit — renew only if you want"].map((f) => (
            <li key={f} className="flex gap-2">
              <Check className="h-4 w-4 shrink-0 text-emerald" /> {f}
            </li>
          ))}
        </ul>
        {isPro && (
          <p className="mt-3 text-xs text-zinc-400">Paying again adds {P.proPassDays} days after your current expiry, plus {P.proPassCredits} credits.</p>
        )}
      </section>

      {pendingPayment && (
        <div className="flex gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <Hourglass className="h-5 w-5 shrink-0 text-amber-400" />
          <div className="flex-1">
            <p className="font-semibold text-amber-300">Payment under review — usually approved within a few hours</p>
            <p className="mt-1 text-zinc-300">
              Ref {pendingPayment.order_id} · UTR {pendingPayment.utr} · submitted {istDateTime(pendingPayment.submitted_at ?? pendingPayment.created_at)}
            </p>
            {publicEnv.whatsappNumber && (
              <a
                className="btn-ghost mt-3"
                href={whatsappTextUrl(receiptText(pendingPayment.order_id, pendingPayment.utr ?? ""), publicEnv.whatsappNumber)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle className="h-4 w-4" /> Send receipt on WhatsApp
              </a>
            )}
          </div>
        </div>
      )}
      {!pendingPayment && latest?.status === "paid" && Date.now() - new Date(latest.updated_at).getTime() < 3 * 24 * 3600 * 1000 && (
        <div className="flex gap-3 rounded-2xl border border-emerald/40 bg-emerald/10 p-4 text-sm text-emerald">
          <CheckCircle2 className="h-5 w-5 shrink-0" /> Payment {latest.order_id} approved. Pro is active — enjoy!
        </div>
      )}
      {!pendingPayment && latest?.status === "rejected" && (
        <div className="flex gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm">
          <XCircle className="h-5 w-5 shrink-0 text-red-400" />
          <div>
            <p className="font-semibold text-red-300">Payment {latest.order_id} was rejected</p>
            <p className="mt-1 text-zinc-300">Reason: {latest.reject_reason ?? "could not verify"}. If you were charged, contact us with the UTR.</p>
          </div>
        </div>
      )}

      {publicEnv.enableCashfree && (
        <section className="card p-5">
          <h2 className="font-semibold">Pay instantly (UPI / Card)</h2>
          <p className="mt-1 text-sm text-zinc-400">Secure checkout by Cashfree. Pro activates automatically.</p>
          <button className="btn-gold mt-4 w-full text-base" onClick={payWithCashfree} disabled={cfLoading}>
            {cfLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <CreditCard className="h-5 w-5" />} Pay ₹{P.proPassPriceInr} now
          </button>
        </section>
      )}

      <section className="card p-5">
        <h2 className="font-semibold">{publicEnv.enableCashfree ? "Or pay by direct UPI (manual approval)" : "Pay by UPI"}</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-zinc-400">
          <li>Pay ₹{P.proPassPriceInr}.00 using the button or QR below.</li>
          <li>Copy the 12-digit UTR / UPI Ref No. from your UPI app.</li>
          <li>Submit it below. We verify and activate Pro, usually within a few hours.</li>
        </ol>

        {orderError && (
          <p className="mt-4 flex items-center gap-2 text-sm text-red-300">
            <AlertTriangle className="h-4 w-4" /> {orderError}{" "}
            <button className="underline" onClick={createOrder}>
              Retry
            </button>
          </p>
        )}

        {!order && !orderError && !submittedUtr && (
          <p className="mt-4 flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" /> Creating payment reference…
          </p>
        )}

        {submittedUtr && !order && (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-emerald">
              <Check className="mr-1 inline h-4 w-4" /> UTR {submittedUtr} submitted.
            </p>
            <button className="btn-ghost" onClick={() => { setSubmittedUtr(null); void createOrder(); }}>
              Make another payment
            </button>
          </div>
        )}

        {order && (
          <>
            <div className="mt-4 flex items-center justify-between rounded-xl border border-line bg-ink px-3 py-2 text-sm">
              <span className="text-zinc-400">Payment ref</span>
              <button
                className="flex min-h-tap items-center gap-2 font-mono font-semibold text-gold"
                onClick={() => {
                  void navigator.clipboard?.writeText(order.orderId);
                  toast.success("Reference copied");
                }}
              >
                {order.orderId} <Copy className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {isMobile ? (
                <>
                  {upiButton}
                  <details className="rounded-xl border border-line p-3">
                    <summary className="min-h-tap cursor-pointer text-sm text-zinc-300">Show QR code instead</summary>
                    <div className="mt-3">{qrBlock}</div>
                  </details>
                </>
              ) : (
                <>
                  {qrBlock}
                  <div className="hidden sm:block">{upiButton}</div>
                </>
              )}
              <details className="rounded-xl border border-line p-3">
                <summary className="min-h-tap cursor-pointer text-sm text-zinc-300">QR not working? Use our bank QR</summary>
                <div className="mt-3 flex flex-col items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/upi-qr.png" alt="Static UPI QR" className="h-56 w-56 rounded-xl bg-white object-contain p-2" />
                  <p className="mt-2 text-center text-xs text-zinc-400">
                    Enter ₹{P.proPassPriceInr} and write <b className="text-gold">{order.orderId}</b> in the note.
                    {publicEnv.upiId && (
                      <>
                        {" "}
                        UPI ID: <span className="font-mono">{publicEnv.upiId}</span>
                      </>
                    )}
                  </p>
                </div>
              </details>
            </div>

            <form onSubmit={submitUtr} className="mt-5 space-y-3 border-t border-line pt-4">
              <label className="block">
                <span className="label">12-digit UTR / UPI Ref No.</span>
                <input
                  className="input font-mono tracking-widest"
                  inputMode="numeric"
                  value={utr}
                  onChange={(e) => setUtr(e.target.value.replace(/\D/g, "").slice(0, 12))}
                  placeholder="412345678901"
                  required
                />
                {utr.length > 0 && utr.length < 12 && <span className="mt-1 block text-xs text-zinc-500">{12 - utr.length} more digits</span>}
              </label>
              <label className="block">
                <span className="label">Payment screenshot (optional)</span>
                <input type="file" accept="image/*" className="hidden" id="shot" onChange={(e) => void onScreenshot(e.target.files?.[0])} />
                <label htmlFor="shot" className="btn-ghost w-full cursor-pointer">
                  <ImagePlus className="h-4 w-4" /> {shot ? `Screenshot added (${shot.sizeKB} KB) — change` : "Add screenshot"}
                </label>
              </label>
              <button className="btn-gold w-full" disabled={submitting || !UTR_REGEX.test(utr)}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />} Submit payment for review
              </button>
              {publicEnv.whatsappNumber && UTR_REGEX.test(utr) && (
                <a
                  className="btn-ghost w-full"
                  href={whatsappTextUrl(receiptText(order.orderId, utr), publicEnv.whatsappNumber)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle className="h-4 w-4" /> Send receipt on WhatsApp
                </a>
              )}
            </form>
          </>
        )}
      </section>

      <p className="text-center text-xs text-zinc-500">
        By paying you agree to our <Link href="/terms" className="underline">Terms</Link> and{" "}
        <Link href="/refund-policy" className="underline">Refund Policy</Link>. Payee: {business.ownerLegalName}.
      </p>
    </div>
  );
}
