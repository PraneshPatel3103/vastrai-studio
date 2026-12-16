# VastrAI Studio

Mobile-first PWA for Indian textile wholesalers, manufacturers and boutiques (Surat / Ahmedabad):
turn a raw hanger or shop-floor dress photo into a studio shot, an AI model try-on, a catalog card
and a 6-second WhatsApp Status reel.

- **Instant Studio (Mode B, default):** in-browser background removal (`@imgly/background-removal`,
  self-hosted model), studio backgrounds, stands, drag/pinch positioning, soft shadows. Unlimited, works offline.
- **AI Model Try-On (Mode A):** FASHN VTON v1.5 on a Hugging Face ZeroGPU Space via the Gradio queue API,
  with per-user credits, a global IST daily cap and automatic fallback to Mode B with a credit refund.
- **Catalog cards + reels:** shop name, design no., fabric, wholesale rate, sizes, frames, 9:16 / 4:5 / 1:1,
  MP4-first `MediaRecorder` reels, native share to WhatsApp.
- **Payments:** Pro 30-Day Pass ₹799, 40 AI credits (one-time) via direct UPI QR + UTR review (`/admin/payments`), with
  Cashfree PG built in behind `NEXT_PUBLIC_ENABLE_CASHFREE`.

## Stack
Next.js 15 App Router · TypeScript · Tailwind · Lucide · Supabase (Auth, Postgres, Storage, Realtime, pg_cron) ·
Cloudflare Workers via `@opennextjs/cloudflare` (Next 15.5+ is required by the current adapter).

## Develop
```bash
npm install            # also copies the bg-removal model into public/bg-removal
cp .env.example .env.local
npm run dev            # http://localhost:3000
npm run typecheck
npm run preview        # build + run on the Workers runtime locally
npm run deploy         # build + deploy to Cloudflare
```
Full setup: **[DEPLOYMENT.md](DEPLOYMENT.md)**. Database: `supabase/schema.sql`.

## Layout
```
src/app/                 pages (landing, onboarding, (app)/studio|history|pro, admin/payments, legal) + api/
src/components/          TopBar, ProfileProvider, studio editor, slider, install prompt
src/lib/                 compressImage, bgRemoval, catalogRender, reelExporter, watermark, historyDB,
                         hfSpace (Gradio client), payments/ (PaymentProvider: upi_manual, cashfree), supabase/
src/config/business.ts   legal/business details used by every page
public/                  manifest, sw.js, studios/, frames/, mannequins/, models/, ATTRIBUTION.md
supabase/schema.sql      tables, RLS, SECURITY DEFINER functions, buckets, cron
```

## Security model
- Users can only **read** their own rows (RLS). Every write goes through API routes with the service role
  or through `SECURITY DEFINER` functions that only `service_role` can execute.
- AI credits, the global cap and cloud history are enforced on the server. The watermark is a client-side
  soft gate (documented in `src/lib/watermark.ts`).

## Licence
**AGPL-3.0-only** (see `LICENSE`), required because `@imgly/background-removal` is AGPL-3.0. If you run a
modified version as a service you must offer its source to users — the footer links to
`NEXT_PUBLIC_SOURCE_REPO_URL`. Asset rights: `public/ATTRIBUTION.md`.
