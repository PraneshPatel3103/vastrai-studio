"use client";

import { useEffect, useState } from "react";
import { Users } from "lucide-react";

interface Stats {
  total: number;
  today: number;
  last7: number;
  activePro: number;
  trialGranted: number;
  days: { date: string; count: number }[];
}

function dayLabel(date: string): string {
  return new Date(`${date}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

/** Sign-up totals and a 14-day bar strip (IST days). `reloadKey` changes refetch. */
export function SignupStats({ reloadKey }: { reloadKey: number }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/signups", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (!cancelled) {
          setStats(data);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load sign-ups");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  if (error) return <p className="mb-4 text-xs text-red-300">Sign-ups: {error}</p>;

  const tiles = [
    { label: "Total sign-ups", value: stats?.total },
    { label: "Today", value: stats?.today },
    { label: "Last 7 days", value: stats?.last7 },
    { label: "Pro now", value: stats?.activePro },
  ];
  const max = Math.max(1, ...(stats?.days ?? []).map((d) => d.count));

  return (
    <section className="card mb-4 p-4" aria-label="Sign-ups">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-300">
        <Users className="h-4 w-4 text-gold" /> Sign-ups
      </h2>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-lg bg-ink/40 px-3 py-2">
            <p className="text-2xl font-bold tabular-nums">{t.value ?? "…"}</p>
            <p className="text-xs text-zinc-400">{t.label}</p>
          </div>
        ))}
      </div>
      {stats && (
        <>
          <div className="mt-4 flex h-20 items-end gap-1" role="img" aria-label="Sign-ups per day, last 14 days">
            {stats.days.map((d) => (
              <div key={d.date} className="flex flex-1 flex-col items-center justify-end" title={`${dayLabel(d.date)}: ${d.count}`}>
                {d.count > 0 && <span className="text-[10px] tabular-nums text-zinc-400">{d.count}</span>}
                <div className="w-full rounded-t bg-gold/80" style={{ height: `${(d.count / max) * 56}px`, minHeight: d.count ? 2 : 0 }} />
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-zinc-500">
            <span>{dayLabel(stats.days[0].date)}</span>
            <span>Today</span>
          </div>
          <p className="mt-2 text-xs text-zinc-500">{stats.trialGranted} got the free trial. Days are India time.</p>
        </>
      )}
    </section>
  );
}
