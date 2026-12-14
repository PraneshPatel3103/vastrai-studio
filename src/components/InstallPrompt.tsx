"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "vastrai:install-dismissed";

/** Android: native install prompt. iOS Safari: "Add to Home Screen" hint. */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIos, setShowIos] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    if (Date.now() - dismissedAt < 7 * 24 * 3600 * 1000) return;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setHidden(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);

    const ua = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && "ontouchend" in document);
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    if (isIos && isSafari) {
      setShowIos(true);
      setHidden(false);
    }
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (hidden) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setHidden(true);
  };

  return (
    <div className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md rounded-2xl border border-gold/40 bg-card p-3 shadow-2xl">
      <div className="flex items-start gap-3">
        <div className="flex-1 text-sm">
          <p className="font-semibold text-gold">Install VastrAI Studio</p>
          {showIos && !deferred ? (
            <p className="mt-1 text-zinc-300">
              Tap <Share className="inline h-4 w-4" /> <b>Share</b>, then <b>Add to Home Screen</b> for a full-screen app that works offline.
            </p>
          ) : (
            <p className="mt-1 text-zinc-300">Add it to your home screen — opens instantly and works offline for Instant Studio.</p>
          )}
        </div>
        <button onClick={dismiss} className="btn-ghost !min-w-tap !px-2" aria-label="Dismiss">
          <X className="h-4 w-4" />
        </button>
      </div>
      {deferred && (
        <button
          className="btn-gold mt-3 w-full"
          onClick={async () => {
            await deferred.prompt();
            await deferred.userChoice;
            setDeferred(null);
            setHidden(true);
          }}
        >
          <Download className="h-4 w-4" /> Install app
        </button>
      )}
    </div>
  );
}
