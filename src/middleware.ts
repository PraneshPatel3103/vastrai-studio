import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

const PROTECTED = ["/studio", "/history", "/pro", "/admin", "/onboarding"];
/** Remembers (per user id) that the profile row exists, so we don't query it on every page load. */
const HAS_PROFILE_COOKIE = "vastrai_has_profile";

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const isProtected = PROTECTED.some((p) => path === p || path.startsWith(`${p}/`));
  const hasAuthCookie = request.cookies.getAll().some((c) => c.name.startsWith("sb-"));

  // Public pages for signed-out visitors: nothing to refresh, skip Supabase entirely.
  if (!isProtected && !hasAuthCookie) return NextResponse.next();

  const { response, userId, supabase } = await updateSession(request);
  if (!isProtected) return response();

  if (!userId) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = `?login=1&next=${encodeURIComponent(path)}`;
    return NextResponse.redirect(url);
  }

  // Signed in but no profile yet → onboarding (RLS lets users read their own row).
  if (!path.startsWith("/onboarding") && !path.startsWith("/admin")) {
    if (request.cookies.get(HAS_PROFILE_COOKIE)?.value === userId) return response();
    const { data } = await supabase.from("profiles").select("id").eq("id", userId).maybeSingle();
    if (!data) {
      const url = request.nextUrl.clone();
      url.pathname = "/onboarding";
      url.search = "";
      return NextResponse.redirect(url);
    }
    const res = response();
    res.cookies.set(HAS_PROFILE_COOKIE, userId, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return res;
  }
  return response();
}

export const config = {
  matcher: [
    // Skip static assets, the service worker, and API routes (they authenticate themselves).
    "/((?!api|_next/static|_next/image|bg-removal|studios|frames|models|mannequins|icons|sw.js|manifest.json|favicon.ico|favicon.png|upi-qr.png|.*\\.(?:svg|png|jpg|jpeg|webp|gif|ico|wasm|json|woff2?)$).*)",
  ],
};
