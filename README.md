# Maykar Professional Painting — website + admin panel

Next.js (App Router) site for Maykar Professional Painting LLC
(Charlottesville, VA): public pages in English, real before/after project
photos, and an admin panel in Spanish that the owner runs without a
developer.

Live: https://maykarpainting.vercel.app

## How customers reach the business

- **Free estimates are requested by text message.** Every estimate button
  opens the visitor's own texting app addressed to the owner's number,
  prefilled with "Hi! I'd like a free estimate for my project." No AI and no
  calculated prices (see `lib/sms.js`).
- **Call Now / Text Us** buttons use the phone numbers from the admin panel.
- **Contact form**: saves the request in Supabase (visible in `/admin/leads`)
  and emails the owner through Resend.

## Stack

| Piece | Service | Notes |
|---|---|---|
| Hosting | Vercel (project `michael-construction`) | Deploys automatically on every push to `master` |
| Database + photo storage | Supabase (free plan) | Tables in `supabase/schema.sql`; portfolio photos in the public `portfolio-photos` bucket |
| Email | Resend | Sender is `onboarding@resend.dev` until a custom domain is verified (`lib/notify.js`) |

**Keeping Supabase awake:** the free plan pauses a project after about a
week without activity. A daily Vercel cron (`vercel.json`) calls
`/api/keepalive`, which runs a tiny query. If Supabase is ever unreachable
anyway, the public pages fall back to the content in `data/` instead of
returning an error (`lib/db.js`).

## Run locally

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

Public site at `http://localhost:3000`, admin at `http://localhost:3000/admin`.

## Environment variables (Vercel → Settings → Environment Variables)

| Variable | Required | Purpose |
|---|---|---|
| `ADMIN_PASSWORD` | Yes | Admin panel password. The app refuses to start the admin without it in production |
| `SESSION_SECRET` | Yes | Long random string used to sign admin sessions (they expire after 7 days) |
| `SUPABASE_URL` | Yes | Supabase → Project Settings → API |
| `SUPABASE_SECRET_KEY` | Yes | Server-only secret key. Never expose it with a `NEXT_PUBLIC_` prefix |
| `RESEND_API_KEY` | For email | Without it, lead emails are only logged to the server console |
| `RESEND_FROM_EMAIL` | After domain purchase | Sender address on the verified domain (e.g. `no-reply@yourdomain.com`). Defaults to Resend's test sender `onboarding@resend.dev`, which only delivers to the Resend account's own email |
| `NEXT_PUBLIC_SITE_URL` | Optional | Public URL used in SEO metadata and email links. Defaults to `https://maykarpainting.vercel.app` — **set it to the custom domain once connected** |
| `CRON_SECRET` | Recommended | Random string. When set, `/api/keepalive` only answers the Vercel cron (Vercel sends it automatically) |

## Admin panel (`/admin`)

Leads, site texts and contact details (including the business address),
services, FAQ, testimonials (visitor reviews stay hidden until approved) and
portfolio (before/after photo uploads, JPG/PNG/WEBP/HEIC up to 8 MB).
Deleting a portfolio project also deletes its photos from storage.

## Brand assets

- `public/brand/maykar-logo.webp` / `.png` — the client's logo (house, painter on
  the ladder, MK paint-splash emblem, wordmark), cropped without the contact
  rows and with edges faded to white. Meant for **white backgrounds**.
- `public/brand/og-image.jpg` — 1200×630 link preview (WhatsApp, Facebook, iMessage).
- `components/LogoMark.js` — vector **MK monogram** (navy/white letters + orange
  brush stroke) used in the header and footer. `app/icon.svg` and
  `app/apple-icon.png` are the favicon / iPhone icon built from the same drawing.
- `components/IntroLoader.js` — welcome animation: a paint roller sweeps left to
  right and "paints" the logo. Shown once per tab, skipped with a tap, disabled
  for `prefers-reduced-motion` and in `/admin`.

## Security checklist when connecting the custom domain

1. Vercel → Domains: add the domain, redirect `www` ↔ apex, wait for the HTTPS
   certificate (Vercel issues it automatically; HSTS is already sent).
2. Vercel → Environment Variables: set `NEXT_PUBLIC_SITE_URL` to the new
   `https://…` URL, then redeploy.
3. Resend → Domains: verify the domain (SPF + DKIM, add a DMARC record), then set
   `RESEND_FROM_EMAIL`. Until then customer confirmation emails cannot be delivered.
4. `ADMIN_PASSWORD`: use 16+ random characters (a password manager). `SESSION_SECRET`:
   32+ random characters. Rotating `SESSION_SECRET` logs every admin session out.
5. Set `CRON_SECRET` (any long random string).
6. Supabase → SQL Editor: run `supabase/rate-limit.sql` once (shared rate limiter).
7. Supabase → Storage → `portfolio-photos`: set an 8 MB file-size limit and allow only
   JPG/PNG/WEBP/HEIC. Keep `SUPABASE_SECRET_KEY` server-only (never `NEXT_PUBLIC_`).
8. Supabase free plan has no backups: export the `leads` table periodically.
9. If a new third-party service is added (analytics, chat, another map…), allow it in
   the Content-Security-Policy in `next.config.js` or the browser will block it.

### Abuse protection

- **Shared rate limiter** (`lib/rateLimit.js`): counts attempts in Supabase so every
  serverless instance shares one counter (login 8 / 5 min per IP, contact form 5 / min per
  IP plus 60 / 10 min for the whole site, reviews 5 / min per IP). **One-time setup:** run
  `supabase/rate-limit.sql` in Supabase → SQL Editor. Until it is run, the site falls back to
  an in-memory counter (works, but each instance counts separately) and logs
  `contador compartido no disponible`. IPs are stored only as a hash.
- **Duplicates / mail abuse:** the exact same request (same phone + same message) within
  10 minutes is saved once; a customer email gets at most one confirmation per hour; new
  public reviews stop being accepted while 40+ are waiting for approval.
- **Admin sessions are revocable:** pressing "Salir" bumps a session epoch stored in the
  `config` row (`sessionEpoch`, never exposed publicly), which invalidates every session,
  including a copied cookie. Changing `ADMIN_PASSWORD` or `SESSION_SECRET` in Vercel also
  logs everyone out.
- **No email SDK:** `lib/mail.js` calls Resend's REST API directly (10 s timeout), so there is
  no `resend` package to keep patched. `npm audit` reports 0 vulnerabilities.

## Photos

`public/work/` holds 12 real before/after project pairs used across the
site. License plates, house numbers and other third-party details are
blurred, and all metadata (including GPS) is stripped. The same photos are
also loaded into the portfolio through the admin panel, where the owner can
edit or remove them.

## Structure

```
app/            public pages, admin pages and API routes (App Router)
components/     shared UI
lib/            db.js (Supabase + fallback), auth.js, notify.js, sms.js,
                rateLimit.js, validate.js
data/           fallback content shown if Supabase is unreachable
public/work/    real project photos
supabase/       database schema
```

## Notes

- Security headers (no framing, nosniff, referrer and permissions policies)
  are set in `next.config.js`. Old Spanish routes and the removed `/estimate`
  page redirect to their current equivalents there too.
- Rate limiting (`lib/rateLimit.js`) is shared through Supabase once
  `supabase/rate-limit.sql` has been run (see "Abuse protection" above).
- Admin copy is in Spanish (the owner's working language); all public copy is
  in English for the US market.
