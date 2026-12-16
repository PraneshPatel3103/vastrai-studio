"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { effectivePlan } from "@/lib/plan";
import type { Payment, PlanStatus, Profile } from "@/lib/types";

type MiniPayment = Pick<
  Payment,
  "id" | "order_id" | "provider" | "status" | "utr" | "reject_reason" | "amount_paise" | "created_at" | "updated_at" | "submitted_at"
>;

interface MeResponse {
  serverNow: string;
  user: { id: string; email: string | null; name: string | null };
  profile: Profile | null;
  payments: MiniPayment[];
  isAdmin: boolean;
}

interface ProfileContextValue {
  loading: boolean;
  offline: boolean;
  user: MeResponse["user"] | null;
  profile: Profile | null;
  payments: MiniPayment[];
  pendingPayment: MiniPayment | null;
  isAdmin: boolean;
  /** serverNow - deviceNow at fetch time; countdowns use server time, not the device clock. */
  skewMs: number;
  plan: PlanStatus;
  isPro: boolean;
  refresh: () => Promise<void>;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);
export const PROFILE_CACHE_KEY = "vastrai:me";
const CACHE_KEY = PROFILE_CACHE_KEY;

export function ProfileProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [skewMs, setSkewMs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const statusesRef = useRef<Map<string, string>>(new Map());

  const refresh = useCallback(async () => {
    try {
      const t0 = Date.now();
      const res = await fetch("/api/me", { cache: "no-store" });
      if (res.status === 401) {
        window.location.href = "/?login=1";
        return;
      }
      if (!res.ok) throw new Error(`me ${res.status}`);
      const data = (await res.json()) as MeResponse;
      const rtt = Date.now() - t0;
      setSkewMs(new Date(data.serverNow).getTime() + rtt / 2 - Date.now());
      setMe(data);
      setOffline(false);
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    } catch {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) setMe(JSON.parse(cached) as MeResponse);
      setOffline(!navigator.onLine);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Show the last known profile instantly (top bar, badges) while the fresh copy loads.
    // Credits and Pro status are always re-checked by the server before anything is spent.
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        setMe(JSON.parse(cached) as MeResponse);
        setLoading(false);
      }
    } catch {
      /* ignore a corrupt cache */
    }
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
    };
  }, [refresh]);

  // Toast when a reviewed payment changes status.
  useEffect(() => {
    if (!me) return;
    const prev = statusesRef.current;
    for (const p of me.payments) {
      const before = prev.get(p.order_id);
      if (before === "pending" && p.status === "paid") toast.success("Payment approved! Pro is active. 🎉");
      if (before === "pending" && p.status === "rejected")
        toast.error(`Payment rejected: ${p.reject_reason ?? "could not verify"}`);
      prev.set(p.order_id, p.status);
    }
  }, [me]);

  // Realtime: listen to the user's own payments rows (RLS-filtered).
  const userId = me?.user.id;
  useEffect(() => {
    if (!userId) return;
    const supabase = getSupabaseBrowser();
    const channel = supabase
      .channel(`payments-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "payments", filter: `user_id=eq.${userId}` },
        () => void refresh()
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, refresh]);

  const value = useMemo<ProfileContextValue>(() => {
    const profile = me?.profile ?? null;
    const plan = profile ? effectivePlan(profile, skewMs) : "expired";
    const pendingPayment = me?.payments.find((p) => p.status === "pending" && p.utr) ?? null;
    return {
      loading,
      offline,
      user: me?.user ?? null,
      profile,
      payments: me?.payments ?? [],
      pendingPayment,
      isAdmin: me?.isAdmin ?? false,
      skewMs,
      plan,
      isPro: plan === "active_pro",
      refresh,
    };
  }, [me, loading, offline, skewMs, refresh]);

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error("useProfile must be used inside ProfileProvider");
  return ctx;
}
