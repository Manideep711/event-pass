# QA Project Context — EventPass

Generated following `qa-skills` (`qa-start` → `qa-project-context`) on 2026-12-22.

## Product
- **Name:** EventPass
- **Summary:** Ticketing app for small Indian organisers — event creation, public event page, UPI payment + UTR verification, named QR passes, and offline-capable gate scanning. (Source: `README.md`)
- **Type:** Full-stack web app (organiser dashboard + buyer checkout + staff gate scanner).
- **URLs:**
  - Local dev: `http://localhost:5173` (Source: `scripts/e2e.mjs`)
  - Production / staging: Unknown; not configured in repository.
- **Critical User Journeys:**
  1. Organiser logs in (Google OAuth in prod, `/api/auth/dev` locally on localhost with `DEV_LOGIN=1`).
  2. Organiser creates event, configures ticket tiers, uploads poster, opens sales.
  3. Buyer visits `/e/[slug]`, picks passes, enters buyer + per-head guest names, creates order (atomic seat hold in D1).
  4. Buyer pays via UPI intent link (`upi://pay?...`), submits 12-digit UTR at `/o/[token]`.
  5. Organiser verifies UTR and confirms/rejects payment (or `auto_confirm` issues tickets immediately).
  6. Buyer views named QR passes in wallet stack (`/o/[token]`, `/t/[code]`) and shares via WhatsApp link.
  7. Gate staff opens `/scan/[eventId]?k=<scan_key>`, scans QR via camera or manual entry, re-scan returns `used`, offline check-ins queue and sync back online.
  8. Organiser exports guest list CSV (`/api/events/[id]/export`).

## Tech Stack
- **Framework:** vinext `^1.4.9` (Next.js App Router on Vite `^8.4.4`), React `^19.3.1`, TypeScript `latest` (Source: `package.json`)
- **Backend / Runtime:** Cloudflare Workers via `@cloudflare/vite-plugin` `^2.2.0` and `@vinext/cloudflare` `^1.5.1` (Source: `package.json`)
- **Database:** Cloudflare D1 (`eventpass-db`, SQLite) with migrations `migrations/0001_init.sql` and `migrations/0002_guests_colours.sql` (Source: `README.md`, `migrations/`)
- **Key Libraries:** `qrcode` `^1.5.4`, `jsqr` `^1.4.0`, Tailwind CSS `latest` (Source: `package.json`)
- **Hosting / Deployment:** Cloudflare Workers via `cf` CLI `^1.2.0` (`npm run deploy`) (Source: `package.json`)

## Test Stack
- **Unit / Component:** None selected yet — **Vitest** recommended (see `unit-testing` skill) for `lib/util.ts`, `lib/orders.ts`, `lib/payments/upi.ts`.
- **API / Integration:** None selected yet.
- **E2E / Browser:** Custom Puppeteer script `scripts/e2e.mjs` using `puppeteer-core` `^26.3.0` (`npm run test:e2e`). Note: defaults to Linux Chrome path `/usr/bin/google-chrome` and requires `ffmpeg` on `PATH` for the fake webcam QR test. **Playwright** recommended if expanding into a structured suite.
- **Type Checking:** `npm run typecheck` (`cf workers types && tsc --noEmit`) — **verified passing** on 2026-12-22.
- **Build:** `npm run build` (`vite build`).

## CI/CD
- **Platform:** None configured yet (no `.github/workflows/` directory found; local folder currently has no `.git` directory).
- **Quality Gates:** None automated yet.

## Environments
- **Local:** `vite dev` with local D1 database (`npm run setup:local`, `npm run seed`, `.dev.vars`). `DEV_LOGIN=1` enables `/api/auth/dev` on `localhost`/`127.0.0.1` only.
- **Production:** Cloudflare Workers + remote D1 (`eventpass-db`, Google OAuth). Razorpay webhook route exists as a `501` stub.

## Quality Goals
- Targets not yet agreed with owner. Recommended early-stage baseline:
  - Typecheck + build green on every change.
  - Unit tests covering money (`inr`), IST date parsing (`istInputToEpoch`), phone/ticket normalization, and UPI intent/UTR validation.
  - Automated API tests for oversell protection, duplicate UTR rejection, hold expiry/rehold, and gate check-in idempotency.
  - E2E suite runnable cross-platform (Windows + CI Linux) with flake rate < 2%.

## Risk Areas
| Area | Risk Level | Business Impact | Notes (Evidence) |
|------|-----------|-----------------|------------------|
| UPI UTR submission & duplicate detection | **Critical** | Free/duplicate tickets or double-claiming a payment screenshot | `app/api/public/o/[token]/submit/route.ts` uses SELECT-then-UPDATE with no DB `UNIQUE` partial index on `(event_id, payment_ref)`. |
| Order creation & seat-hold atomicity | **Critical** | Overselling or 500 errors on booking | `app/api/public/e/[slug]/order/route.ts` does not merge/reject duplicate `tier_id` entries in `b.items`, hitting `PRIMARY KEY (order_id, tier_id)` → 500. |
| Tier validation (`PATCH /api/events/[id]/tiers/[tierId]`) | **Important** | Bad/NaN prices or quantities corrupting tier state | `Number` coercion without `Number.isFinite` checks allows `NaN`. |
| Gate scanner auth (`scan_key`) | **Important** | Unauthorized guest-list access or check-ins if link leaks | `lib/guard.ts` compares `scan_key` with `!==` instead of `safeEqual`, and passes key via URL query string (`?k=`). |
| OAuth callback hardening | **Monitor** | Edge-case login failures or CSRF hardening gaps | `app/api/auth/google/callback/route.ts` skips `infoRes.ok` check and non-constant-time `state` comparison. |
| Automated test coverage & CI | **Monitor** | Regressions slip into deploys silently | No unit/API test runner or CI workflow; `scripts/e2e.mjs` assumes Linux Chrome + `ffmpeg`. |

## Team
- **Headcount / Ownership:** Unknown; not recorded. Solo/small-team defaults apply (developer owns unit/API/E2E tests and CI gates).

## Conventions
- **Existing E2E selectors:** `data-testid` attributes (`guest-1`, `upi-pay`, `ticket`, `pass-stub`, `wa-share`, `verdict`, `inside`, `queue`, `manual`) plus ARIA labels (`Add Couple`). Keep kebab-case `data-testid` for new interactive controls.
- **Test data:** Local seeded data via `scripts/seed.mjs` and per-run organiser emails via `/api/auth/dev`.
