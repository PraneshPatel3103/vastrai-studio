import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/auth";
import { AdminPayments } from "./AdminPayments";

export const metadata: Metadata = { title: "Admin · Payments", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminPaymentsPage() {
  const user = await getUser();
  if (!user) redirect("/?login=1&next=/admin/payments");
  // Server-side check against ADMIN_EMAILS; non-admins get a 404 (don't reveal the page).
  if (!isAdminEmail(user.email)) notFound();
  return <AdminPayments adminEmail={user.email ?? ""} />;
}
