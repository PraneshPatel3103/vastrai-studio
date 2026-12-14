"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Store } from "lucide-react";
import { PHONE_REGEX } from "@/lib/payments/upiLink";
import { business } from "@/config/business";
import { publicEnv } from "@/lib/env";

export function OnboardingForm({ email, defaultName }: { email: string; defaultName: string }) {
  const router = useRouter();
  const [shopName, setShopName] = useState(defaultName ? `${defaultName.split(" ")[0]} Textiles` : "");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const phoneOk = PHONE_REGEX.test(phone);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (shopName.trim().length < 2) return toast.error("Enter your shop name.");
    if (!phoneOk) return toast.error("Enter a valid 10-digit mobile number starting with 6–9.");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/init-profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ shop_name: shopName, phone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not create your account");
      if (data.created && data.trialGranted) {
        toast.success(
          publicEnv.enableAiTryOn
            ? `Welcome! Your ${business.pricing.trialHours}-hour trial with ${business.pricing.trialCredits} AI credits has started.`
            : `Welcome! Your ${business.pricing.trialHours}-hour free trial has started.`
        );
      } else if (data.created) {
        toast.message(
          data.reason === "phone_used"
            ? "This mobile number already used a free trial. Instant Studio is still available."
            : "Free trials from this network are used up. Instant Studio is still available.",
          { duration: 8000 }
        );
      }
      router.replace("/studio");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="card space-y-5 p-6">
      <div>
        <Store className="h-8 w-8 text-gold" />
        <h1 className="mt-3 text-2xl font-bold">Set up your shop</h1>
        <p className="mt-1 text-sm text-zinc-400">Signed in as {email}. This appears on your catalog cards.</p>
      </div>
      <label className="block">
        <span className="label">Shop name</span>
        <input className="input" value={shopName} onChange={(e) => setShopName(e.target.value)} maxLength={80} autoComplete="organization" required />
      </label>
      <label className="block">
        <span className="label">Mobile number</span>
        <div className="flex items-center gap-2">
          <span className="flex min-h-tap items-center rounded-xl border border-line bg-ink px-3 text-zinc-400">+91</span>
          <input
            className="input"
            inputMode="numeric"
            autoComplete="tel-national"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
            placeholder="98XXXXXXXX"
            pattern="[6-9][0-9]{9}"
            required
          />
        </div>
        {phone.length === 10 && !phoneOk && <span className="mt-1 block text-xs text-red-400">Indian mobile numbers start with 6, 7, 8 or 9.</span>}
        <span className="mt-1 block text-xs text-zinc-500">One free trial per mobile number. We never share it.</span>
      </label>
      <button className="btn-gold w-full" disabled={loading || !phoneOk || shopName.trim().length < 2}>
        {loading && <Loader2 className="h-4 w-4 animate-spin" />} Start my free trial
      </button>
    </form>
  );
}
