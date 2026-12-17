"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, BarChart3, CreditCard, Sparkles } from "lucide-react";

interface Data {
  configured: boolean;
  balance: number | null;
  balanceError: string | null;
  minCredits: number;
  alertCredits: number;
  alert: "ok" | "low" | "critical";
  activePro: number;
  approvedLast30: number;
  creditsNeeded: number;
  shortfall: number;
  topUpCredits: number;
  topUpUsd: number;
  usdPerCredit: number;
  billingUrl: string;
  usageUrl: string;
}

const BILLING_URL = "https://app.fashn.ai/billing";
const USAGE_URL = "https://app.fashn.ai/api/analytics";

function topUpText(d: Data): string {
  return d.topUpCredits > 0 ? ` Buy ${d.topUpCredits} credits (about $${d.topUpUsd.toFixed(2)}).` : "";
}

/** The warning shown at the top of the card, or null when all is well. */
function warning(d: Data): { tone: "red" | "amber"; text: string } | null {
  if (!d.configured) return null;
  if (d.balanceError) {
    return { tone: "red", text: `Can't read the FASHN balance (${d.balanceError}). Pro users are on the free model until it can be read.` };
  }
  if (d.alert === "critical") {
    return {
      tone: "red",
      text: `FASHN has only ${d.balance} credits, below ${d.minCredits}. Pro users are on the free model until you top up.${topUpText(d)}`,
    };
  }
  if (d.alert === "low") {
    const why =
      d.balance !== null && d.balance < d.creditsNeeded
        ? `${d.balance} FASHN credits can't cover the ${d.creditsNeeded} images your Pro users can still make.`
        : `FASHN is down to ${d.balance} credits (alert level ${d.alertCredits}).`;
    return { tone: "amber", text: `Top up soon. ${why}${topUpText(d)}` };
  }
  return null;
}

/**
 * Pro users vs FASHN credits. Pro try-ons use the paid FASHN API; this card
 * shows how many Pro users there are, the most FASHN credits they could still
 * use, what is left in FASHN, a top-up warning before it runs out, and buttons
 * to top up. `reloadKey` changes refetch (e.g. after each approval).
 */
export function FashnCredits({ reloadKey }: { reloadKey: number }) {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const firstLoad = useRef(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/fashn", { cache: "no-store" });
        const data = (await res.json()) as Data & { error?: string };
        if (!res.ok) throw new Error(data.error);
        if (cancelled) return;
        setD(data);
        setError(null);
        // After an approval, pop a reminder if FASHN now needs a top-up.
        const w = warning(data);
        if (!firstLoad.current && w) toast.warning(w.text, { duration: 10_000 });
        firstLoad.current = false;
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load FASHN credits");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const w = d ? warning(d) : null;
  const tiles: { label: string; value: number | string | undefined; warn?: boolean }[] = [
    { label: "Pro users now", value: d?.activePro },
    { label: "Approved, last 30 days", value: d?.approvedLast30 },
    { label: "Images Pro users can still make", value: d?.creditsNeeded },
    { label: "FASHN credits left", value: d ? (d.balance ?? "—") : undefined, warn: Boolean(w) },
  ];

  return (
    <section className={`card mb-4 p-4 ${w?.tone === "red" ? "ring-1 ring-red-400/50" : w ? "ring-1 ring-amber-400/50" : ""}`} aria-label="FASHN credits">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-300">
        <Sparkles className="h-4 w-4 text-gold" /> Pro try-on · FASHN credits
      </h2>

      {w && (
        <div
          role="alert"
          className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${
            w.tone === "red" ? "bg-red-500/15 text-red-200" : "bg-amber-500/15 text-amber-100"
          }`}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{w.text}</span>
        </div>
      )}

      {error ? (
        <p className="mt-2 text-xs text-red-300">{error}</p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tiles.map((t) => (
            <div key={t.label} className={`rounded-lg px-3 py-2 ${t.warn ? "bg-red-500/15 ring-1 ring-red-400/40" : "bg-ink/40"}`}>
              <p className={`text-2xl font-bold tabular-nums ${t.warn ? "text-red-300" : ""}`}>{t.value ?? "…"}</p>
              <p className="text-xs text-zinc-400">{t.label}</p>
            </div>
          ))}
        </div>
      )}

      {d && (
        <p className="mt-3 text-xs text-zinc-400">
          {!d.configured
            ? "FASHN is not connected yet, so Pro users get the free model. Add FASHN_API_KEY as a Cloudflare secret to switch them to FASHN. "
            : !w
              ? `Enough FASHN credits for every Pro user's remaining images. You'll get a warning here at ${d.alertCredits} credits, and Pro users switch to the free model below ${d.minCredits}. `
              : ""}
          FASHN charges ${d.usdPerCredit} per image, sold in blocks of 100, and bought credits last 12 months. To never run out, turn on auto top-up in FASHN billing (it buys credits on your saved card when the balance hits a level you set).
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <a className="btn-gold text-sm" href={d?.billingUrl ?? BILLING_URL} target="_blank" rel="noopener noreferrer">
          <CreditCard className="h-4 w-4" /> Buy FASHN credits
        </a>
        <a className="btn-ghost text-sm" href={d?.usageUrl ?? USAGE_URL} target="_blank" rel="noopener noreferrer">
          <BarChart3 className="h-4 w-4" /> FASHN usage
        </a>
      </div>
    </section>
  );
}
