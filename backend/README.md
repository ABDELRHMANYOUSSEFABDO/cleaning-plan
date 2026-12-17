# Backend — Fastify API

TypeScript · Fastify 5 · Zod 4 · postgres.js · PDFKit · Supabase (Postgres, Auth, Storage)

## Setup

```bash
cp .env.example .env    # fill in the values below
npm install
npm run db:migrate      # applies supabase/migrations/*.sql (tracked, idempotent)
npm run db:seed         # 5 users, 12 rooms, 15 schedules, one week of scans (re-runnable)
npm run dev             # http://localhost:3000  (GET /health)
```

| Variable | Where to find it |
|---|---|
| `DATABASE_URL` | Supabase → Connect → Session pooler URI (port 5432). With the transaction pooler (6543), also set `DB_PREPARE=false`. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API. Server only: used for the private photo bucket and by the seed script. |
| `SUPABASE_JWT_SECRET` | Only for projects on the legacy HS256 secret. Leave it empty to verify tokens with JWKS. |
| `APP_TIMEZONE`, `WORK_DAYS`, `EARLY_GRACE_MINUTES` | Schedule rules (defaults: `Africa/Cairo`, Sun–Thu, 15 min) |
| `OVERDUE_JOB`, `EXPO_ACCESS_TOKEN` | The overdue push job (on by default). The token is optional. |

### Supabase setup

1. **Run the migrations**: `npm run db:migrate`, or paste the four files from `supabase/migrations` into the SQL editor, in order.
2. **Access-token hook** (puts `user_role` in every JWT): Authentication → Hooks → *Customize Access Token* → Postgres function `public.custom_access_token_hook`. If you skip it, the API falls back to a cached profile lookup.
3. **Email confirmation**: for quick testing, turn off Authentication → Sign In / Providers → Email → *Confirm email*.
4. **Password reset redirect** (optional): set `PASSWORD_RESET_REDIRECT_URL` and add the same URL under Authentication → URL Configuration.

The migrations also create the private `scan-photos` bucket and add `scans` to the Realtime publication, which powers the live feed on the dashboard.

## Architecture

```
src/
├── domain/                  pure business rules, no framework imports
│   ├── entities.ts          types, roles, frequencies
│   ├── schedule/            occurrences: schedules → windows → due/done/overdue/missed (tz-aware)
│   ├── scans/rules.ts       QR payload format, clock-skew limits, checklist normalisation
│   ├── reports/proof.ts     proof rows + CSV (formula-injection safe)
│   └── time/calendar.ts     DST-safe day boundaries with Intl only
├── application/
│   ├── ports.ts             repository & service interfaces, UnitOfWork, SystemStore
│   └── use-cases/           AuthService, RoomService, ScanService, ReportService, OverdueNotifier
├── infrastructure/
│   ├── db/                  postgres.js pool, PgUnitOfWork (RLS context), repositories, error translation
│   ├── reports/proof-pdf.ts A4 proof report (PDFKit)
│   ├── push/expo-push.ts    Expo push sender
│   ├── security/            JWT verification (HS256 or JWKS), cached role lookup
│   └── supabase/            Auth provider, private Storage
├── http/                    Fastify app, plugins (auth, errors), routes, Zod schemas, presenters
├── container.ts             composition root
└── server.ts                entry point, overdue job, graceful shutdown
```

**How a request flows:** route (Zod validates) → use case (authorisation and rules) → `UnitOfWork.run(principal, …)`, which opens a transaction as `role=authenticated` with the caller's JWT claims → repositories → presenter (Zod-serialised DTO). RLS policies apply to every query the API runs.

## API

All errors use one shape: `{ statusCode, error, message, code? }`.

| Method | Route | Access |
|---|---|---|
| POST | `/auth/register` · `/auth/login` · `/auth/refresh` · `/auth/forgot-password` | public, rate-limited |
| GET | `/auth/me` | user |
| PUT | `/auth/me/push-token` — Expo push token for overdue alerts | user |
| GET | `/rooms/my` — my rooms with today's windows, status and QR fingerprint | staff |
| GET · POST | `/rooms` (includes QR token and printable payload) | admin |
| PATCH | `/rooms/:id` — edit, deactivate, or `regenerateQr: true` | admin |
| POST | `/rooms/:id/schedules` — frequency, window, assigned staff | admin |
| PATCH | `/schedules/:id` — update or deactivate | admin |
| POST | `/scans` — confirm a cleaning by QR. **Idempotent on `scanId`**: 201 the first time, 200 for a retry | staff |
| POST | `/scans/sync` — batch of up to 100 offline scans; each item comes back `created`, `duplicate` or `rejected` | staff |
| POST | `/scans/:id/photo` — multipart `file` (≤ 5 MB); stored privately, its SHA-256 goes into the audit chain | owner |
| GET | `/scans/my?page&pageSize` · `/scans/:id` | owner / admin |
| GET | `/scans?roomId&userId&from&to&page` | admin |
| GET | `/reports/summary` — KPIs, floor map, overdue now | admin |
| GET | `/reports/overdue?from&to` — overdue and missed windows per schedule, plus late counts | admin |
| GET | `/reports/proof?roomId&from&to&format=pdf\|csv` | admin |
| GET | `/audit?roomId&userId&from&to&page` · `/audit/verify` | admin |
| GET | `/staff` · `/health` | admin · public |

## Business rules

- **A schedule** is a room, an assignee, a frequency (`daily`, `weekdays` = `WORK_DAYS`, or `weekly` + weekday) and a local time window. **Occurrences** are generated per day, so status is never stored.
- **A scan counts for a window** if it falls between `EARLY_GRACE_MINUTES` before the window opens and the moment it closes. A scan later the same day still counts, flagged as **late**. With no scan, a window is **overdue** for the rest of that day and **missed** on any later day.
- **Scan time** comes from the device, because offline scans happen before they sync. It's accepted only up to 5 minutes in the future and 7 days in the past. `synced_at` is always the server clock.
- **Staff can only scan rooms on their plan.** This is enforced in the use case and by the `scans_insert_own` RLS policy.
- **A recorded cleaning can't be changed.** A trigger allows only one change: attaching the photo once.
- **The audit log is append-only and hash-chained.** UPDATE, DELETE and TRUNCATE raise errors, and `verify_audit_chain()` recomputes every hash.
- **Overdue push:** each minute, windows that closed without a scan are claimed with an insert-if-absent (`overdue_notifications`), and the assignee gets exactly one push.

## Tests

```bash
npm run test:unit
TEST_DATABASE_ADMIN_URL=postgres://postgres@localhost:5432/postgres npm test
```

The integration tests create a temporary database, apply the real migrations (on top of a small Supabase stub in `test/sql`) and call the real Fastify app with signed JWTs. Only Supabase's Auth HTTP API and Storage are faked.
