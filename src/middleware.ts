import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

const PROTECTED = ["/studio", "/history", "/pro", "/admin", "/onboarding"];

export async function middleware(request: NextRequest) {
  const { response, user, supabase } = await updateSession(request);
  const path = request.nextUrl.pathname;
  const isProtected = PROTECTED.some((p) => path === p || path.startsWith(`${p}/`));
  if (!isProtected) return response;

  if (!user) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = `?login=1&next=${encodeURIComponent(path)}`;
    return NextResponse.redirect(url);
  }

  // Signed in but no profile yet → onboarding (RLS lets users read their own row).
  if (!path.startsWith("/onboarding") && !path.startsWith("/admin")) {
    const { data } = await supabase.from("profiles").select("id").eq("id", user.id).maybeSingle();
    if (!data) {
      const url = request.nextUrl.clone();
      url.pathname = "/onboarding";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }
  return response;
}

export const config = {
  matcher: [
    // Skip static assets, the service worker, and API routes (they authenticate themselves).
    "/((?!api|_next/static|_next/image|bg-removal|studios|frames|models|icons|sw.js|manifest.json|favicon.ico|upi-qr.png|.*\\.(?:svg|png|jpg|jpeg|webp|gif|ico|wasm|json)$).*)",
  ],
};
