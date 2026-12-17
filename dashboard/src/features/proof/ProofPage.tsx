import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Camera, CheckCircle2, CloudOff, Download, FileText, Link2, Loader2, ShieldAlert, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Segmented, Select, Skeleton } from '@/components/ui';
import { api, cn, errorMessage, keys } from '@/lib/core';
import { addDays, fmtDay, fmtDayShort, fmtTime, startOfDay, toDateInput } from '@/lib/format';
import type { AuditEntry, ChainVerification, OverdueGroup, Page, Scan } from '@/lib/types';
import { useRooms, useStaff } from '@/features/rooms/api';

type Preset = 'today' | '7d' | '30d' | 'custom';

function rangeOf(preset: Preset, from: string, to: string) {
  const today = startOfDay(new Date());
  if (preset === 'today') return { from: today, to: addDays(today, 1) };
  if (preset === '7d') return { from: addDays(today, -6), to: addDays(today, 1) };
  if (preset === '30d') return { from: addDays(today, -29), to: addDays(today, 1) };
  return { from: new Date(`${from}T00:00:00`), to: addDays(new Date(`${to}T00:00:00`), 1) };
}

const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;

export default function ProofPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'overdue' ? 'overdue' : 'trail';
  const rooms = useRooms();
  const staff = useStaff();
  const [roomId, setRoomId] = useState(params.get('room') ?? '');
  const [userId, setUserId] = useState('');
  const [preset, setPreset] = useState<Preset>('7d');
  const [from, setFrom] = useState(toDateInput(addDays(new Date(), -6)));
  const [to, setTo] = useState(toDateInput(new Date()));
  const [page, setPage] = useState(1);
  const [chain, setChain] = useState<ChainVerification | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'csv' | null>(null);
  const [openScan, setOpenScan] = useState<string | null>(null);

  const range = useMemo(() => rangeOf(preset, from, to), [preset, from, to]);
  const q = { roomId: roomId || undefined, userId: userId || undefined, from: range.from.toISOString(), to: range.to.toISOString() };
  useEffect(() => setPage(1), [roomId, userId, preset, from, to]);

  const audit = useQuery({
    queryKey: keys.audit({ ...q, page }),
    queryFn: () => api.get<Page<AuditEntry>>('/audit', { ...q, page, pageSize: 25 }),
    enabled: tab === 'trail',
    placeholderData: (prev) => prev,
  });
  const overdue = useQuery({
    queryKey: keys.overdue(q),
    queryFn: () => api.get<OverdueGroup[]>('/reports/overdue', { from: q.from, to: q.to }),
    enabled: tab === 'overdue',
  });

  const verify = async () => {
    setVerifying(true);
    try {
      const v = await api.get<ChainVerification>('/audit/verify');
      setChain(v);
      if (v.valid) toast.success(`Audit chain intact — ${v.checked} entries verified`);
      else toast.error(`Audit chain broken at entry #${v.brokenAtId}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setVerifying(false);
    }
  };

  const exportProof = async (format: 'pdf' | 'csv') => {
    setExporting(format);
    try {
      const { name } = await api.download('/reports/proof', { roomId: q.roomId, from: q.from, to: q.to, format }, `proof.${format}`);
      toast.success(`Downloaded ${name}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setExporting(null);
    }
  };

  const roomName = rooms.data?.find((r) => r.id === roomId)?.name;
  const overdueRows = (overdue.data ?? []).filter((g) => !roomId || g.roomId === roomId);

  return (
    <div>
      <PageHeader
        title="Proof trail"
        description="Every cleaning, its photo and checklist, chained into a tamper-evident audit log."
        actions={
          <>
            <Button variant="secondary" icon={verifying ? Loader2 : ShieldCheck} onClick={verify} disabled={verifying}>
              Verify chain
            </Button>
            <Button variant="secondary" icon={FileText} loading={exporting === 'csv'} onClick={() => void exportProof('csv')}>
              CSV
            </Button>
            <Button icon={Download} loading={exporting === 'pdf'} onClick={() => void exportProof('pdf')}>
              Export proof{roomName ? ` · ${roomName}` : ''}
            </Button>
          </>
        }
      />

      {chain ? (
        <div
          role="status"
          className={cn(
            'mb-4 flex items-center gap-3 rounded-xl border px-4 py-3',
            chain.valid ? 'border-accent/40 bg-accent-soft text-accent-text' : 'border-danger/50 bg-danger-soft text-danger',
          )}
        >
          {chain.valid ? <ShieldCheck className="size-5 shrink-0" /> : <ShieldAlert className="size-5 shrink-0" />}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              {chain.valid ? `Chain intact — ${chain.checked} entries, no edits or gaps` : `Chain broken at entry #${chain.brokenAtId} — a record was changed or removed`}
            </p>
            <p className="tabular truncate text-xs opacity-80">head {chain.headHash}</p>
          </div>
          <button onClick={() => setChain(null)} aria-label="Dismiss" className="rounded p-1 hover:bg-black/5">
            <X className="size-4" />
          </button>
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented
          label="View"
          value={tab}
          onChange={(v) => setParams((p) => (v === 'overdue' ? (p.set('tab', 'overdue'), p) : (p.delete('tab'), p)))}
          options={[
            { value: 'trail', label: 'Audit trail' },
            { value: 'overdue', label: 'Overdue & missed' },
          ]}
        />
        <Select aria-label="Room" value={roomId} onChange={(e) => setRoomId(e.target.value)} className="w-52">
          <option value="">All rooms</option>
          {rooms.data?.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} · F{r.floor}
            </option>
          ))}
        </Select>
        {tab === 'trail' ? (
          <Select aria-label="Staff" value={userId} onChange={(e) => setUserId(e.target.value)} className="w-44">
            <option value="">All staff</option>
            {staff.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        ) : null}
        <Select aria-label="Period" value={preset} onChange={(e) => setPreset(e.target.value as Preset)} className="w-40">
          <option value="today">Today</option>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="custom">Custom…</option>
        </Select>
        {preset === 'custom' ? (
          <div className="flex items-center gap-2">
            <Input type="date" aria-label="From" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-40" />
            <span className="text-muted">→</span>
            <Input type="date" aria-label="To" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="w-40" />
          </div>
        ) : null}
      </div>

      {tab === 'trail' ? (
        audit.isError ? (
          <ErrorState message={errorMessage(audit.error)} onRetry={() => void audit.refetch()} />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left">
                <thead className="border-b border-line bg-surface-2/60 text-xs text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">#</th>
                    <th className="px-3 py-3 font-medium">When</th>
                    <th className="px-3 py-3 font-medium">Event</th>
                    <th className="px-3 py-3 font-medium">Room</th>
                    <th className="px-3 py-3 font-medium">Staff</th>
                    <th className="px-3 py-3 font-medium">Details</th>
                    <th className="px-4 py-3 font-medium">Hash chain</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {audit.isPending
                    ? [0, 1, 2, 3, 4, 5, 6].map((i) => (
                        <tr key={i}>
                          <td colSpan={7} className="px-4 py-2.5">
                            <Skeleton className="h-9" />
                          </td>
                        </tr>
                      ))
                    : audit.data.items.map((a) => <AuditRow key={a.id} a={a} broken={chain?.brokenAtId === a.id} onOpen={() => a.scanId && setOpenScan(a.scanId)} />)}
                </tbody>
              </table>
            </div>
            {audit.data && audit.data.items.length === 0 ? (
              <EmptyState icon={ShieldCheck} title="No entries" message="No cleanings were recorded for these filters." />
            ) : null}
            {audit.data && (page > 1 || audit.data.hasMore) ? (
              <div className="flex items-center justify-between border-t border-line px-4 py-3 text-[13px] text-muted">
                <span>Page {page}</span>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                    Newer
                  </Button>
                  <Button variant="secondary" size="sm" disabled={!audit.data.hasMore} onClick={() => setPage((p) => p + 1)}>
                    Older
                  </Button>
                </div>
              </div>
            ) : null}
          </Card>
        )
      ) : overdue.isError ? (
        <ErrorState message={errorMessage(overdue.error)} onRetry={() => void overdue.refetch()} />
      ) : (
        <Card className="overflow-hidden">
          {overdue.isPending ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-14" />
              ))}
            </div>
          ) : overdueRows.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="No missed cleanings" message="Every window in this period was cleaned on time." />
          ) : (
            <ul className="divide-y divide-line">
              {overdueRows.map((g) => (
                <li key={g.scheduleId} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <span className={cn('grid size-10 place-items-center rounded-xl', g.missed.length ? 'bg-danger-soft text-danger' : 'bg-warning-soft text-warning')}>
                    <AlertTriangle className="size-5" />
                  </span>
                  <div className="min-w-48 flex-1">
                    <p className="font-semibold">
                      {g.roomName} <span className="font-normal text-muted">· Floor {g.floor}</span>
                    </p>
                    <p className="text-xs text-muted">
                      <span className="tabular">{g.window}</span> · {g.assigneeName}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {g.missed.map((m) => (
                      <Badge key={m.day} tone="danger">
                        {m.status === 'overdue' ? 'Overdue today' : `Missed ${fmtDayShort(m.start)}`}
                      </Badge>
                    ))}
                    {g.lateCount ? <Badge tone="warning">{g.lateCount} late</Badge> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <ScanDrawer id={openScan} onClose={() => setOpenScan(null)} />
    </div>
  );
}

function AuditRow({ a, broken, onOpen }: { a: AuditEntry; broken: boolean; onOpen: () => void }) {
  const p = a.payload as { source?: string; checklist?: { done: boolean }[]; photo_sha256?: string };
  const done = p.checklist?.filter((c) => c.done).length ?? 0;
  const isPhoto = a.action === 'scan.photo_attached';
  return (
    <tr onClick={onOpen} className={cn('cursor-pointer transition-colors hover:bg-surface-2/50', broken && 'bg-danger-soft')}>
      <td className="tabular px-4 py-3 text-xs text-subtle">{a.id}</td>
      <td className="px-3 py-3">
        <p className="tabular text-[13px] font-medium">{fmtTime(a.scannedAt ?? a.createdAt)}</p>
        <p className="text-xs text-subtle">{fmtDayShort(a.scannedAt ?? a.createdAt)}</p>
      </td>
      <td className="px-3 py-3">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium">
          {isPhoto ? <Camera className="size-4 text-muted" /> : <Sparkles className="size-4 text-accent-text" />}
          {isPhoto ? 'Photo attached' : 'Cleaning recorded'}
        </span>
      </td>
      <td className="px-3 py-3 text-[13px]">
        {a.roomName ? (
          <>
            {a.roomName} <span className="text-muted">· F{a.floor}</span>
          </>
        ) : (
          '—'
        )}
      </td>
      <td className="px-3 py-3">
        {a.actorName ? (
          <span className="inline-flex items-center gap-2 text-[13px]">
            <Avatar name={a.actorName} size={22} />
            {a.actorName.split(' ')[0]}
          </span>
        ) : null}
      </td>
      <td className="px-3 py-3">
        <div className="flex flex-wrap gap-1.5">
          {p.checklist?.length ? <Badge tone={done === p.checklist.length ? 'success' : 'neutral'}>{`${done}/${p.checklist.length} tasks`}</Badge> : null}
          {p.source === 'offline' ? (
            <Badge tone="info" icon={CloudOff}>
              offline
            </Badge>
          ) : null}
          {p.photo_sha256 ? <span className="tabular text-xs text-muted">sha256 {p.photo_sha256.slice(0, 10)}…</span> : null}
        </div>
      </td>
      <td className="px-4 py-3">
        <span className="tabular inline-flex items-center gap-1.5 text-xs text-subtle" title={`prev ${a.prevHash}\nhash ${a.hash}`}>
          {short(a.prevHash)}
          <Link2 className="size-3" />
          <span className="font-semibold text-fg">{short(a.hash)}</span>
        </span>
      </td>
    </tr>
  );
}

function ScanDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const scan = useQuery({ queryKey: keys.scan(id ?? ''), queryFn: () => api.get<Scan>(`/scans/${id}`), enabled: !!id });
  useEffect(() => {
    if (!id) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [id, onClose]);
  if (!id) return null;
  const s = scan.data;
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/35" onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-label="Cleaning details" className="relative flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-line bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-base font-semibold">Cleaning details</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-subtle hover:bg-surface-2">
            <X className="size-4" />
          </button>
        </div>
        {scan.isPending ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-48" />
            <Skeleton className="h-24" />
          </div>
        ) : scan.isError || !s ? (
          <ErrorState message={errorMessage(scan.error)} />
        ) : (
          <div className="space-y-5 p-5">
            <div>
              <p className="font-mono text-[11px] tracking-widest text-subtle uppercase">Floor {s.floor}</p>
              <p className="font-display text-2xl font-bold">{s.roomName}</p>
              <p className="text-muted">
                {s.userName} · {fmtDay(s.scannedAt)}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-[13px]">
              <div className="rounded-lg bg-surface-2 p-3">
                <dt className="text-xs text-muted">Scanned at the door</dt>
                <dd className="tabular text-lg font-semibold">{fmtTime(s.scannedAt)}</dd>
              </div>
              <div className="rounded-lg bg-surface-2 p-3">
                <dt className="text-xs text-muted">{s.source === 'offline' ? 'Synced (was offline)' : 'Received by server'}</dt>
                <dd className="tabular text-lg font-semibold">{fmtTime(s.syncedAt)}</dd>
              </div>
            </dl>
            {s.photoUrl ? (
              <figure>
                <img src={s.photoUrl} alt={`Proof photo of ${s.roomName}`} className="w-full rounded-xl border border-line object-cover" />
                <figcaption className="tabular mt-1.5 truncate text-[11px] text-subtle">sha256 {s.photoSha256}</figcaption>
              </figure>
            ) : (
              <p className="rounded-lg border border-dashed border-line p-3 text-center text-[13px] text-subtle">No photo attached</p>
            )}
            {s.checklist.length ? (
              <ul className="space-y-1.5">
                {s.checklist.map((c) => (
                  <li key={c.label} className={cn('flex items-center gap-2 text-[13px]', !c.done && 'text-subtle line-through')}>
                    <CheckCircle2 className={cn('size-4', c.done ? 'text-accent-text' : 'text-line')} />
                    {c.label}
                  </li>
                ))}
              </ul>
            ) : null}
            {s.note ? <p className="rounded-lg bg-warning-soft p-3 text-[13px] text-warning">“{s.note}”</p> : null}
            <p className="tabular text-[11px] break-all text-subtle">scan id {s.id}</p>
          </div>
        )}
      </aside>
    </div>,
    document.body,
  );
}
