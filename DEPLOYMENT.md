# VastrAI Studio — Deployment checklist

Everything here runs on free tiers that allow commercial use: **Cloudflare Workers Free**,
**Supabase Free**, **Hugging Face** (ZeroGPU quota of your own account). Do the steps in order.

> Never paste secrets into chat, GitHub issues or screenshots. Secrets go only into
> `.env.local` on your own computer and into Cloudflare with `wrangler secret put`.

---

## 0. Prerequisites (your Mac)
- Node.js 20 or 22 (`node -v`), Git.
- `git clone https://github.com/PraneshPatel3103/vastrai-studio && cd vastrai-studio`
- `npm install` — this also copies the background-removal model into `public/bg-removal/`.
- `cp .env.example .env.local` and fill it in as you go through the steps below.

## 1. Business details
`src/config/business.ts` already holds Pranesh Patel, +91 90990 48263 and Surat, Gujarat.
Set `NEXT_PUBLIC_SUPPORT_EMAIL` in `.env.local` to the public support email (it is shown on
`/contact` and the legal pages, which payment gateways check, and kept out of git).

## 2. Supabase (project `kcijuerlqpldffznmics`, Mumbai)
1. **Extensions** → Dashboard → Database → Extensions → enable `pg_cron` and `pg_net`.
2. **Schema** → SQL Editor → New query → paste all of `supabase/schema.sql` → Run.
   It creates tables, RLS, the locked-down functions, both private buckets
   (`catalog`, `payments`), storage policies, Realtime on `payments` and the cron jobs.
3. **Cron config** → generate a secret (`openssl rand -hex 32`), then run in SQL Editor:
   ```sql
   insert into public.app_config (key, value) values
     ('site_url', 'https://YOUR-DOMAIN'),
     ('cron_secret', 'THE_SECRET')
   on conflict (key) do update set value = excluded.value;
   ```
   Use the same value for `CRON_SECRET` in Cloudflare (step 4).
