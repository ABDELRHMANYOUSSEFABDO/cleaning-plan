# Cleaning Plan Manager — Full-Stack Challenge

A QR scan app for cleaning staff, a REST API and an admin dashboard, built as one connected system. **A cleaning only counts when the room's QR sticker is scanned at the door.** Scans work with no signal, sync later without duplicates, and every one of them goes into a tamper-evident audit chain.

| Part | Stack | Folder |
|---|---|---|
| Mobile app (cleaning staff) | Expo SDK 58 · React Native 0.88 · Expo Router · expo-camera · TanStack Query · TypeScript | [`/mobile`](mobile/README.md) |
| REST API | Node.js · Fastify 5 · Zod 4 · postgres.js · PDFKit · TypeScript | [`/backend`](backend/README.md) |
| Admin dashboard | React 19 · Vite 8 · Tailwind CSS 4 · TanStack Query · Supabase Realtime | [`/dashboard`](dashboard/README.md) |
| Database / Auth / Storage | Supabase (PostgreSQL + RLS, Supabase Auth, private Storage bucket) | [`/backend/supabase/migrations`](backend/supabase/migrations) |

## 🎥 Videos

- **Walkthrough (4:55):** [videos/walkthrough.mp4](videos/walkthrough.mp4) · [▶ play on GitHub](https://github.com/ABDELRHMANYOUSSEFABDO/cleaning-plan/blob/main/videos/walkthrough.mp4)
- **Strength Showcase — Mobile Application (2:16):** [videos/mobile-showcase.mp4](videos/mobile-showcase.mp4) · [▶ play on GitHub](https://github.com/ABDELRHMANYOUSSEFABDO/cleaning-plan/blob/main/videos/mobile-showcase.mp4)

## 🔑 Test credentials (created by the seed script)

| Role | Email | Password |
|---|---|---|
| Admin (dashboard) | `admin@cleanplan.test` | `Admin123!` |
| Cleaning staff (mobile) | `staff@cleanplan.test` | `Staff123!` |

Three more staff accounts (`omar@`, `hana@`, `youssef@cleanplan.test`, password `Staff123!`) share the plan.

The seed creates **12 rooms on 2 floors**, **15 schedules** (daily, Sun–Thu and a weekly Thursday deep clean) and **one week of scans**. The history includes offline syncs, a late cleaning and missed windows: the Pantry was missed three days ago, and Restroom W on floor 2 is overdue today. When you run the seed, Sara's *Meeting Room B* window opens around that time, so there is always a room due for the demo.

## Quick start

```bash
# 1. Backend: database, seed, API
cd backend && cp .env.example .env     # fill in your Supabase values
npm install
npm run db:migrate                      # or paste supabase/migrations/*.sql into the SQL editor
npm run db:seed
npm run dev                             # http://localhost:3000

# 2. Dashboard
cd ../dashboard && cp .env.example .env && npm install && npm run dev    # http://localhost:5173

# 3. Mobile
cd ../mobile && cp .env.example .env && npm install && npx expo start
```

Then do the two one-off Supabase steps in [backend/README.md](backend/README.md#supabase-setup): enable the access-token hook, and turn off email confirmation for testing.

To print the room stickers, open **Dashboard → Rooms & schedules → Print QR stickers**. You can scan them straight off the screen with the phone.

## How it fits together

```
 Phone (Expo)                         API (Fastify)                         Supabase
 ─────────────                        ─────────────                         ────────
 camera reads QR ──► scan_id (UUID) ──► POST /scans       ──┐
 no signal? ──► local queue ──────────► POST /scans/sync   ─┤  one transaction per request,
                                        POST /scans/:id/photo┤  as the caller (RLS applies)  ──►  PostgreSQL
                                                             │                                       │ triggers:
 Dashboard (React) ◄── Supabase Realtime (scans INSERT) ◄────┼───────────────────────────────────────┤  • audit hash chain
                   ──► /reports/summary, /audit, /reports/proof ──┘                                   │  • write guards
                                                                                                      └─ Storage (private photos)
```

## Technical decisions

1. **Idempotent offline sync.** The phone generates the `scan_id` (a UUID) at the moment the QR is read. That same id is the primary key of `scans`. A retry, a timeout or a resent batch can never create a second cleaning: the server returns the stored one. `/scans/sync` handles each item independently, so one rejected scan (for example, a sticker that was regenerated) never blocks the rest of the queue.
2. **Tamper-evident proof.** `audit_log` is append-only: UPDATE, DELETE and TRUNCATE are blocked by triggers. Every row stores `sha256(prev_hash | id | scan | actor | action | payload | time)`, so editing or removing any row breaks the chain from that point on. `GET /audit/verify` recomputes the whole chain, and a test proves it catches someone who bypasses the triggers with superuser rights. The SHA-256 of each proof photo is written into the chain too.
3. **QR secrets never reach the phone.** Staff never see QR tokens; they get only `sha256(token)` for their own rooms. That is enough to recognise a sticker offline, but not enough to print a fake one. The server checks the real token when the scan syncs.
4. **Status is derived, never stored.** "Due / done / overdue / missed" is calculated from schedules and scans by one pure domain function ([`occurrences.ts`](backend/src/domain/schedule/occurrences.ts)). It is unit-tested across time zones, early grace, late scans and double windows, so a status can't drift out of sync with the data.
5. **RLS on every API request.** Each request runs in a transaction as role `authenticated`, with the caller's JWT claims. The same Row Level Security policies therefore protect the API and direct database access (see [`unit-of-work.ts`](backend/src/infrastructure/db/unit-of-work.ts)).

## 🎨 Design

The identity is **"proof of clean"**: cool mineral surfaces, deep ink for actions, and one fresh mint for anything confirmed. Status colours are reserved: amber means due, red means overdue, and indigo means later today. Times and proof ids use Geist Mono, so they read like a receipt.

- **Mobile:** today's plan is a segmented strip, one segment per cleaning window. Each room card has a status icon, its time window, "closes in 42m", and a progress bar for the open window. The scan screen has a pulsing reticle, haptics and a torch. After confirming, a "proof stamp" screen shows a receipt id, and a pending-sync badge until the scan reaches the server. The app supports full Arabic (RTL) and dark mode.
- **Dashboard:** a floor map of every room coloured by status, and a live scan feed over Supabase Realtime. **Rooms & schedules** has inline schedule chips and printable A4 door stickers. **Proof trail** has a hash-chain column, a verify button, a scan details drawer with the proof photo, and PDF/CSV export. Light and dark themes.

## Security

- Supabase Auth with a JWT verified on every request (JWKS or HS256, with an algorithm allow-list). The `user_role` claim comes from an access-token hook, and the admin role is enforced in three places: the route, the use case and RLS.
- Zod validation on every route, and one error format everywhere: `{ statusCode, error, message, code }`.
- Proof photos are stored in a **private** bucket and served only through 10-minute signed URLs.
- Rate limits, Helmet headers, strict CORS and HTTPS-only builds (the mobile and dashboard production builds refuse a plain-HTTP API). Tokens are kept in the iOS Keychain / Android Keystore through expo-secure-store, and the app signs out when the session expires.
- CSV exports are protected against formula injection. There are no secrets in the repo: every secret lives in `.env`.

## Testing

```bash
cd backend
npm test                                   # unit tests
TEST_DATABASE_ADMIN_URL=postgres://postgres@localhost:5432/postgres npm test   # + integration tests on a real Postgres
```

The integration suite (36 tests in total) creates a throw-away database, applies the real migrations and calls the real HTTP app. It covers RLS, QR token secrecy, idempotent scans, offline batch sync, photo hashing, the immutable audit chain (including tampering), overdue reports, the push job and PDF/CSV exports.

## Requirements → where to find them

| Requirement | Where |
|---|---|
| Login, register, forgot password; JWT in SecureStore with auto-logout | `mobile/src/app/(auth)`, `mobile/src/core/auth`, `mobile/src/features/auth/AuthProvider.tsx` |
| Today's rooms: search, floor/status filters, pull-to-refresh, skeletons, empty states | `mobile/src/app/(app)/index.tsx` |
| QR scan with expo-camera, then optional checklist + photo, then confirmation | `mobile/src/app/(app)/scan.tsx`, `confirm.tsx`, `done.tsx` |
| Offline buffer: scan_id + timestamp, "pending sync" badge, auto-sync, no duplicates | `mobile/src/features/offline/queue.ts`, `POST /scans/sync` |
| All API routes from the brief (plus `/staff`, `/reports/summary`, `/audit`, `/scans/:id`) | `backend/src/http/routes` |
| Tables: profiles, rooms, cleaning_schedules, scans, audit_log | `backend/supabase/migrations/…_schema.sql` |
| Dashboard: KPIs, rooms & schedules with QR print, proof trail with filters, overdue view, PDF/CSV | `dashboard/src/features` |
| Bonus: live scan feed (Realtime), overdue push (Expo), dark/light on mobile + dashboard | `dashboard/src/features/overview`, `backend/src/application/use-cases/overdue-notifier.ts` |
