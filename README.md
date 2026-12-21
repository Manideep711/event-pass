# EventPass 🎟️

Ticketing for small Indian organisers — farmhouse NYE parties, cafés, college fests, workshops.
Premium dark design: near-black base, ivory type, champagne-gold accent, Instrument Serif + Geist (self-hosted).
Organiser creates an event → shares one link → buyers pay by UPI → QR passes on WhatsApp → staff scan at the gate.

**Stack:** vinext (Next.js App Router on Vite) · Cloudflare Workers · D1 · `cf` CLI with `cloudflare.config.ts`.
**D1 database:** `eventpass-db` (`ef972287-7858-4850-a1bc-a4936a758e9b`) — already created in your account with migrations 0001 and 0002 applied.

## What's in it

| Area | Where |
|---|---|
| Google login (organisers) | `app/api/auth/google/*`, `lib/auth.ts` (HMAC-signed cookie, 30 days) |
| Create/edit event, poster, tiers, sales open/close | `app/dashboard/*`, `app/api/events/*` |
| Public event page + ticket picker | `app/e/[slug]` |
| UPI payment → UTR → organiser verify (or auto-confirm) | `app/o/[token]`, `lib/payments/upi.ts` |
| Razorpay plug-in point | `lib/payments/razorpay.ts` (checklist inside), `app/api/payments/razorpay/webhook` |
| Tier-coloured passes + wallet stack | `components/Pass.tsx`, `app/o/[token]/Wallet.tsx`, `lib/passes.ts` (Gold · Ivory · Rose · Sage · Slate · Onyx) |
| One named QR per person | Booking sheet collects a name per head; Couple (admits 2) issues 2 QRs — `markPaid()` in `lib/orders.ts` |
| Event page + booking sheet | `app/e/[slug]/{page,BookingSheet,HeroActions}.tsx`, add-to-calendar at `/api/public/e/[slug]/ics` |
| UPI payment bottom sheet | `app/o/[token]/{page,PaymentPanel}.tsx` |
| Gate scanner (camera, offline mode) | `app/scan/[eventId]/Scanner.tsx`, `app/api/scan/*` |
| Live dashboard, guest search, CSV | `app/dashboard/e/[id]/EventManager.tsx`, `app/api/events/[id]/{stats,guests,export}` |

## How "no overselling" works
`tiers` has `CHECK (reserved <= quantity)`. An order's seat increments + order insert run in **one D1 batch (one transaction)**,
so if any tier would go over, the whole order rolls back. Tested: 30 simultaneous buyers for 5 seats → exactly 5 holds.
Holds last 15 min (`events.hold_minutes`), then seats are released automatically. Ticket issuing (`markPaid`) is idempotent,
and gate check-in is a single conditional `UPDATE … WHERE checked_in_at IS NULL`, so two gates scanning one QR → one "valid", one "already used".

## Offline gate scanning
The scanner downloads the guest list to the phone (refreshes every 30 s). If the network drops, it validates from that list,
queues check-ins, and syncs them when it's back online. Limits: a pass bought *after* the phone's last refresh shows "not in this
phone's guest list" until it reconnects, and two offline phones could each admit the same pass once (the server logs both; the dashboard shows the first).

## Run locally
```bash
npm install
npm run setup:local    # creates .dev.vars and the local database
npm run dev            # http://localhost:5173 → "Local dev login" on /login
npm run seed           # (second terminal) demo event, passes, check-ins + links to open
```
End-to-end test (creates an event, buys, confirms, scans via a fake webcam, re-scans, offline sync):
```bash
python3 scripts/make-test-photo.py ./shots   # test poster (or drop any poster.jpg there)
CHROME=/path/to/chrome npm run test:e2e     # needs ffmpeg
```

## Deploy (first time)
1. **Sign in:** `npx cf auth login` (use `--no-browser` over SSH).
2. **Google OAuth client:** Google Cloud Console → APIs & Services → Credentials → *Create OAuth client ID* → Web application.
   - Authorised redirect URI: `https://eventpass.<your-subdomain>.workers.dev/api/auth/google/callback`
     (add your custom domain's callback too if you attach one; `http://localhost:5173/api/auth/google/callback` for local testing).
   - OAuth consent screen: External, scopes `openid email profile`, then publish it.
3. **Secrets:** `cp .secrets.env.example .secrets.env` and fill in the Google ID/secret plus a fresh `SESSION_SECRET`.
4. **Database:** already migrated. For future schema changes add `migrations/0002_*.sql` and run `npm run db:migrate`.
5. **Ship:** `npm run deploy` → prints your `*.workers.dev` URL. Add that exact callback URL to Google if it differs.
6. Smoke test: log in with Google → create event → open sales → buy a ₹1 tier from your phone → confirm → scan.

Later deploys: just `npm run deploy`.

## Before a real event
- Prices are stored in paise; the UPI link amount is exact. Buyers must still type the UTR — that's the trade-off of zero-fee UPI.
  Switch an event to Razorpay once `lib/payments/razorpay.ts` is wired.
- Posters live in D1 (resized to ≤1200 px in the browser, ~150 KB). Move to R2 if you expect hundreds of events.
- Reset the scanner link (Share tab) if it's ever forwarded beyond your gate team.
- No rate limiting on the public order endpoint yet; add a Cloudflare WAF rate-limit rule on `/api/public/*` before big launches.
