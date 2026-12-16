"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Clock, Crown, Hourglass, Images, LogOut, ShieldCheck, Sparkles, WifiOff } from "lucide-react";
import { PROFILE_CACHE_KEY, useProfile } from "@/components/ProfileProvider";
import { formatCountdown, formatShortDate } from "@/lib/plan";
import { business } from "@/config/business";
import { publicEnv } from "@/lib/env";
import { getSupabaseBrowser } from "@/lib/supabase/client";

export function TopBar() {
  const { profile, skewMs, plan, pendingPayment, offline, loading, isAdmin } = useProfile();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const serverNow = now + skewMs;
  const trialMs = profile ? new Date(profile.trial_expires_at).getTime() - serverNow : 0;
  const maxCredits = plan === "active_pro" ? business.pricing.proPassCredits : business.pricing.trialCredits;

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink/90 backdrop-blur supports-[backdrop-filter]:bg-ink/75">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2 sm:flex-nowrap">
        <Link href="/studio" className="flex min-h-tap items-center gap-1.5 pr-1 font-bold text-gold" aria-label="Studio">
          <Sparkles className="h-5 w-5" />
          <span className="hidden sm:inline">VastrAI</span>
        </Link>

        {/* Phones: badges get their own full-width second row so they are never squeezed. */}
        <div className="flex-1 sm:hidden" />
        <div className="order-last flex w-full min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar empty:hidden sm:order-none sm:w-auto sm:flex-1">
          {offline && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-800 px-2 py-1 text-xs text-zinc-300">
              <WifiOff className="h-3.5 w-3.5" /> Offline
            </span>
          )}
          {!loading && profile && plan === "active_pro" && profile.pro_expires_at && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gold/15 px-2.5 py-1 text-xs font-semibold text-gold">
              <Crown className="h-3.5 w-3.5" /> Pro till {formatShortDate(profile.pro_expires_at)}
            </span>
          )}
          {!loading && profile && plan !== "active_pro" && (
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                trialMs > 0 ? "bg-emerald/15 text-emerald" : "bg-zinc-800 text-zinc-400"
              }`}
            >
              <Clock className="h-3.5 w-3.5" /> {trialMs > 0 ? formatCountdown(trialMs) : "Trial ended"}
            </span>
          )}
          {!loading && profile && publicEnv.enableAiTryOn && (
            <span className="inline-flex shrink-0 items-center rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-zinc-200">
              {profile.credits_remaining}/{Math.max(maxCredits, profile.credits_remaining)} AI Credits
            </span>
          )}
          {pendingPayment && (
            <Link
              href="/pro"
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-400"
            >
              <Hourglass className="h-3.5 w-3.5" /> Payment under review
            </Link>
          )}
        </div>

        {isAdmin && (
          <Link href="/admin/payments" className="btn-ghost !min-w-tap !px-2.5 text-emerald" aria-label="Admin: approve payments">
            <ShieldCheck className="h-5 w-5" />
          </Link>
        )}
        <Link href="/history" className="btn-ghost !min-w-tap !px-2.5" aria-label="History">
          <Images className="h-5 w-5" />
        </Link>
        <button
          className="btn-ghost !min-w-tap !px-2.5"
          aria-label="Sign out"
          title="Sign out"
          onClick={async () => {
            localStorage.removeItem(PROFILE_CACHE_KEY);
            await getSupabaseBrowser().auth.signOut().catch(() => undefined);
            window.location.href = "/";
          }}
        >
          <LogOut className="h-5 w-5" />
        </button>
        {plan !== "active_pro" && (
          <Link href="/pro" className="btn-gold shrink-0 !px-3 text-xs sm:text-sm">
            Go Pro<span className="hidden sm:inline"> ₹{business.pricing.proPassPriceInr} / {business.pricing.proPassDays} days</span>
          </Link>
        )}
      </div>
    </header>
  );
}
