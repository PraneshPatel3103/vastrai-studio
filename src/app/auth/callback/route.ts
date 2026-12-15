import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServer } from "@/lib/supabase/server";

/** OAuth (Google) PKCE callback: exchanges the code for a session cookie. */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextParam = url.searchParams.get("next") ?? "/studio";
  // Only allow same-site relative redirects.
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/studio";
  const fail = (reason: string) => {
    console.error("[auth/callback]", reason);
    return NextResponse.redirect(new URL(`/?auth_error=${encodeURIComponent(reason)}`, url.origin));
  };

  // Google/Supabase report problems as ?error=…&error_description=…
  const oauthError = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  if (oauthError) return fail(oauthError);
  if (!code) return fail("missing code");

  const supabase = await getSupabaseServer();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return fail(error.message);
  return NextResponse.redirect(new URL(next, url.origin));
}
