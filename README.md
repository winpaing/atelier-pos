# Atelier POS — Fashion Studio Management + POS

Standalone business POS for a clothing tailoring shop / fashion designer.
Separate from the portfolio site. Deployed on **Cloudflare Pages** (free,
commercial use allowed, unlimited bandwidth).

## Deploy (Cloudflare Pages)

1. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git
2. Select this repo (`winpaing/atelier-pos`), production branch `main`
3. Build command: *(none)* · Build output directory: `/` (repo root)
4. Deploy → site at `https://atelier-pos.pages.dev` (or chosen project name)

Every push to `main` auto-deploys.

## Database + Auth (Supabase, free tier)

- Project: **fashion-pos** — `https://tvmfszkhdcgvqlbwptuk.supabase.co`
  (Singapore, ap-southeast-1). Publishable key is in `supabase-sync.js`
  (public by design; Row Level Security is the security boundary).
- Schema: `supabase-schema.sql` (17 `pos_*` tables, RLS on all) — already run.
- One-time: run `bootstrap-rpc.sql` in Supabase SQL Editor (first shop/owner).
- Full steps: `SUPABASE-ACTIVATION.md`.

### Google sign-in

The app has a **Google sign-in button** (`signInWithOAuth`, provider
`google`, redirect back to the site origin). To enable it:

1. Google Cloud Console → create OAuth 2.0 Client ID (Web application).
   Authorized redirect URI:
   `https://tvmfszkhdcgvqlbwptuk.supabase.co/auth/v1/callback`
2. Supabase Dashboard → Authentication → Providers → Google → enable,
   paste Client ID + Client Secret.
3. Supabase Dashboard → Authentication → URL Configuration:
   - Site URL: `https://atelier-pos.pages.dev`
   - Redirect URLs: add `https://atelier-pos.pages.dev/**`
     (and the old `https://winpaing.pages.dev/pos-fashion/` while migrating)
4. First Google login → app shows ဆိုင် Setup → creates shop + owner profile.

Email/password sign-in also works alongside Google.

## App

Login-required PWA (Google or email via Supabase Auth). After first login, cached session works offline; signed-in staff
core data syncs to Supabase (products, customers, measurements, orders,
sales, payments, refunds, stock, cash sessions, audit log).

Staff roles come from Supabase `pos_staff_profiles` (owner/tailor/cashier) — no PIN login.

Features: actionable dashboard, fast POS (keyboard shortcuts), payment
verification (PromptPay/bank), tax invoice, refunds/returns, cash drawer
reconciliation, audit log, fabric reservation, garment photos, costing,
kanban/list orders, reports, Burmese/Thai toggle, THB.

## Files

- `index.html` — app UI + logic
- `supabase-sync.js` — Supabase auth (email + Google) + sync layer
- `supabase-js.min.js` — vendored supabase-js (offline PWA)
- `manifest.json`, `sw.js` — PWA (root scope)
- `supabase-schema.sql`, `bootstrap-rpc.sql`, `SUPABASE-ACTIVATION.md`
