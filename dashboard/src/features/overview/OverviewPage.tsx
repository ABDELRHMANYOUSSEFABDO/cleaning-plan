import { AlertTriangle, Camera, CheckCircle2, CloudOff, DoorOpen, Radio, Sparkles, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Avatar, Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui';
import { cn, errorMessage } from '@/lib/core';
import { fmtDay, fmtTime } from '@/lib/format';
import type { RoomStatus, Scan, Summary } from '@/lib/types';
import { useFeed, useLiveScans, useSummary } from './api';

export const STATUS_STYLE: Record<RoomStatus, { label: string; tile: string; dot: string }> = {
  overdue: { label: 'Overdue', tile: 'border-danger/60 bg-danger-soft text-danger', dot: 'bg-danger' },
  due: { label: 'Due now', tile: 'border-warning/50 bg-warning-soft text-warning', dot: 'bg-warning' },
  upcoming: { label: 'Later today', tile: 'border-info/40 bg-info-soft text-info', dot: 'bg-info' },
  done: { label: 'Done', tile: 'border-accent/50 bg-accent-soft text-accent-text', dot: 'bg-accent' },
  off: { label: 'Not today', tile: 'border-line bg-surface-2 text-subtle', dot: 'bg-subtle' },
};

export default function OverviewPage() {
  const { live, lastId } = useLiveScans();
  const summary = useSummary(live);
  const feed = useFeed(live);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Today"
        description={fmtDay(new Date())}
        actions={
          <span className={cn('inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium', live ? 'border-accent/40 bg-accent-soft text-accent-text' : 'border-line text-muted')}>
            <span className={cn('size-2 rounded-full', live ? 'animate-pulse-soft bg-accent' : 'bg-subtle')} />
            {live ? 'Live' : 'Auto-refresh'}
          </span>
        }
      />

      {summary.isError ? (
        <ErrorState message={errorMessage(summary.error)} onRetry={() => void summary.refetch()} />
      ) : (
        <Kpis s={summary.data} />
      )}

      <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Floor map"
              description="Every room, coloured by its most urgent window today"
              actions={
                <div className="hidden gap-3 text-xs text-muted sm:flex">
                  {(['overdue', 'due', 'upcoming', 'done'] as const).map((k) => (
                    <span key={k} className="inline-flex items-center gap-1.5">
                      <span className={cn('size-2 rounded-full', STATUS_STYLE[k].dot)} />
                      {STATUS_STYLE[k].label}
                    </span>
                  ))}
                </div>
              }
            />
            <div className="space-y-5 px-5 pb-5">
              {summary.isPending
                ? [0, 1].map((i) => (
                    <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-6">
                      {[0, 1, 2, 3, 4, 5].map((j) => (
                        <Skeleton key={j} className="h-20 rounded-xl" />
                      ))}
                    </div>
                  ))
                : summary.data?.floors.map((f) => (
                    <div key={f.floor}>
                      <p className="mb-2 font-mono text-[11px] font-semibold tracking-widest text-subtle uppercase">Floor {f.floor}</p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-6">
                        {f.rooms.map((r) => (
                          <div key={r.id} className={cn('flex min-h-20 flex-col justify-between rounded-xl border p-3 transition-colors', STATUS_STYLE[r.status].tile)}>
                            <p className="text-[13px] leading-tight font-semibold text-fg">{r.name}</p>
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-medium">{STATUS_STYLE[r.status].label}</span>
                              {r.assigneeName ? <Avatar name={r.assigneeName} size={20} /> : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Overdue now"
              description="Windows that closed today without a scan"
              actions={
                <Link to="/proof?tab=overdue" className="text-[13px] font-medium text-accent-text hover:underline">
                  Overdue report →
                </Link>
              }
            />
            {summary.isPending ? (
              <div className="space-y-2 px-5 pb-5">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            ) : summary.data && summary.data.overdue.length > 0 ? (
              <ul className="divide-y divide-line border-t border-line">
                {summary.data.overdue.map((o) => (
                  <li key={o.scheduleId} className="flex items-center gap-3 px-5 py-3">
                    <span className="grid size-9 place-items-center rounded-lg bg-danger-soft text-danger">
                      <AlertTriangle className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {o.roomName} <span className="font-normal text-muted">· Floor {o.floor}</span>
                      </p>
                      <p className="text-xs text-muted">
                        Window {fmtTime(o.start)}–{fmtTime(o.end)} · {o.assigneeName}
                      </p>
                    </div>
                    <Badge tone="danger">closed {fmtTime(o.end)}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={CheckCircle2} title="Nothing overdue" message="Every window that closed today was cleaned." />
            )}
          </Card>
        </div>

        <Card className="xl:sticky xl:top-8 xl:self-start">
          <CardHeader title="Live scan feed" description="Cleanings as they are confirmed — including offline syncs" />
          {feed.isPending ? (
            <div className="space-y-3 px-5 pb-5">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-14" />
              ))}
            </div>
          ) : feed.isError ? (
            <ErrorState message={errorMessage(feed.error)} onRetry={() => void feed.refetch()} />
          ) : feed.data.items.length === 0 ? (
            <EmptyState icon={Radio} title="No scans yet" message="Cleanings appear here the moment staff scan a room." />
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {feed.data.items.map((s) => (
                <FeedItem key={s.id} scan={s} fresh={s.id === lastId} />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function FeedItem({ scan, fresh }: { scan: Scan; fresh: boolean }) {
  const done = scan.checklist.filter((c) => c.done).length;
  return (
    <li className={cn('flex gap-3 px-5 py-3', fresh && 'animate-slide-in')}>
      <Avatar name={scan.userName} size={34} />
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px]">
          <span className="font-semibold">{scan.userName.split(' ')[0]}</span> cleaned <span className="font-semibold">{scan.roomName}</span>
          <span className="text-muted"> · F{scan.floor}</span>
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="tabular text-xs text-muted">{fmtTime(scan.scannedAt)}</span>
          {scan.checklist.length > 0 ? (
            <Badge tone={done === scan.checklist.length ? 'success' : 'neutral'}>
              {done}/{scan.checklist.length} tasks
            </Badge>
          ) : null}
          {scan.source === 'offline' ? (
            <Badge tone="info" icon={CloudOff}>
              synced {fmtTime(scan.syncedAt)}
            </Badge>
          ) : null}
          {scan.photoSha256 ? (
            <Badge tone="neutral" icon={Camera}>
              photo
            </Badge>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function Kpis({ s }: { s: Summary | undefined }) {
  if (!s) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[118px] rounded-xl" />
        ))}
      </div>
    );
  }
  const pct = s.plannedToday ? Math.round((s.doneToday / s.plannedToday) * 100) : 100;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi icon={Sparkles} label="Cleanings today" value={s.cleaningsToday} foot={`${s.doneToday} of ${s.plannedToday} windows done`} />
      <Kpi
        icon={AlertTriangle}
        label="Overdue / missed"
        value={s.overdueNow}
        tone={s.overdueNow > 0 ? 'danger' : undefined}
        foot={`${s.missedLast7Days} missed in the last 7 days`}
      />
      <Kpi icon={Users} label="Staff on duty" value={s.staffOnDuty} foot={`${s.dueNow} window${s.dueNow === 1 ? '' : 's'} open right now`} />
      <Kpi
        icon={DoorOpen}
        label="Plan completion"
        value={`${pct}%`}
        foot={
          <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-2">
            <span className="block h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
          </span>
        }
      />
    </div>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  foot,
  tone,
}: {
  icon: typeof Sparkles;
  label: string;
  value: ReactNode;
  foot: ReactNode;
  tone?: 'danger';
}) {
  return (
    <Card className={cn('p-5', tone === 'danger' && 'border-danger/50')}>
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-muted">{label}</p>
        <span className={cn('grid size-8 place-items-center rounded-lg', tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-surface-2 text-muted')}>
          <Icon className="size-4" />
        </span>
      </div>
      <p className={cn('tabular mt-2 text-[34px] leading-none font-semibold', tone === 'danger' && 'text-danger')}>{value}</p>
      <div className="mt-2 text-xs text-muted">{foot}</div>
    </Card>
  );
}
