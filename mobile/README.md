# Mobile — Expo app for cleaning staff

Expo SDK 58 · React Native 0.88 · Expo Router · expo-camera · TanStack Query · TypeScript

## Setup

```bash
cp .env.example .env     # EXPO_PUBLIC_API_URL → your API
npm install
npx expo start           # i = iOS simulator, a = Android, or scan the QR with Expo Go
```

| Where the API runs | `EXPO_PUBLIC_API_URL` |
|---|---|
| iOS simulator | `http://localhost:3000` |
| Android emulator | `http://10.0.2.2:3000` |
| Physical phone | `http://<your-computer-LAN-IP>:3000` |

Release builds talk to `https://` APIs only: the client refuses to send a token over plain HTTP.

Sign in as `staff@cleanplan.test` / `Staff123!`. To get something to scan, open the dashboard → **Rooms & schedules** → **Print QR stickers**, and point the phone at the screen.

## Screens

| Tab | What it does |
|---|---|
| **Rooms** | Today's plan as a segmented strip, a search box, status tabs (all, due, overdue, done) with counts, and floor chips. Each room card shows its window, "closes in 42m" and a progress bar. Pull to refresh, skeletons and empty states. Tapping a room opens a sheet with its windows and checklist. |
| **Scan** | The camera with a pulsing reticle, haptics and a torch. A QR that is not one of your rooms is refused right away, even offline. |
| → Confirm | The room and the scan time (captured when the QR was read), an optional checklist, an optional proof photo (resized to 1280 px) and a note. |
| → Done | An animated proof stamp with a receipt id. It shows "Pending sync" while offline and flips to "Synced" as soon as the queue drains. |
| **History** | Queued and rejected scans first, then the server history grouped by day, with photo and offline badges. |
| **Profile** | Offline queue status, overdue alerts, language (English / العربية with full RTL), appearance (system, light, dark) and sign out. |

## Offline scan buffer

```
QR read ──► scanId = randomUUID(), scannedAt = now
   │
   ├── online ──► POST /scans ──► 201 ✓              (network error or 5xx ──► falls into the queue)
   └── offline ─► queue (AsyncStorage, per user) ──► "Pending sync" badge everywhere
                       │
     back online · app foreground · every 20 s while pending
                       ▼
                POST /scans/sync  ──► created / duplicate → removed, photo upload queued
                                  └─► rejected → kept and shown with the reason
```

- **No duplicates:** the `scanId` is the primary key on the server, so a retried scan (after a timeout or a resent batch) is answered with the stored record.
- **Offline room recognition:** `/rooms/my` returns `sha256(qr_token)` per room, never the token itself, and the last list is cached on the phone. The app hashes what the camera reads and matches it locally.
- **Optimistic UI:** a room with a queued scan counts as done (marked "pending") in the list and the progress strip.
- **Photos** are uploaded after their scan is accepted, and retried on network errors.

## Auth

The session (access token, refresh token, expiry and profile) is stored in **expo-secure-store**, which means the iOS Keychain or the Android Keystore. Tokens refresh one minute before they expire and again when the app comes back to the foreground. If the refresh is rejected, the store clears and the app returns to the sign-in screen (auto-logout). A network failure, on the other hand, never logs anyone out, so scanning keeps working offline. Register and forgot-password go through the API to Supabase Auth.

## Overdue alerts

1. **Push (server):** the API's overdue job sends one Expo push per missed window. Turn alerts on in **Profile**, which registers the Expo push token with `PUT /auth/me/push-token`. Remote push needs a development build with an EAS project id.
2. **Local (offline):** every open window also gets a local notification at its closing time. These are rescheduled whenever the room list refreshes, so alerts work without any server and inside Expo Go.

## Project structure

```
src/
├── app/                 Expo Router: (auth) stack, (app) tabs, confirm, done
├── core/                API client (refresh, timeouts, HTTPS guard), session store, query client, formatting
├── features/
│   ├── offline/         queue + sync engine, SyncBanner
│   ├── rooms/           rooms API (+ cache, fingerprint matching), cards, day strip, room sheet
│   ├── scan/            in-memory scan draft, web QR decoder setup
│   ├── history/         paginated scan history
│   ├── notifications/   push registration + local overdue alerts
│   └── auth/            AuthProvider, validation
├── i18n/                English + Egyptian Arabic, RTL handling
├── theme/               design tokens, light/dark
└── ui/                  Button, Badge, Card, Input, Skeleton, states, …
```
