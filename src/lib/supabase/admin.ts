import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { publicEnv, serverEnv } from "@/lib/env";

/**
 * Service-role client. Bypasses RLS — use ONLY in API routes after the
 * caller has been authenticated and authorised. Never import from client code.
 * A fresh client per request keeps Workers isolates free of shared state.
 */
export function getSupabaseAdmin(): SupabaseClient {
  return createClient(publicEnv.supabaseUrl, serverEnv.serviceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { "x-client-info": "vastrai-studio-server" } },
  });
}
