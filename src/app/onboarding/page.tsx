import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSupabaseServer, getUser } from "@/lib/supabase/server";
import { OnboardingForm } from "./OnboardingForm";

export const metadata: Metadata = { title: "Set up your shop" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const user = await getUser();
  if (!user) redirect("/?login=1&next=/onboarding");
  const supabase = await getSupabaseServer();
  const { data } = await supabase.from("profiles").select("id").eq("id", user.id).maybeSingle();
  if (data) redirect("/studio");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <OnboardingForm email={user.email ?? ""} defaultName={(user.user_metadata?.full_name as string | undefined) ?? ""} />
    </main>
  );
}
