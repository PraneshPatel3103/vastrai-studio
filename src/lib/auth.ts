import "server-only";
import type { User } from "@supabase/supabase-js";
import { getUser } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env";
import { errorJson } from "@/lib/http";

type AuthResult = { user: User; error?: undefined } | { user?: undefined; error: Response };

export async function requireUser(): Promise<AuthResult> {
  const user = await getUser();
  if (!user) return { error: errorJson("Please sign in again.", 401) };
  return { user };
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return serverEnv.adminEmails().includes(email.toLowerCase());
}

export async function requireAdmin(): Promise<AuthResult> {
  const res = await requireUser();
  if (res.error) return res;
  if (!isAdminEmail(res.user.email)) return { error: errorJson("Not allowed.", 403) };
  return res;
}
