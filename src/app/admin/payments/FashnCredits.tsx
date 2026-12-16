"use client";

import { useEffect, useState } from "react";
import { BarChart3, CreditCard, Sparkles } from "lucide-react";

interface Data {
  configured: boolean;
  balance: number | null;
  balanceError: string | null;
  minCredits: number;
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

function note(d: Data): string {
  const floor = `Below ${d.minCredits} credits, Pro users quietly get the free model.`;
  if (!d.configured) {
    return "FASHN is not connected yet, so Pro users get the free model. Add FASHN_API_KEY as a Cloudflare secret to switch them to FASHN.";
  }
  if (d.balanceError) {
    return `Could not read the FASHN balance (${d.balanceError}). Pro users get the free model until it can be read.`;
  }
  if (d.shortfall > 0) {
    return `Short by ${d.shortfall} credits if every Pro user uses all their images. Top up ${d.topUpCredits} credits (about $${d.topUpUsd.toFixed(2)}). ${floor}`;
  }
  return `Enough FASHN credits for every Pro user's remaining images. ${floor}`;
}

/**
 * Pro users vs FASHN credits. Pro try-ons use the paid FASHN API; this card
 * shows how many Pro users there are, the most FASHN credits they could still
 * use, what is left in FASHN, and buttons to top up. `reloadKey` changes refetch.
 */
export function FashnCredits({ reloadKey }: { reloadKey: number }) {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/fashn", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (!cancelled) {
          setD(data);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load FASHN credits");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const low = d?.balance != null && d.balance < Math.max(d.minCredits, d.creditsNeeded);
  const tiles: { label: string; value: number | string | undefined; warn?: boolean }[] = [
    { label: "Pro users now", value: d?.activePro },
    { label: "Approved, last 30 days", value: d?.approvedLast30 },
    { label: "Images Pro users can still make", value: d?.creditsNeeded },
    { label: "FASHN credits left", value: d ? (d.balance ?? "—") : undefined, warn: low },
  ];

  return (
    <section className="card mb-4 p-4" aria-label="FASHN credits">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-300">
        <Sparkles className="h-4 w-4 text-gold" /> Pro try-on · FASHN credits
      </h2>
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
          {note(d)} FASHN charges ${d.usdPerCredit} per image, sold in blocks of 100, and bought credits last 12 months.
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
