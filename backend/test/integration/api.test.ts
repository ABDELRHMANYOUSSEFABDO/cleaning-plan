import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN_URL, createHarness, type Harness } from './harness.js';

type User = Awaited<ReturnType<Harness['createUser']>>;
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';

/** Local Cairo "HH:MM" for now + `minutes`, clamped inside today. */
function localHm(minutes: number): string {
  const d = new Date(Date.now() + minutes * 60_000);
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);
  if (day < today) return '00:00';
  if (day > today) return '23:59';
  return hm;
}

describe.skipIf(!ADMIN_URL)('API integration (real Postgres + RLS)', () => {
  let h: Harness;
  let admin: User;
  let sara: User;
  let omar: User;

  const call = (method: Method, url: string, user?: User | null, payload?: unknown) =>
    h.app.inject({ method, url, headers: user ? user.auth : {}, payload: payload as object });

  const createRoom = async (name: string, floor = 1, checklist = ['Empty bins', 'Mop floor']) => {
    const res = await call('POST', '/rooms', admin, { name, floor, area: 'East wing', checklist });
    expect(res.statusCode).toBe(201);
    return res.json() as { id: string; qrPayload: string; qrToken: string };
  };
  const assign = async (roomId: string, who: User, windowStart = localHm(-30), windowEnd = localHm(30)) => {
    const res = await call('POST', `/rooms/${roomId}/schedules`, admin, { assignedTo: who.id, frequency: 'daily', windowStart, windowEnd });
    expect(res.statusCode).toBe(201);
    return res.json() as { id: string };
  };
  const scanBody = (qr: string, over: Record<string, unknown> = {}) => ({
    scanId: randomUUID(),
    qr,
    scannedAt: new Date().toISOString(),
    checklist: [{ label: 'Empty bins', done: true }],
    ...over,
  });

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.createUser('Laila Admin', 'admin');
    sara = await h.createUser('Sara Staff');
    omar = await h.createUser('Omar Staff');
  });
  afterAll(async () => h?.close());

  describe('auth & error format', () => {
    it('uses { statusCode, error, message } for every error', async () => {
      const res = await call('GET', '/auth/me');
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({ statusCode: 401, error: 'Unauthorized', message: 'Missing bearer token' });
    });

    it('rejects unsigned and expired tokens', async () => {
      const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
      const unsigned = `${b64({ alg: 'none' })}.${b64({ sub: admin.id, user_role: 'admin' })}.`;
      expect((await h.app.inject({ method: 'GET', url: '/auth/me', headers: { authorization: `Bearer ${unsigned}` } })).statusCode).toBe(401);
      const expired = await h.sign(admin.id, 'admin', -60);
      const res = await h.app.inject({ method: 'GET', url: '/auth/me', headers: { authorization: `Bearer ${expired}` } });
      expect(res.json().code).toBe('TOKEN_EXPIRED');
    });

    it('registers new people as staff, never admin', async () => {
      const reg = await call('POST', '/auth/register', null, { name: 'Hana', email: 'HANA@example.com', password: 'secret123' });
      expect(reg.statusCode).toBe(201);
      expect(reg.json().session.user).toMatchObject({ name: 'Hana', email: 'hana@example.com', role: 'staff' });
      const login = await call('POST', '/auth/login', null, { email: 'hana@example.com', password: 'secret123' });
      expect(login.statusCode).toBe(200);
      expect((await call('POST', '/auth/login', null, { email: 'hana@example.com', password: 'nope' })).statusCode).toBe(401);
    });

    it('validates input with zod', async () => {
      const res = await call('POST', '/auth/register', null, { name: '', email: 'not-an-email', password: '1' });
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe('Bad Request');
    });

    it('answers forgot-password the same way for unknown emails', async () => {
      const res = await call('POST', '/auth/forgot-password', null, { email: 'ghost@example.com' });
      expect(res.statusCode).toBe(202);
    });

    it('stores only real Expo push tokens', async () => {
      expect((await call('PUT', '/auth/me/push-token', sara, { token: 'ExponentPushToken[abc-123]' })).statusCode).toBe(204);
      expect((await call('PUT', '/auth/me/push-token', sara, { token: 'https://evil' })).statusCode).toBe(400);
    });
  });

  describe('rooms & schedules', () => {
    it('is admin-only, and QR tokens never reach staff', async () => {
      const room = await createRoom('Board Room', 2);
      await assign(room.id, sara);
      expect((await call('GET', '/rooms', sara)).statusCode).toBe(403);
      expect((await call('POST', '/rooms', sara, { name: 'X', floor: 1 })).statusCode).toBe(403);

      const mine = (await call('GET', '/rooms/my', sara)).json() as { id: string; qrFingerprint: string }[];
      const board = mine.find((r) => r.id === room.id)!;
      expect(JSON.stringify(mine)).not.toContain(room.qrToken);
      // The fingerprint lets the app recognise the sticker offline.
      const { createHash } = await import('node:crypto');
      expect(board.qrFingerprint).toBe(createHash('sha256').update(room.qrToken).digest('hex'));

      // Even straight SQL as Sara cannot read tokens.
      const leaked = await h.owner.begin(async (tx) => {
        await tx`select set_config('role','authenticated',true), set_config('request.jwt.claims', ${JSON.stringify({ sub: sara.id, user_role: 'staff' })}, true)`;
        return tx`select public.room_qr_token(${room.id}) as t`.catch((e: Error) => e);
      });
      expect(Array.isArray(leaked) ? leaked[0]!.t : null).toBeNull();
    });

    it('rejects duplicate rooms and invalid schedules', async () => {
      await createRoom('Kitchen', 3);
      expect((await call('POST', '/rooms', admin, { name: 'Kitchen', floor: 3 })).json().statusCode).toBe(409);
      const room = await createRoom('Lab', 3);
      const bad = await call('POST', `/rooms/${room.id}/schedules`, admin, {
        assignedTo: sara.id, frequency: 'daily', windowStart: '10:00', windowEnd: '09:00',
      });
      expect(bad.statusCode).toBe(400);
      const weekly = await call('POST', `/rooms/${room.id}/schedules`, admin, {
        assignedTo: sara.id, frequency: 'weekly', windowStart: '09:00', windowEnd: '10:00',
      });
      expect(weekly.statusCode).toBe(400);
      const toAdmin = await call('POST', `/rooms/${room.id}/schedules`, admin, {
        assignedTo: admin.id, frequency: 'daily', windowStart: '09:00', windowEnd: '10:00',
      });
      expect(toAdmin.statusCode).toBe(400);
    });

    it('regenerating the QR invalidates the old sticker', async () => {
      const room = await createRoom('Copy Room', 1);
      await assign(room.id, sara);
      const res = await call('PATCH', `/rooms/${room.id}`, admin, { regenerateQr: true });
      expect(res.json().qrVersion).toBe(2);
      expect(res.json().qrToken).not.toBe(room.qrToken);
      const old = await call('POST', '/scans', sara, scanBody(room.qrPayload));
      expect(old.statusCode).toBe(400);
      expect(old.json().code).toBe('UNKNOWN_QR');
      expect((await call('POST', '/scans', sara, scanBody(res.json().qrPayload))).statusCode).toBe(201);
    });

    it('lets admins deactivate a schedule', async () => {
      const room = await createRoom('Archive', 4);
      const s = await assign(room.id, omar);
      const res = await call('PATCH', `/schedules/${s.id}`, admin, { isActive: false });
      expect(res.json().isActive).toBe(false);
      const mine = (await call('GET', '/rooms/my', omar)).json() as { id: string }[];
      expect(mine.some((r) => r.id === room.id)).toBe(false);
    });
  });

  describe('scans', () => {
    let room: { id: string; qrPayload: string };
    beforeAll(async () => {
      room = await createRoom('Meeting 101', 1);
      await assign(room.id, sara);
    });

    it('records a cleaning, marks the room done and is idempotent on scan_id', async () => {
      const body = scanBody(room.qrPayload, { checklist: [{ label: 'Mop floor', done: true }, { label: 'Injected', done: true }] });
      const first = await call('POST', '/scans', sara, body);
      expect(first.statusCode).toBe(201);
      expect(first.json().checklist).toEqual([{ label: 'Empty bins', done: false }, { label: 'Mop floor', done: true }]);
      const retry = await call('POST', '/scans', sara, body);
      expect(retry.statusCode).toBe(200);
      expect(retry.json().id).toBe(body.scanId);
      const rows = await h.owner<{ count: number }[]>`select count(*)::int from public.scans where id = ${body.scanId}`;
      expect(rows[0]!.count).toBe(1);

      const mine = (await call('GET', '/rooms/my', sara)).json() as { id: string; status: string }[];
      expect(mine.find((r) => r.id === room.id)!.status).toBe('done');
    });

    it('refuses rooms that are not on your plan, and foreign scan ids', async () => {
      const res = await call('POST', '/scans', omar, scanBody(room.qrPayload));
      expect(res.statusCode).toBe(403);
      expect(res.json().code).toBe('ROOM_NOT_ASSIGNED');

      const body = scanBody(room.qrPayload);
      await call('POST', '/scans', sara, body);
      const other = await createRoom('Omar Room', 2);
      await assign(other.id, omar);
      const steal = await call('POST', '/scans', omar, { ...body, qr: other.qrPayload });
      expect(steal.statusCode).toBe(409);
    });

    it('rejects fake QR codes and impossible times', async () => {
      expect((await call('POST', '/scans', sara, scanBody('hello world qr code'))).json().code).toBe('INVALID_QR');
      const future = await call('POST', '/scans', sara, scanBody(room.qrPayload, { scannedAt: new Date(Date.now() + 3_600_000).toISOString() }));
      expect(future.json().code).toBe('SCAN_TIME_IN_FUTURE');
    });

    it('syncs an offline queue: created, duplicate and rejected per item', async () => {
      const queued = scanBody(room.qrPayload, { scannedAt: new Date(Date.now() - 20 * 60_000).toISOString() });
      const bad = scanBody('CPM1:' + 'b'.repeat(48));
      const res = await call('POST', '/scans/sync', sara, { scans: [queued, bad] });
      expect(res.statusCode).toBe(200);
      const [a, b] = res.json().results;
      expect(a).toMatchObject({ scanId: queued.scanId, status: 'created' });
      expect(a.scan.source).toBe('offline');
      expect(b).toMatchObject({ status: 'rejected', error: { code: 'UNKNOWN_QR' } });

      // The app retries after a timeout: nothing is created twice.
      const again = await call('POST', '/scans/sync', sara, { scans: [queued] });
      expect(again.json().results[0].status).toBe('duplicate');
      const rows = await h.owner<{ count: number }[]>`select count(*)::int from public.scans where id = ${queued.scanId}`;
      expect(rows[0]!.count).toBe(1);
    });

    it('attaches a proof photo once and puts its hash in the audit chain', async () => {
      const body = scanBody(room.qrPayload);
      await call('POST', '/scans', sara, body);
      const boundary = 'x-boundary';
      const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
      const multipart = (data: Buffer) =>
        Buffer.concat([
          Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="p.png"\r\nContent-Type: image/png\r\n\r\n`),
          data,
          Buffer.from(`\r\n--${boundary}--\r\n`),
        ]);
      const upload = (user: User, data: Buffer) =>
        h.app.inject({
          method: 'POST',
          url: `/scans/${body.scanId}/photo`,
          headers: { ...user.auth, 'content-type': `multipart/form-data; boundary=${boundary}` },
          payload: multipart(data),
        });

      expect((await upload(omar, png)).statusCode).toBe(404);
      const res = await upload(sara, png);
      expect(res.statusCode).toBe(200);
      expect(res.json().photoUrl).toContain('scan-photos');
      expect((await upload(sara, png)).statusCode).toBe(200); // same photo again: fine
      expect((await upload(sara, Buffer.concat([png, Buffer.from('00', 'hex')]))).statusCode).toBe(409);

      const [entry] = await h.owner`select payload from public.audit_log where scan_id = ${body.scanId} and action = 'scan.photo_attached'`;
      expect(entry!.payload.photo_sha256).toBe(res.json().photoSha256);
    });

    it('returns one scan to its owner or an admin only', async () => {
      const body = scanBody(room.qrPayload);
      await call('POST', '/scans', sara, body);
      expect((await call('GET', `/scans/${body.scanId}`, sara)).json().id).toBe(body.scanId);
      expect((await call('GET', `/scans/${body.scanId}`, admin)).statusCode).toBe(200);
      expect((await call('GET', `/scans/${body.scanId}`, omar)).statusCode).toBe(404);
    });

    it('staff only ever see their own scans (RLS)', async () => {
      const mine = (await call('GET', '/scans/my', omar)).json();
      expect(mine.items.every((s: { userId: string }) => s.userId === omar.id)).toBe(true);
      expect((await call('GET', '/scans', omar)).statusCode).toBe(403);
      const all = (await call('GET', `/scans?roomId=${room.id}&pageSize=100`, admin)).json();
      expect(all.items.length).toBeGreaterThanOrEqual(3);
    });

    it('a recorded cleaning cannot be edited, even directly in the database as its author', async () => {
      const body = scanBody(room.qrPayload);
      await call('POST', '/scans', sara, body);
      const error = await h.owner
        .begin(async (tx) => {
          await tx`select set_config('role','authenticated',true), set_config('request.jwt.claims', ${JSON.stringify({ sub: sara.id, user_role: 'staff' })}, true)`;
          await tx`update public.scans set scanned_at = now() - interval '1 hour' where id = ${body.scanId}`;
        })
        .catch((e: Error) => e);
      expect(error).toBeInstanceOf(Error);
    });
  });

  describe('audit chain', () => {
    it('verifies, and detects tampering with any row', async () => {
      const ok = (await call('GET', '/audit/verify', admin)).json();
      expect(ok).toMatchObject({ valid: true, brokenAtId: null });
      expect(ok.checked).toBeGreaterThan(3);
      expect((await call('GET', '/audit/verify', sara)).statusCode).toBe(403);

      // Normal writes are blocked outright…
      await expect(h.owner`update public.audit_log set action = 'scan.created' where id = 1`).rejects.toThrow(/append-only/);
      // …and someone with superuser powers who bypasses the trigger is caught by the hashes.
      await h.owner.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update public.audit_log set payload = payload || '{"checklist":[]}' where id = 2`;
      });
      const broken = (await call('GET', '/audit/verify', admin)).json();
      expect(broken).toMatchObject({ valid: false, brokenAtId: 2 });
    });

    it('lists the trail with room and staff context', async () => {
      const page = (await call('GET', '/audit?pageSize=5', admin)).json();
      expect(page.items[0]).toHaveProperty('hash');
      expect(page.items[0].prevHash).toHaveLength(64);
    });
  });

  describe('reports & notifications', () => {
    it('summarises today and lists overdue windows', async () => {
      const late = await createRoom('Lobby', 0);
      await assign(late.id, omar, localHm(-120), localHm(-60) === '00:00' ? '00:01' : localHm(-60));
      const s = (await call('GET', '/reports/summary', admin)).json();
      expect(s.cleaningsToday).toBeGreaterThan(0);
      expect(s.floors.length).toBeGreaterThan(1);

      const from = new Date(Date.now() - 86_400_000).toISOString();
      const to = new Date(Date.now() + 86_400_000).toISOString();
      const overdue = (await call('GET', `/reports/overdue?from=${from}&to=${to}`, admin)).json();
      if (localHm(-120) !== '00:00') expect(overdue.some((g: { roomId: string }) => g.roomId === late.id)).toBe(true);
    });

    it('pushes each overdue window exactly once', async () => {
      await call('PUT', '/auth/me/push-token', omar, { token: 'ExponentPushToken[omar]' });
      const first = await h.notifier.tick();
      const second = await h.notifier.tick();
      expect(second).toBe(0);
      if (localHm(-120) !== '00:00') {
        expect(first).toBeGreaterThan(0);
        expect(h.pushed.some((m) => m.to === 'ExponentPushToken[omar]' && /Lobby/.test(m.title))).toBe(true);
      }
    });

    it('exports proof as CSV and PDF for a room and period', async () => {
      const room = await createRoom('Proof Room', 5);
      await assign(room.id, sara);
      await call('POST', '/scans', sara, scanBody(room.qrPayload));
      const from = new Date(Date.now() - 86_400_000).toISOString();
      const to = new Date(Date.now() + 60_000).toISOString();

      const csv = await call('GET', `/reports/proof?roomId=${room.id}&from=${from}&to=${to}&format=csv`, admin);
      expect(csv.statusCode).toBe(200);
      expect(csv.headers['content-disposition']).toContain('proof-proof-room');
      const lines = csv.body.trim().split('\r\n');
      expect(lines).toHaveLength(2);
      expect(lines[1]).toMatch(/[0-9a-f]{64}$/);

      const pdf = await call('GET', `/reports/proof?roomId=${room.id}&from=${from}&to=${to}&format=pdf`, admin);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect(pdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
      expect((await call('GET', `/reports/proof?from=${from}&to=${to}`, sara)).statusCode).toBe(403);
    });
  });
});
