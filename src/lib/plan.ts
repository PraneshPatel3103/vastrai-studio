import type { PlanStatus, Profile } from "@/lib/types";

/**
 * Mirrors public.effective_plan() for UI purposes. The server is the source of
 * truth for anything that costs money (credits, cloud history).
 * `skewMs` = serverNow - deviceNow, so countdowns don't trust the device clock.
 */
export function effectivePlan(p: Pick<Profile, "pro_expires_at" | "trial_expires_at" | "credits_remaining">, skewMs = 0): PlanStatus {
  const now = Date.now() + skewMs;
  if (p.pro_expires_at && new Date(p.pro_expires_at).getTime() > now) return "active_pro";
  if (new Date(p.trial_expires_at).getTime() > now && p.credits_remaining > 0) return "trial";
  return "expired";
}

/** Trial window still open (Mode B unwatermarked? no — watermark applies to everyone but Pro). */
export function isTrialWindowOpen(p: Pick<Profile, "trial_expires_at">, skewMs = 0): boolean {
  return new Date(p.trial_expires_at).getTime() > Date.now() + skewMs;
}

export function formatCountdown(ms: number): string {
  if (ms <= 0) return "Trial ended";
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${m.toString().padStart(2, "0")}m left`;
}

export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

export function istDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}