4. **API keys** → Project Settings → API: copy URL + `anon` key into `.env.local`
   (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`). Keep the
   `service_role` key for step 4 only.
5. **Google OAuth**
   - Google Cloud Console → APIs & Services → OAuth consent screen (External, app name
     "VastrAI Studio", your support email, add `/privacy-policy` and `/terms` URLs).
   - Credentials → Create OAuth client ID → Web application. Authorised redirect URI:
     `https://kcijuerlqpldffznmics.supabase.co/auth/v1/callback`.
   - Supabase → Authentication → Providers → Google → paste Client ID + Secret → Enable.
   - Supabase → Authentication → URL Configuration: Site URL = `https://YOUR-DOMAIN`;
     Redirect URLs: `https://YOUR-DOMAIN/auth/callback`, `http://localhost:3000/auth/callback`,
     and your `*.workers.dev` URL + `/auth/callback`.
6. Verify: Table Editor shows `profiles`, `generations`, `payments`, `daily_usage`;
   Storage shows two **private** buckets; `select * from cron.job;` lists 3 jobs.

## 3. Hugging Face (AI Model Try-On)
- Create a token at https://huggingface.co/settings/tokens (fine-grained, "Make calls to
  Inference Providers" + read). It goes into `HF_TOKEN`.
- **Now:** `HF_SPACE_ID=fashn-ai/fashn-vton-1.5` (FASHN's official Space) and
  `HF_SPACE_ENDPOINT=try_on`. ZeroGPU time is charged to the account that owns `HF_TOKEN`,
  so the app never rotates across other people's Spaces. Free accounts get a small daily GPU
  quota; with HF as the only provider, lower `AI_DAILY_GLOBAL_CAP` to about 15.
- **Later (own Space):** open the Space → ⋮ → *Duplicate this Space* → choose ZeroGPU
  hardware (needs HF PRO) → set `HF_SPACE_ID=your-username/fashn-vton-1.5`.
- **Finding the endpoint name:** open the Space → footer *Use via API* (or
  `https://<owner>-<space>.hf.space/gradio_api/info`). The try-on endpoint is `/try_on` with
  `person_image, garment_image, category, garment_photo_type, num_timesteps, guidance_scale,
  seed, segmentation_free`. The code maps these by name, so set `HF_SPACE_ENDPOINT` only if
  the name changes.
- **Model photos:** AI try-on stays disabled until you add real model photos with signed
  releases to `public/models/` (see `public/models/README.md`).

## 3a. Cloudflare Workers AI try-on (default, free)
`TRYON_PROVIDER=cf` (set in `wrangler.toml`) sends try-ons to
`@cf/black-forest-labs/flux-2-klein-4b` (Apache-2.0) through the `[ai]` binding, with the HF
Space as fallback. No account or secret beyond Cloudflare itself: `wrangler deploy` attaches the
binding. The browser sends the preset model photo and the garment as under-512 px JPEG references
(the model's input limit) and gets back a 768×1024 portrait. The prompt keeps the face, pose,
background and lighting and swaps only the garment (`src/lib/cfTryOn.ts`).
- Free allocation is 10,000 neurons per day; `AI_DAILY_GLOBAL_CAP=50` keeps usage inside it.
  Check usage under Cloudflare dashboard → AI → Workers AI.
- When the free allocation is used up, Workers AI errors and the app falls back to HF, then refunds
  the credit and switches to Instant Studio.

## 3a-Pro. FASHN API for Pro users (paid, optional)
Active Pro users' try-ons go to the FASHN API (`tryon-v1.6`, `src/lib/fashnApi.ts`) first; trial
users never do. FASHN costs $0.075 per image, sold in 100-credit top-ups (minimum $7.50) that
expire 12 months after purchase.
1. Sign up at https://app.fashn.ai, buy credits at https://app.fashn.ai/billing (FASHN API tab),
   and create a key at https://app.fashn.ai/api.
2. `npx wrangler secret put FASHN_API_KEY` and paste the key. Never commit it.
3. Optional: `FASHN_MIN_CREDITS` (default 3). Below this balance Pro users get the free model.
4. Optional: `FASHN_ALERT_CREDITS` (default 30). At or below this balance, or when the balance can't
   cover the images current Pro users can still make, `/admin/payments` shows a top-up warning
   (and a toast after each approval) with how many credits to buy. For hands-off refills, turn on
   auto top-up in FASHN billing (threshold about 30% of the purchase amount).

If the key is missing, the balance is low, or FASHN errors or takes over 40 s, the request quietly
continues with the free model above, so Pro users never see a FASHN error. `/admin/payments` shows
Pro users, the images they can still make, the FASHN balance, and Buy credits / Usage buttons.

## 3b. Modal GPU try-on (optional, free monthly credits)
`TRYON_PROVIDER=modal` (set in `wrangler.toml`) sends try-ons to your own FASHN VTON v1.5
endpoint on Modal first, and falls back to the HF Space if Modal fails fast.
1. Create a free account at https://modal.com (Starter plan includes monthly credits).
2. On the Mac, from the repo root:
   ```bash
   pip install modal
   modal setup                                   # opens the browser to log in
   modal secret create vastrai-tryon TRYON_SECRET=$(openssl rand -hex 32)
   modal secret list                             # confirm it exists
   modal deploy modal/modal_app.py               # first build ~10 min (bakes ~2.3 GB weights)
   ```
   Copy the printed URL ending in `-tryon-generate.modal.run`.
3. Cloudflare secrets (MODAL_SECRET must equal the TRYON_SECRET you created; to see it again,
   create a new one with `modal secret create vastrai-tryon TRYON_SECRET=... --force` and redeploy Modal):
   ```bash
   npx wrangler secret put MODAL_ENDPOINT_URL
   npx wrangler secret put MODAL_SECRET
   ```
4. Cost control: one L4 GPU at most (`max_containers=1`), scale-to-zero after 2 minutes idle,
   30 sampling steps, and the global daily cap (`AI_DAILY_GLOBAL_CAP`) still applies. The first
   try-on after idle includes a cold start (~30–60 s); the 90 s budget covers it.
5. Test: `curl -s -o /dev/null -w "%{http_code}\n" -X POST <URL>` should print `401` (auth works).

## 4. Cloudflare Workers
1. Sign up at https://dash.cloudflare.com (Free plan) and run `npx wrangler login`.
2. Set `NEXT_PUBLIC_*` values in `.env.local` (they are baked in at build time), including
   `NEXT_PUBLIC_SITE_URL=https://YOUR-DOMAIN` and
   `NEXT_PUBLIC_SOURCE_REPO_URL=https://github.com/PraneshPatel3103/vastrai-studio`.
3. Secrets (each command prompts for the value):
   ```bash
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   npx wrangler secret put HF_TOKEN
   npx wrangler secret put IP_HASH_SALT        # openssl rand -hex 32
   npx wrangler secret put CRON_SECRET         # same as app_config.cron_secret
   npx wrangler secret put ADMIN_EMAILS        # your Google email(s), comma-separated
   npx wrangler secret put CASHFREE_APP_ID     # any placeholder until Cashfree is live
   npx wrangler secret put CASHFREE_SECRET_KEY # any placeholder until Cashfree is live
   ```
   Non-secret vars (`AI_DAILY_GLOBAL_CAP`, `CASHFREE_ENV`, `HF_SPACE_ID`,
   `HF_SPACE_ENDPOINT`) live in `wrangler.toml` under `[vars]`.
4. Deploy: `npm run deploy`. You get `https://vastrai-studio.<you>.workers.dev`.
5. **Custom domain:** add your domain to Cloudflare (change nameservers at your registrar),
   then uncomment `routes = [{ pattern = "app.yourdomain.in", custom_domain = true }]` in
   `wrangler.toml` and run `npm run deploy` again. Update `NEXT_PUBLIC_SITE_URL`, Supabase
   Site URL / Redirect URLs and `app_config.site_url` to the new domain.
6. **Limits to know:** Workers Free allows 100k requests/day and 10 ms CPU per request. The
   API routes are I/O-bound (waiting on Supabase/HF doesn't count as CPU). If logs show
   "exceeded CPU time limit", the Workers Paid plan ($5/month) raises it to 30 s.

## 5. UPI QR + deep link
1. In your bank / BHIM / GPay Business app, open *Receive money* → *My QR* and download the
   QR for your **personal savings account** UPI ID.
2. Done: `public/upi-qr.png` holds your Google Pay QR for `patelpranesh95-5@okaxis`. Replace it if your UPI ID changes.
3. `.env.example` already has `NEXT_PUBLIC_UPI_ID=patelpranesh95-5@okaxis`,
   `NEXT_PUBLIC_UPI_PAYEE_NAME=Pranesh Patel` and `NEXT_PUBLIC_WHATSAPP_NUMBER=919099048263`;
   copy them into `.env.local`, then rebuild + deploy.
4. **Test on Android:** open `/pro` in Chrome → *Pay ₹799 with UPI app* → the chooser should
   list GPay/PhonePe/Paytm with ₹799.00 and the `VASTR-…` note prefilled. Pay ₹799 to
   yourself from another account (or cancel at the PIN screen to just check the prefill).
5. **Test on iPhone:** Safari → `/pro` → the button opens the default UPI app. If nothing
   opens, use *Show QR code* and scan with another phone, or the static QR.
6. Note: some apps limit `upi://` payments to personal UPI IDs to ₹2,000; ₹799 is under that.

## 6. Approve a test payment
1. Sign in with a second Google account, finish onboarding, go to `/pro`, pay (or note a
   real 12-digit UTR from any past UPI payment for a dry run), submit the UTR + screenshot.
2. The top bar shows *Payment under review*.
3. Sign in with your admin email → `/admin/payments` → Pending tab shows the row with
   email, shop, phone, amount, ref, UTR and screenshot.
4. Check your bank app for the ₹799.00 credit with that UTR → **Approve**. The user's banner
   flips to approved in real time, the watermark disappears, credits rise by 40.
5. Try **Reject** on another test row with a reason, and confirm the user sees it.

## 7. Later: Cashfree (Rail 2, built but off)
1. Sign up at https://merchant.cashfree.com as an **Individual / Unregistered** business
   (PAN + savings account). Submit the website URL; your `/terms`, `/privacy-policy`,
   `/refund-policy`, `/contact` and landing-page pricing must be live with real details.
2. **Sandbox first:** Developers → API Keys (Test) → set `CASHFREE_APP_ID`,
   `CASHFREE_SECRET_KEY` secrets, keep `CASHFREE_ENV=sandbox` and
   `NEXT_PUBLIC_CASHFREE_MODE=sandbox`, set `NEXT_PUBLIC_ENABLE_CASHFREE=true`, deploy.
3. Webhook: Developers → Webhooks → add `https://YOUR-DOMAIN/api/pay/cashfree/webhook`
   (Payment events, latest version). Use the dashboard's *Test* button: our endpoint
   returns 401 for bad signatures and 200 for valid ones.
4. Pay with Cashfree's sandbox test UPI / card on `/pro`; you return to `/pro?order_id=…`
   and Pro activates (both the return-URL check and the webhook call `activate_pro_pass`,
   which is idempotent).
5. **Production:** after account activation, put the production keys in the secrets, set
   `CASHFREE_ENV=production` in `wrangler.toml` and `NEXT_PUBLIC_CASHFREE_MODE=production`
   in `.env.local`, update the webhook to production, deploy.
6. To turn it off again, set `NEXT_PUBLIC_ENABLE_CASHFREE=false` and redeploy; UPI QR keeps
   working.

## 8. Ongoing
- Keep the repo public and the footer *Source code* link working (AGPL-3.0 requirement).
- Free storage stays small: exports are ~150–300 KB WebP, thumbnails ~15 KB, and cleanups
  run hourly. Check Supabase → Reports for usage.
- `daily_usage` shows AI usage per IST day; raise `AI_DAILY_GLOBAL_CAP` in `wrangler.toml`
  only if your HF quota allows.
