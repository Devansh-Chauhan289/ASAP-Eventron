# ASAP — Eventron · Project Handoff (`PROJECT.md`)

> **Read this first.** This file is the single source of truth for getting oriented without re-reading the whole codebase. Last updated by an implementation session that built Phase 1 + the cancellation/refund feature + frontend wiring.

---

## 0. ⚠️ Maintenance protocol — KEEP THIS FILE CURRENT (read if you're an AI session/agent)

**This file is only useful if it stays accurate. Any session (including parallel chats) MUST update it as work lands.**

**When you finish building a piece of functionality AND have verified it is actually running** (tests/smoke/build pass, or you've seen it work), do BOTH of these before you wrap up:

1. **Prepend an entry to the Build Log (§14)** using this template:
   ```
   ### YYYY-MM-DD — <feature name>  (session: <short id/topic>)
   - What: one-line description of what now works
   - Files: key paths touched
   - Verified: how (unit test / smoke script / build / manual) → result
   - Affects: which §section(s) or status line(s) you updated below
   ```
2. **Update the relevant status line/section above** (e.g. move something from "Phase 2 / not built" to built, flip a status, add an endpoint to §8).

**Rules:**
- Log it **only when built AND running** — not work-in-progress, not "planning to". WIP belongs in your chat, not here.
- **Append/prepend, don't rewrite history** — the Build Log is newest-first and additive.
- If two sessions are editing the same area, note it in §13 and coordinate (last-write-wins clobbers).
- Keep entries short. This is a map, not a diary.

---

## 1. What this is

**ASAP (All-in-One Smart Attendance Platform)** — a context-aware booking **orchestration** platform. The thesis: when you book an event, the system already knows *where/when/how long*, so it orchestrates transport + stay + payments + notifications around that anchor as one journey.

**Status today:** **Phase 1 (event booking + payments + refunds) is built and verified end-to-end.** Transport/stay booking is Phase 2 (not built). It is **not** a CRUD app — it's a distributed saga over money (Stripe) + third-party inventory (Ticketmaster).

## 2. Repo layout

```
ASAP-Eventron/                      ← repo root (this file lives here)
├── backend/                        ← NestJS modular monolith (the system of record)
│   ├── src/
│   │   ├── main.ts                 ← API entrypoint (port 1201)
│   │   ├── worker.ts               ← worker-only entrypoint (BullMQ, no HTTP)
│   │   ├── shared/                 ← shared kernel: prisma, money VO, outbox, idempotency, queue, config, common (guards/filters), contracts
│   │   └── modules/                ← one folder per bounded context
│   ├── prisma/schema.prisma        ← canonical DB schema (Postgres, multiSchema)
│   ├── docs/architecture/          ← 18-section architecture review (00-overview.md is the index)
│   ├── API.md                      ← frontend-facing REST contract
│   ├── docker-compose.yml          ← local Postgres + Redis
│   └── scripts/                    ← smoke.mjs (booking E2E), refund-smoke.mjs (refund tiers)
└── frontend-asap/                  ← Next.js 14 App Router (TS, Tailwind) — the client
    ├── src/app/                    ← pages: login, register, events, events/[id], home, dashboard, checkout, trips, profile
    ├── src/lib/                    ← api.ts (client), auth.ts (tokens), map.ts (TM→EventItem), money.ts, stripe.ts
    └── src/components/             ← EventCard, RefundTimeline, checkout/*
```

## 3. Tech stack

Node 20 · **NestJS 10** (Express) · TypeScript strict · **PostgreSQL** + **Prisma 5** (only ORM) · **Redis** · **BullMQ** · **Stripe** (manual capture) · SendGrid (email) · FCM (push, optional). Frontend: **Next.js 14** · React 18 · Tailwind · Stripe.js · react-hook-form.

## 4. Architecture in one screen

- **Modular monolith, DDD bounded contexts, microservice-ready.** Contexts never share tables or cross-context joins; cross-context calls go through **ports** (interfaces in `src/shared/contracts/`) bound to in-process **facades**.
- **Saga / process manager** drives booking: `AUTHORIZE_PAYMENT → RESERVE_EVENT → CAPTURE_PAYMENT → CONFIRM_LEGS → DONE`, plus `COMPENSATE`. State lives in `trip.SagaState.step` (Postgres is authoritative; BullMQ is transport only).
- **Foundational rules** (enforced):
  1. PostgreSQL is the system of record.
  2. **One Prisma `$transaction` per saga step; NO external call (Stripe/provider/BullMQ) inside a DB tx** — there's a runtime guard (`assertNotInTransaction`) that throws if violated.
  3. **Outbox pattern**: domain events written to `platform.OutboxEvent` in the same tx as the state change, relayed to BullMQ by an interval poller.
  4. **Idempotency everywhere**: `Idempotency-Key` header (durable in `platform.IdempotencyKey`), provider dedupe (`provider.ProviderRequest`), webhook dedupe (`platform.WebhookReceipt`), consumer dedupe (`platform.ProcessedEvent`).
  5. **Money = `BigInt` minor units + currency** (never float). **Double-entry ledger** (`payment.LedgerEntry`) is the financial source of truth; it always balances (Σdebit = Σcredit).
  6. **Compensation over rollback** for cross-system steps (release/void/refund).
  7. Prisma Client never reaches controllers; repositories wrap it; services own tx boundaries.

### Bounded contexts (`backend/src/modules/`)
| Module | Role |
|--------|------|
| `identity` | JWT auth (register/login/refresh/me), Argon2id, rotating refresh tokens, **Google sign-in** (ID-token verify), **email verification** (single-use `EmailToken`), `UsersFacade` |
| `trip` | **CORE** — Trip aggregate + saga/process-manager + refund policy + cancel |
| `event-booking` | Reserve/confirm/release/cancel event inventory via the provider ACL |
| `payments` | **CORE** — Stripe (manual capture), payment state machine, **double-entry ledger**, refunds, webhook |
| `provider-integration` | Generic ACL: Ticketmaster adapter, circuit breaker, idempotent `ProviderRequest` |
| `discovery` | Read-only: event search + detail + recommendations (proxies the ACL) |
| `notifications` | Subscribes to `notification.dispatch.requested`, SendGrid delivery (logs in dev) |

### State machines (enforced in domain layer)
- **Trip:** DRAFT→PLANNING→PENDING_PAYMENT→BOOKING→CONFIRMED (or PARTIALLY_BOOKED / COMPENSATING→CANCELLED / PAYMENT_FAILED). Cancel: CONFIRMED→CANCELLATION_REQUESTED→CANCELLED.
- **Payment (manual capture):** CREATED→…→AUTHORIZED→CAPTURED, or AUTHORIZED→**VOIDED** (zero money — the common failure outcome), CAPTURED→PARTIALLY_REFUNDED/REFUNDED.
- **Booking:** PENDING→RESERVED→CONFIRMED, with RELEASING/RELEASED (compensation), CANCELLING/CANCELLED, REJECTED/FAILED.

## 5. Cancellation & refund policy (built + verified)

Time-based, computed against the event date (`trip.startsAt`, captured from Ticketmaster at trip creation). Implemented in `backend/src/modules/trip/domain/refund-policy.ts`:

| Cancel timing | Refund |
|---|---|
| **≥ 10 days** before event | **100%** |
| **5–9 days** before | **50%** |
| **< 5 days / day of event** | **0%** (ticket cancelled, amount kept as penalty) |

- Preview (no execution): `GET /api/v1/trips/{id}/cancellation-quote` → refund amount + policy bands.
- Execute: `POST /api/v1/trips/{id}/cancel` → cancels provider booking **first**, then refunds per policy (Stripe refund + reversing ledger entries), then finalizes to CANCELLED.
- Frontend: `RefundTimeline` component + cancel modal on `/trips`.

## 6. How to run (local)

### Option A — Whole stack in one command (Docker) ✅ recommended
A root `docker-compose.yml` runs **everything** (Postgres + Redis + backend + frontend). No more `cd`-ing into folders.
```bash
cd ASAP-Eventron                              # repo root (where docker-compose.yml lives)
docker rm -f asap-postgres redis-server       # free :5432 / :6379 if the old standalone containers are running
docker compose up -d --build                  # builds + starts all 4 services
```
- Frontend → **http://localhost:3000** · Backend/docs → http://localhost:1201/api/v1/docs
- Backend auto-runs `prisma migrate deploy` + self-seeds the ledger on start.
- Reads secrets from `backend/.env` (Stripe/Ticketmaster keys); overrides DB/Redis hosts to the compose services.
- Frontend Stripe publishable key comes from `frontend-asap/.env.local` at build time → rebuild (`docker compose up -d --build`) after changing it.
- Logs: `docker compose logs -f backend` · Stop: `docker compose down` (add `-v` to wipe the DB).
- Files: root `docker-compose.yml`, `backend/Dockerfile`, `frontend-asap/Dockerfile`.

### Option B — Run each app directly (for active development)

#### Prereqs
- Docker Desktop running.
- Backend `.env` exists (copy from `.env.example`). Frontend `.env.local` exists.

#### Backend
```bash
cd backend
docker compose up -d postgres        # Postgres on :5432 (asap/asap/asap). Redis: container `redis-server` on :6379
npm install
npm run prisma:generate
npm run prisma:deploy                # apply prisma/migrations/0_init
npm run db:seed                      # ledger chart of accounts
npx nest start                       # API + BullMQ workers on :1201  (NOT `node dist/main.js` — path aliases need nest's runtime)
```
> **Restart after `.env`/config changes** — they don't hot-reload. `nest start` is not a watcher.
> To free the port: PowerShell `Get-NetTCPConnection -LocalPort 1201 -State Listen | %{ Stop-Process -Id $_.OwningProcess -Force }`.

#### Frontend
```bash
cd frontend-asap
npm install
npm run dev                          # Next.js on :3000  (CORS-allowed by backend)
```

#### Database options (backend `.env`)
- **Local Docker** (default): `DATABASE_URL` + `DIRECT_URL` = `postgresql://asap:asap@localhost:5432/asap?schema=public`.
- **Supabase**: `DATABASE_URL` = Transaction pooler (`:6543` + `?pgbouncer=true&connection_limit=1`), `DIRECT_URL` = Direct/Session (`:5432`). Both wired in `schema.prisma` (`url` + `directUrl`). Redis still needed separately (Upstash/Docker).

## 7. Stripe & test conventions

- **Backend `PAYMENTS_MODE`** (`.env`): `auto` (default) → **mock** Stripe if the secret key is a placeholder, **live** if a real `sk_test_…` is set. Set `mock` to force the in-memory fake (full saga + ledger run without any Stripe call). A real test secret key is currently configured.
- **Frontend** needs a matching **publishable** key: `NEXT_PUBLIC_STRIPE_KEY=pk_test_…` in `frontend-asap/.env.local` for live Stripe Elements; otherwise checkout uses a demo card path.
- **Synthetic test event IDs** (work with no Ticketmaster key, drive deterministic flows):
  - `TEST-1` → happy path (event ~30 days out).
  - `FAIL-1` → reservation rejected (SOLD_OUT) → compensation → trip CANCELLED, payment VOIDED, **zero money moved**.
  - `TEST-D<n>` → event `n` days out, for refund tiers (e.g. `TEST-D12`→100%, `TEST-D7`→50%, `TEST-D2`→0%).
- Real Ticketmaster search/detail work once `TICKETMASTER_API_KEY` (Discovery consumer key) is set. **Note:** Discovery is read-only — reservations are sandbox-simulated through the real resilience/idempotency machinery.

## 8. Key API endpoints (`/api/v1`, Bearer JWT; full contract in `backend/API.md`)

- `POST /auth/register · /auth/login · /auth/refresh · /auth/logout`, `GET /me`
- `POST /auth/google` (ID token → find/create user), `POST /auth/verify-email` (token), `POST /auth/resend-verification`
- `GET /events/search` (paginated: `limit`, `cursor`, `category=music,sports,arts,misc`, `sort=relevance|date`, `q`, `city`, `from`, `to`), `GET /events/{externalId}`, `GET /recommendations/trip`
- `POST /trips` (create from anchor), `GET /trips`, `GET /trips/{id}`
- `POST /trips/{id}/quote`, `POST /trips/{id}/checkout` (→ Stripe clientSecret), `POST /trips/{id}/confirm` (202 → poll)
- `GET /trips/{id}/cancellation-quote`, `POST /trips/{id}/cancel`
- `POST /webhooks/stripe`, `GET /health/live · /health/ready`
- **State-changing POSTs require an `Idempotency-Key` (UUID) header.** Booking is async: `confirm` returns 202 → poll `GET /trips/{id}`.

## 9. Frontend wiring status

- **Auth**: real (login + register pages → backend, Bearer tokens in localStorage + cookie, 401→refresh). `src/lib/auth.ts`, `src/lib/api.ts`.
- **Events** (landing `/`, list, detail, home, dashboard): **real Ticketmaster data** via the backend (mock fallback only on failure). Mapper: `src/lib/map.ts`. `/events` uses infinite scroll over backend pages + server-side category filter; `mergeEvents` folds a residency split across pages into one card.
- **Still mock-only:** `/profile` (doesn't call `GET /me`), `/transport`.
- **Checkout**: creates a real trip → Stripe Elements → confirm → poll. `src/app/checkout/page.tsx`, `src/components/checkout/*`.
- **Trips/refunds**: `src/app/trips/page.tsx` lists real trips + cancel modal with `RefundTimeline`.
- **Dashboard**: real trips + real events; transport/stay shown as "coming next" (no backend yet).

## 10. Verification

```bash
cd backend
npm test                                                 # 24 unit tests (money, state machines, refund policy)
STRIPE_SECRET_KEY=$(grep '^STRIPE_SECRET_KEY=' .env | cut -d= -f2-) node scripts/smoke.mjs          # booking happy + sad + idempotency
STRIPE_SECRET_KEY=$(grep '^STRIPE_SECRET_KEY=' .env | cut -d= -f2-) node scripts/refund-smoke.mjs    # 100/50/0 refund tiers
cd ../frontend-asap && npm run build                     # type-checks all routes
```
Proven E2E: booking → CONFIRMED, ledger balances (Σdr=Σcr), VOID sad path (zero money), idempotency replay, all three refund tiers, durable saga resume.

## 11. Phase 2 (not built yet)

Transport + stay booking, combined-trip saga compensation across legs, recommendations with real offers (Amadeus/Booking.com), partial-trip handling, circuit-breaker DB persistence, reconciliation jobs, dispute handling, Redis caching of search. See `backend/docs/architecture/18-roadmap.md`.

## 12. Bugs fixed during implementation (don't reintroduce)

- BullMQ `jobId` **cannot contain `:`** — use `-` (was causing 500s on confirm).
- Payment state machine must allow pre-auth states (`REQUIRES_PAYMENT_METHOD`, etc.) → `AUTHORIZED` (client confirms the card out-of-band, so local status lags).
- `identity.Session` must be created with the **same id** encoded in the refresh JWT (`sid`) or refresh 401s.
- `react-hook-form` install was malformed (d.ts pointed at non-existent `../src`); pinned to a clean version.

## 13. In-flight / parallel work (heads up)

A **multi-date / residency grouping** feature is being added (possibly in a parallel session): the provider layer now groups Ticketmaster's per-night event objects into one `NormalizedEvent` with a `dates[]` array (`event-provider.port.ts`, `ticketmaster.adapter.ts`, `discovery.controller.ts`), and the frontend `map.ts`/`types.ts` add `EventDateOption`/`dates`. If you touch the events/provider layer, reconcile with that. **Two chats editing the same files can clobber each other — coordinate.**

---

## 14. Build Log (newest first — append when a feature is built AND verified running; see §0)

### 2026-10-22 — Paginated event search + infinite scroll + live landing page  (session: audit+events-paging)
- What: `/events/search` now really paginates (cursor = Ticketmaster page; fetches 4× `limit` raw events per page so residency grouping still fills a page; stops at TM's 1000-deep cap) and filters by category server-side. `/events` page has true infinite scroll (was a client-side "Load More" over a single 24-event fetch that grouped down to ~5 cards). Landing page `/` Featured Events now uses live data. Fixed the dead "Modern Art Gala" mock image. TM "unavailable" errors now log the cause (HTTP status/timeout).
- Files: backend `provider-integration/domain/event-provider.port.ts`, `provider-integration/infrastructure/ticketmaster.adapter.ts`, `discovery/{application/discovery.service.ts,interface/discovery.controller.ts}`; frontend `app/events/page.tsx`, `app/page.tsx`, `lib/{api,map,data}.ts`.
- Verified: backend `tsc` clean; live API — page0 15 cards → cursor 1 → 23 cards → cursor 2, `category=arts` filters, deep-page cap returns `hasMore:false`; frontend `npm run build` clean (13 routes). Not clicked through in a browser.
- Notes: `sort=date` is supported by the API but not offered in the UI — TM's date order is dominated by parking passes / virtual add-ons. Price sorts are client-side over loaded pages. TM free tier is ~5 req/s; rapid bursts can 429 → `PROVIDER_UNAVAILABLE`.
- Affects: §8 (search params), §9 (events wiring, mock-only pages).

### 2026-06-29 — Google sign-in + email verification + auth UI redesign  (session: phase1+refunds)
- What: "Continue with Google" (server verifies the Google ID token, find/create/link user), email verification on register (single-use hashed `EmailToken`, 24h, verify + resend endpoints), and a premium split-screen redesign of login/register + a `/verify-email` page.
- Files: backend `modules/identity/*` (google-verifier, auth.service, controller, repo, dto), `prisma/schema.prisma` (+migration `20260628120000_auth_google_email_verification`), `notifications` (verify_email template + SendGrid placeholder-key fix); frontend `components/auth/*` (AuthLayout, GoogleAuthButton), `app/{login,register,verify-email}`, `lib/{api,auth}.ts`, middleware.
- Verified: register → `emailVerified:false`; verification email flows outbox→relay→notification and the real token verifies → `{verified:true}` (idempotent); Google endpoint returns a graceful "not configured" 422 when no client ID; frontend `npm run build` clean (incl `/verify-email`).
- Setup needed to fully enable: backend `GOOGLE_CLIENT_ID` + frontend `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (same Google Cloud OAuth Web client) for the Google button; a real `SENDGRID_API_KEY` to actually send emails (otherwise the link is logged by the backend in dev). `FRONTEND_URL` (default `http://localhost:3000`) builds the verify link.
- Affects: §4 (identity), §8 (endpoints).

### 2026-06-28 — One-command Docker stack (Postgres + Redis + backend + frontend)  (session: phase1+refunds)
- What: `docker compose up -d --build` from the repo root starts the entire project. Backend auto-runs `prisma migrate deploy` + self-seeds; reads secrets from `backend/.env`; reaches DB/Redis by service name.
- Files: root `docker-compose.yml`, `backend/Dockerfile` (+`.dockerignore`), `frontend-asap/Dockerfile` (+`.dockerignore`), `backend/tsconfig.build.json` (exclude `prisma` so output is `dist/main.js`).
- Verified: all 4 containers Up (db+redis healthy); `http://localhost:1201/api/v1/health/ready` = `{database:ok,redis:ok}`; real Ticketmaster search works in-container; `http://localhost:3000` → HTTP 200.
- Affects: §6 (Option A added). Gotchas: backend image ~8 min to build (npm ci + nest build); `node:20-slim` + argon2 prebuilt (no compiler); stop old standalone `asap-postgres`/`redis-server` first to free ports.

### 2026-06-28 — Frontend wired to real data (events, home, dashboard, checkout, trips)  (session: phase1+refunds)
- What: Login/Register pages → real auth; events list/detail/home/dashboard → real Ticketmaster; checkout creates a real trip → Stripe Elements → confirm → poll; `/trips` page with cancel + `RefundTimeline` modal.
- Files: `frontend-asap/src/lib/{api,auth,map}.ts`, `src/app/{login,register,events,home,dashboard,checkout,trips}/...`, `src/components/{RefundTimeline,checkout/*}`.
- Verified: `npm run build` clean (13 routes); auth lifecycle hit live backend.
- Affects: §9 (frontend wiring), §8.

### 2026-06-28 — Cancellation & time-based refund policy (100/50/0)  (session: phase1+refunds)
- What: `≥10d→100%, 5–9d→50%, <5d→0%` refund on cancel; Stripe refund + reversing ledger entries; `cancellation-quote` preview; provider-cancel-before-refund ordering. Event date captured onto Trip at creation.
- Files: `backend/src/modules/trip/domain/refund-policy.ts`, `trip/application/trip.service.ts`, `payments/...` (refund), `event-booking/...` (cancel).
- Verified: 8 policy unit tests + `scripts/refund-smoke.mjs` (12/7/2 days → $170/$85/$0 against real Stripe); ledger balances; 24/24 unit tests.
- Affects: §5, §8.

### 2026-06-28 — Phase 1 MVP: single-event booking + payments backbone  (session: phase1+refunds)
- What: Identity/JWT, Trip saga (authorize→reserve→capture→confirm + compensate), Payments (Stripe manual capture, double-entry ledger, webhook), Event Booking, Ticketmaster ACL, Notifications, Discovery. Outbox + idempotency + mock-payments mode.
- Files: `backend/src/**` (all modules), `prisma/schema.prisma`, migration `0_init`.
- Verified: `scripts/smoke.mjs` (happy→CONFIRMED, FAIL→VOID/cancel, idempotency replay); DB invariants (ledger balanced, outbox dispatched); runs on local Docker Postgres + Redis, deployable to Supabase.
- Affects: all sections.
```
