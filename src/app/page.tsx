import Link from "next/link";
import { redirect } from "next/navigation";
import { Camera, Check, Clock, Film, IndianRupee, MessageCircle, ShieldCheck, Sparkles, Wand2, Zap } from "lucide-react";
import { BeforeAfterSlider } from "@/components/BeforeAfterSlider";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { Footer } from "@/components/Footer";
import { business } from "@/config/business";
import { getSignedInUserId } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const P = business.pricing;
/** AI try-on is hidden until its licensing is cleared; say so honestly. */
const AI_SOON = publicEnv.enableAiTryOn ? "" : " (coming soon)";

const BENEFITS = [
  { icon: Camera, title: "No photographer needed", text: "Click the dress on the hanger or the shop floor. We turn it into a clean studio shot in seconds." },
  { icon: Sparkles, title: `AI model try-on${AI_SOON}`, text: "Show the garment on a real-looking model for catalogues and Instagram — no shoot, no model fees." },
  { icon: Film, title: "WhatsApp Status reels", text: "6-second 9:16 videos with your design number and wholesale rate, ready to post to Status." },
  { icon: Zap, title: "Catalog cards in one tap", text: "Shop name, SKU, fabric, rate and sizes laid out automatically for 9:16, 4:5 or 1:1." },
  { icon: IndianRupee, title: "Built for wholesale", text: "Made for Surat and Ahmedabad sellers who post 50+ designs a day to buyers on WhatsApp." },
  { icon: ShieldCheck, title: "Works offline", text: "Install it like an app. Instant Studio runs on your phone even when the market Wi-Fi drops." },
];

const FAQ = [
  {
    q: "Is it really free to try?",
    a: `Yes. Every new account gets a ${P.trialHours}-hour trial with ${P.trialCredits} AI try-on credits${AI_SOON}. Instant Studio stays usable after the trial, with a small watermark.`,
  },
  {
    q: `What do I get for ₹${P.proPassPriceInr}?`,
    a: `The ${P.proPassName}: no watermark, +${P.proPassCredits} AI try-on credits${AI_SOON} and cloud history for ${P.proPassDays} days. It's a one-time payment, not auto-debit — pay again only if you want another ${P.proPassDays} days.`,
  },
  {
    q: "How do I pay?",
    a: "Scan our UPI QR with any UPI app (GPay, PhonePe, Paytm, BHIM), then enter the 12-digit UTR. We usually approve within a few hours.",
  },
  ...(publicEnv.enableAiTryOn ? [{
    q: "Why is AI try-on limited per day?",
    a: "AI try-on runs on a shared GPU with a daily limit. When today's slots are used up, Instant Studio takes over automatically and your credit is never deducted.",
  }] : []),
  {
    q: "Are my photos private?",
    a: "Instant Studio works entirely on your phone. Only Pro exports are stored in the cloud, privately, and you can delete them anytime. See our Privacy Policy.",
  },
  {
    q: "Does it work in Gujarati?",
    a: "Shop names and details can be typed in Gujarati or Hindi — the catalog cards use Noto fonts that support both.",
  },
];

