"use client";

import { useEffect, useState } from "react";

/**
 * The landing page is pre-rendered once at build time (no server work per visit), so the
 * signed-in / signed-out bits are decided here in the browser from the Supabase session
 * cookie. This only picks which button to show; every protected page and API still
 * verifies the session on the server.
 */
function hasSessionCookie(): boolean {
  return /(?:^|;\s*)sb-[^=]+-auth-token(?:\.0)?=/.test(document.cookie);
}

function useSignedIn(): boolean | null {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => setSignedIn(hasSessionCookie()), []);
  return signedIn;
}

/** Renders children only once we know the visitor has a session. */
export function SignedIn({ children }: { children: React.ReactNode }) {
  return useSignedIn() ? <>{children}</> : null;
}

/** Renders children for signed-out visitors (and in the pre-rendered HTML). */
export function SignedOut({ children }: { children: React.ReactNode }) {
  return useSignedIn() ? null : <>{children}</>;
}

/**
 * Handles the query-string cases the server used to: finishing an OAuth login that
 * landed on "/" and showing the "please sign in" / sign-in error banners.
 */
export function LandingNotices() {
  const [notice, setNotice] = useState<{ login: boolean; authError: string | null }>({ login: false, authError: null });

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const code = sp.get("code");
    if (code) {
      const next = sp.get("next") ?? "/studio";
      window.location.replace(`/auth/callback?code=${encodeURIComponent(code)}&next=${encodeURIComponent(next)}`);
      return;
    }
    const err = sp.get("error_description") ?? sp.get("error");
    if (err) {
      window.location.replace(`/?auth_error=${encodeURIComponent(err.slice(0, 120))}`);
      return;
    }
    setNotice({ login: !!sp.get("login") && !hasSessionCookie(), authError: sp.get("auth_error") });
  }, []);

  return (
    <>
      {notice.login && (
        <div className="mx-auto mt-4 max-w-5xl px-4">
          <p className="rounded-xl border border-gold/40 bg-gold/10 p-3 text-sm text-gold">Please sign in with Google to continue.</p>
        </div>
      )}
      {notice.authError && (
        <div className="mx-auto mt-4 max-w-5xl px-4">
          <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
            Sign-in didn&apos;t complete. Please try again
            {notice.authError !== "1" ? ` (${notice.authError.slice(0, 120)})` : ""}.
          </p>
        </div>
      )}
    </>
  );
}
