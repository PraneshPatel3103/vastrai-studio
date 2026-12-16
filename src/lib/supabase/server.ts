import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * Server Supabase client bound to the request's auth cookies (anon key + RLS).
 * Use in Server Components, Route Handlers and Server Actions.
 */
export async function getSupabaseServer(): Promise<SupabaseClient> {
  const cookieStore = await cookies();
  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component: cookies are read-only there.
          // The middleware refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}

/** Returns the verified user (validated with Supabase Auth, not just the cookie). */
export async function getUser(): Promise<User | null> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user ?? null;
}

/**
 * Fast "is someone signed in?" check for UI only (e.g. which button to show).
 * Verifies the JWT locally with the cached signing keys instead of calling Supabase Auth.
 * Never use this to authorize data access: use getUser() for that.
 */
export async function getSignedInUserId(): Promise<string | null> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase.auth.getClaims();
  if (error) return null;
  return typeof data?.claims?.sub === "string" ? data.claims.sub : null;
}