export default async function LandingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  // If Supabase falls back to the Site URL (redirect not allow-listed), finish the login here anyway.
  if (sp.code) redirect(`/auth/callback?code=${encodeURIComponent(sp.code)}&next=${encodeURIComponent(sp.next ?? "/studio")}`);
  if (sp.error_description || sp.error) {
    redirect(`/?auth_error=${encodeURIComponent((sp.error_description ?? sp.error ?? "").slice(0, 120))}`);
  }
  const user = await getSignedInUserId().catch(() => null);
  const next = sp.next && sp.next.startsWith("/") ? sp.next : "/studio";

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-ink/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <span className="flex items-center gap-2 font-bold text-gold">
            <Sparkles className="h-5 w-5" /> {business.appName}
          </span>
          {user ? (
            <Link href="/studio" className="btn-gold">
              Open Studio
            </Link>
          ) : (
            <div className="flex items-center gap-2">
              <a href="#pricing" className="btn-ghost hidden sm:inline-flex">
                ₹{P.proPassPriceInr} / {P.proPassDays} days
              </a>
              <GoogleSignInButton next={next} label="Sign in" className="min-h-[40px] px-4 text-sm" />
            </div>
          )}
        </div>
      </header>

      <main>
        {sp.login && !user && (
          <div className="mx-auto mt-4 max-w-5xl px-4">
            <p className="rounded-xl border border-gold/40 bg-gold/10 p-3 text-sm text-gold">Please sign in with Google to continue.</p>
          </div>
        )}
        {sp.auth_error && (
          <div className="mx-auto mt-4 max-w-5xl px-4">
            <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
              Sign-in didn&apos;t complete. Please try again{sp.auth_error !== "1" ? ` (${sp.auth_error.slice(0, 120)})` : ""}.
            </p>
          </div>
        )}

        <section className="mx-auto grid max-w-5xl items-center gap-8 px-4 py-10 md:grid-cols-2 md:py-16">
          <div>
            <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald/40 bg-emerald/10 px-3 py-1 text-xs font-semibold text-emerald">
              For textile wholesalers, manufacturers & boutiques
            </p>
            <h1 className="text-3xl font-extrabold leading-tight sm:text-5xl">
              Hanger photo to <span className="text-gold">studio catalog</span> in 10 seconds.
            </h1>
            <p className="mt-4 text-lg text-zinc-300">{business.tagline}</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              {user ? (
                <Link href="/studio" className="btn-gold min-h-[48px] px-6 text-base">
                  Open Studio
                </Link>
              ) : (
                <GoogleSignInButton next={next} label="Start free with Google" />
              )}
              <a href="#how" className="btn-ghost min-h-[48px] px-6 text-base">
                See how it works
              </a>
            </div>
            <p className="mt-3 flex items-center gap-2 text-sm text-zinc-400">
              <Clock className="h-4 w-4" /> {P.trialHours}-hour free trial · {publicEnv.enableAiTryOn ? `${P.trialCredits} AI credits · ` : ""}no card needed
            </p>
          </div>
          <div className="mx-auto w-full max-w-sm">
            <BeforeAfterSlider before="/demo/before.svg" after="/demo/after.svg" alt="Saree catalog demo" />
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-4 py-10">
          <h2 className="text-2xl font-bold">Why wholesalers use VastrAI</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BENEFITS.map((b) => (
              <div key={b.title} className="card p-5">
                <b.icon className="h-6 w-6 text-gold" />
                <h3 className="mt-3 font-semibold">{b.title}</h3>
                <p className="mt-1 text-sm text-zinc-400">{b.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="how" className="mx-auto max-w-5xl scroll-mt-20 px-4 py-10">
          <h2 className="text-2xl font-bold">How it works</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {[
              { icon: Camera, t: "1. Snap", d: "Take or upload a photo of the dress. It's auto-compressed on your phone." },
              { icon: Wand2, t: "2. Style", d: publicEnv.enableAiTryOn ? "Pick Instant Studio backgrounds or AI Model Try-On." : "Pick a studio background and stand. Drag and pinch to place the dress." },
              { icon: MessageCircle, t: "3. Share", d: "Add design no., fabric, rate and sizes. Download, export a reel or share to WhatsApp." },
            ].map((s) => (
              <li key={s.t} className="card p-5">
                <s.icon className="h-6 w-6 text-emerald" />
                <h3 className="mt-3 font-semibold">{s.t}</h3>
                <p className="mt-1 text-sm text-zinc-400">{s.d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="pricing" className="mx-auto max-w-5xl scroll-mt-20 px-4 py-10">
          <h2 className="text-2xl font-bold">Simple pricing</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="card p-6">
              <h3 className="text-lg font-semibold">Free trial</h3>
              <p className="mt-2 text-3xl font-extrabold">₹0</p>
              <ul className="mt-4 space-y-2 text-sm text-zinc-300">
                {[`${P.trialHours} hours full access`, `${P.trialCredits} AI try-on credits${AI_SOON}`, "Unlimited Instant Studio (watermarked)", "History saved on your phone"].map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="h-4 w-4 shrink-0 text-emerald" /> {f}
                  </li>
                ))}
              </ul>
            </div>
            <div className="card border-gold/60 p-6 shadow-[0_0_40px_-12px_rgba(212,175,55,0.5)]">
              <h3 className="text-lg font-semibold text-gold">{P.proPassName}</h3>
              <p className="mt-2 text-3xl font-extrabold">
                ₹{P.proPassPriceInr} <span className="text-base font-medium text-zinc-400">/ {P.proPassDays} days</span>
              </p>
              <p className="text-xs text-zinc-400">One-time payment · no auto-debit · prices in INR</p>
              <ul className="mt-4 space-y-2 text-sm text-zinc-300">
                {[
                  "No watermark on images and reels",
                  `+${P.proPassCredits} AI try-on credits per pass${AI_SOON}`,
                  "Cloud history across devices",
                  "Pay again anytime to extend by 30 days",
                ].map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="h-4 w-4 shrink-0 text-gold" /> {f}
                  </li>
                ))}
              </ul>
              <div className="mt-5">
                {user ? (
                  <Link href="/pro" className="btn-gold w-full">
                    Go Pro
                  </Link>
                ) : (
                  <GoogleSignInButton next="/pro" label="Sign in to go Pro" className="w-full" />
                )}
              </div>
              <p className="mt-3 text-xs text-zinc-500">
                AI credits are subject to a shared daily limit. See the{" "}
                <Link href="/refund-policy" className="underline">
                  refund policy
                </Link>
                .
              </p>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-4 py-10">
          <h2 className="text-2xl font-bold">FAQ</h2>
          <div className="mt-6 space-y-3">
            {FAQ.map((f) => (
              <details key={f.q} className="card group p-4">
                <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between font-semibold">
                  {f.q}
                  <span className="text-gold transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-sm text-zinc-400">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {!user && (
          <section className="mx-auto max-w-5xl px-4 pb-16 text-center">
            <h2 className="text-2xl font-bold">Ready for better catalog photos?</h2>
            <div className="mt-5 flex justify-center">
              <GoogleSignInButton next={next} label="Start free with Google" />
            </div>
          </section>
        )}
      </main>
      <Footer />
    </>
  );
}
