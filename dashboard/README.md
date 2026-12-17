# Dashboard — admin console

React 19 · Vite 8 · TypeScript · Tailwind CSS 4 · TanStack Query · Supabase Auth + Realtime

## Setup

```bash
cp .env.example .env    # VITE_API_URL, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
npm install
npm run dev             # http://localhost:5173
npm run build           # type-check + production build into dist/
```

Sign in as `admin@cleanplan.test` / `Admin123!`. Staff accounts are refused: they use the mobile app.

Supabase is used only for the session (sign-in and silent refresh) and for Realtime. All data goes through the API, so the browser only ever holds the public anon key, and production builds refuse a non-HTTPS API.

## Pages

| Page | What's on it |
|---|---|
| **Dashboard** | KPI cards (cleanings today, overdue/missed, staff on duty, plan completion), a **floor map** with every room coloured by its most urgent window, the overdue rooms right now, and a **live scan feed**. The feed listens to Supabase Realtime on `scans` and falls back to polling. |
| **Rooms & schedules** | Create and edit rooms (name, floor, area, checklist), activate or deactivate them, add and edit schedules from inline chips (staff, frequency, weekday, window), and **regenerate a QR** with a confirmation step. **Print QR stickers** makes an A4 sheet of door stickers, 2 × 3 per page. |
| **Proof trail** | The audit log, filtered by room, staff and period, with a hash-chain column. **Verify chain** recomputes every hash. Clicking a row opens a drawer with the scan, its proof photo (signed URL), its checklist and its timing. **Export proof** downloads a PDF or CSV for the selected room and period. The **Overdue & missed** tab lists each schedule's missed windows and late cleanings. |

Every page has skeletons, error states with retry, and toast notifications. The layout has a sidebar on desktop and an off-canvas menu on tablets. Light and dark themes are saved per browser and applied before the first paint.
