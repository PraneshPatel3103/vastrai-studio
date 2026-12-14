/* VastrAI Studio service worker — app shell + studio assets + bg-removal model for offline Instant Studio. */
const VERSION = "v1";
const SHELL = `vastrai-shell-${VERSION}`;
const ASSETS = `vastrai-assets-${VERSION}`;
const MODEL = `vastrai-bgmodel-1.4.5`; // tied to @imgly/background-removal-data version
const PAGES = `vastrai-pages-${VERSION}`;

const PRECACHE = [
  "/manifest.json",
  "/favicon.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/studios/studios.json",
  "/studios/ivory-seamless.svg",
  "/studios/warm-beige.svg",
  "/studios/charcoal-velvet.svg",
  "/studios/royal-maroon.svg",
  "/studios/soft-blush.svg",
  "/studios/emerald-silk.svg",
  "/frames/frames.json",
  "/frames/none.svg",
  "/frames/gold-classic.svg",
  "/frames/minimal-line.svg",
  "/frames/festive-corners.svg",
  "/frames/double-emerald.svg",
  "/mannequins/mannequins.json",
  "/mannequins/dress-form.svg",
  "/mannequins/hanger.svg",
  "/models/models.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([SHELL, ASSETS, MODEL, PAGES]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("vastrai-") && !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// The studio can ask us to download the whole model for offline use.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "PRECACHE_BG_MODEL") {
    event.waitUntil(
      fetch("/bg-removal/manifest.json")
        .then((r) => r.json())
        .then((m) => caches.open(MODEL).then((c) => Promise.all(m.files.map((f) => c.match(f).then((hit) => hit || c.add(f))))))
        .catch(() => undefined)
    );
  }
});

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type !== "opaque") cache.put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const network = fetch(request)
    .then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(() => hit);
  return hit || network;
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(request);
    // Only cache real pages, never auth redirects.
    if (res.ok && !res.redirected) cache.put(request, res.clone());
    return res;
  } catch {
    const hit = (await cache.match(request)) || (await cache.match("/studio"));
    if (hit) return hit;
    return new Response(
      '<!doctype html><meta name=viewport content="width=device-width"><body style="background:#09090B;color:#fafafa;font-family:sans-serif;padding:24px"><h2 style="color:#D4AF37">You are offline</h2><p>Open VastrAI Studio once while online, then Instant Studio works offline.</p></body>',
      { headers: { "content-type": "text/html; charset=utf-8" } }
    );
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase, HF, Cashfree: always network
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  if (url.pathname.startsWith("/bg-removal/")) {
    event.respondWith(cacheFirst(request, MODEL));
    return;
  }
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request, ASSETS));
    return;
  }
  if (/^\/(studios|frames|mannequins|models|icons)\//.test(url.pathname) || url.pathname === "/manifest.json") {
    event.respondWith(staleWhileRevalidate(request, SHELL));
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
  }
});
