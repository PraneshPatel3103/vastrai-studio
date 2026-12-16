"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Check, ExternalLink, Loader2, RefreshCw, ShieldCheck, X } from "lucide-react";
import { istDateTime } from "@/lib/plan";
import { SignupStats } from "./SignupStats";
import { FashnCredits } from "./FashnCredits";
import { business } from "@/config/business";

type Tab = "pending" | "paid" | "rejected";

interface Row {
  id: string;
  orderId: string;
  provider: string;
  amountPaise: number;
  utr: string | null;
  status: string;
  rejectReason: string | null;
  reviewedBy: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  email: string | null;
  shopName: string | null;
  phone: string | null;
  screenshotUrl: string | null;
}

const TABS: { id: Tab; label: string }[] = [
  { id: "pending", label: "Pending" },
  { id: "paid", label: "Approved" },
  { id: "rejected", label: "Rejected" },
];

const REASONS = ["UTR not found in bank statement", `Amount received is not ₹${business.pricing.proPassPriceInr}`, "Duplicate / already used UTR", "Screenshot does not match"];

export function AdminPayments({ adminEmail }: { adminEmail: string }) {
  const [tab, setTab] = useState<Tab>("pending");
  const [rows, setRows] = useState<Row[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Row | null>(null);
  const [reason, setReason] = useState(REASONS[0]);
  const [preview, setPreview] = useState<string | null>(null);
  const [statsKey, setStatsKey] = useState(0);

  const load = useCallback(async (t: Tab) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/payments?status=${t}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setRows(data.payments);
      setPendingCount(data.pendingCount);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load payments");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(tab);
  }, [tab, load]);

  const act = async (row: Row, action: "approve" | "reject", rejectReason?: string) => {
    setActing(row.orderId);
    try {
      const res = await fetch("/api/admin/payments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, order_id: row.orderId, reason: rejectReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success(action === "approve" ? `Approved ${row.orderId} — Pro active` : `Rejected ${row.orderId}`);
      setRejecting(null);
      if (action === "approve") setStatsKey((k) => k + 1);
      await load(tab);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setActing(null);
    }
  };

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-line bg-ink/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-3 py-2">
          <Link href="/studio" className="flex min-h-tap items-center gap-2 font-bold text-gold">
            <ShieldCheck className="h-5 w-5" /> Admin
          </Link>
          <span className="flex items-center gap-2 text-sm text-zinc-300">
            Payments
            {pendingCount > 0 && <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-ink">{pendingCount}</span>}
          </span>
          <span className="ml-auto hidden text-xs text-zinc-500 sm:block">{adminEmail}</span>
          <button className="btn-ghost !min-w-tap !px-2" onClick={() => {
              setStatsKey((k) => k + 1);
              void load(tab);
            }}
            aria-label="Refresh">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-3 py-4">
        <SignupStats reloadKey={statsKey} />
        <FashnCredits reloadKey={statsKey} />
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-card p-1">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={`btn ${tab === t.id ? "bg-gold text-ink" : "text-zinc-300"}`}>
              {t.label}
              {t.id === "pending" && pendingCount > 0 && <span className="rounded-full bg-ink/30 px-1.5 text-xs">{pendingCount}</span>}
            </button>
          ))}
        </div>

        {tab === "pending" && (
          <p className="mt-3 text-xs text-zinc-500">
            Check each UTR and the amount shown on the row in your bank app / statement before approving. A ₹{business.pricing.proPassPriceInr} payment grants {business.pricing.proPassDays} days + {business.pricing.proPassCredits} credits. Older ₹499 orders still grant 30 days + 60 credits, as promised when they paid.
          </p>
        )}

        {loading ? (
          <p className="mt-6 flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </p>
        ) : rows.length === 0 ? (
          <p className="mt-6 text-sm text-zinc-400">Nothing here.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {rows.map((r) => (
              <li key={r.id} className="card p-4">
                <div className="flex flex-wrap items-start gap-4">
                  <div className="min-w-0 flex-1 space-y-1 text-sm">
                    <p className="font-semibold">
                      {r.shopName ?? "—"} <span className="font-normal text-zinc-400">· {r.email}</span>
                    </p>
                    <p className="text-zinc-300">
                      📱 {r.phone ?? "—"} · ₹{(r.amountPaise / 100).toFixed(2)} · {r.provider === "upi_manual" ? "UPI (manual)" : "Cashfree"}
                    </p>
                    <p className="font-mono text-zinc-300">
                      Ref <span className="text-gold">{r.orderId}</span>
                    </p>
                    <p className="font-mono text-zinc-300">
                      UTR <span className="select-all text-emerald">{r.utr ?? "—"}</span>
                    </p>
                    <p className="text-xs text-zinc-500">
                      Submitted {istDateTime(r.submittedAt ?? r.createdAt)}
                      {r.status !== "pending" && ` · reviewed ${istDateTime(r.updatedAt)} by ${r.reviewedBy ?? "—"}`}
                    </p>
                    {r.rejectReason && <p className="text-xs text-red-300">Reason: {r.rejectReason}</p>}
                  </div>
                  {r.screenshotUrl ? (
                    <button onClick={() => setPreview(r.screenshotUrl)} className="overflow-hidden rounded-lg border border-line">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={r.screenshotUrl} alt="Payment screenshot" className="h-28 w-20 object-cover" />
                    </button>
                  ) : (
                    <span className="text-xs text-zinc-500">No screenshot</span>
                  )}
                </div>
                {r.status === "pending" && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button className="btn-emerald" disabled={acting === r.orderId} onClick={() => act(r, "approve")}>
                      {acting === r.orderId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve
                    </button>
                    <button className="btn-ghost text-red-300" disabled={acting === r.orderId} onClick={() => setRejecting(r)}>
                      <X className="h-4 w-4" /> Reject
                    </button>
                  </div>
                )}
                {r.status === "rejected" && (
                  <button className="btn-ghost mt-3 text-xs" disabled={acting === r.orderId} onClick={() => confirm("Approve this previously rejected payment?") && act(r, "approve")}>
                    Approve anyway
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>

      {rejecting && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center" role="dialog" aria-modal>
          <div className="card w-full max-w-md p-5">
            <h2 className="font-semibold">Reject {rejecting.orderId}?</h2>
            <p className="mt-1 text-sm text-zinc-400">The user sees this reason.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {REASONS.map((r) => (
                <button key={r} onClick={() => setReason(r)} className={`chip text-xs ${reason === r ? "border-gold text-gold" : "border-line text-zinc-300"}`}>
                  {r}
                </button>
              ))}
            </div>
            <textarea className="input mt-3 min-h-[80px] py-2" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button className="btn-ghost" onClick={() => setRejecting(null)}>
                Cancel
              </button>
              <button className="btn bg-red-600 text-white" disabled={reason.trim().length < 3 || acting !== null} onClick={() => act(rejecting, "reject", reason.trim())}>
                Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/95 p-3" onClick={() => setPreview(null)}>
          <div className="flex justify-end gap-2">
            <a href={preview} target="_blank" rel="noopener noreferrer" className="btn-ghost" onClick={(e) => e.stopPropagation()}>
              <ExternalLink className="h-4 w-4" /> Open
            </a>
            <button className="btn-ghost !min-w-tap !px-2" aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="Payment screenshot" className="m-auto max-h-[85dvh] max-w-full object-contain" />
        </div>
      )}
    </div>
  );
}
