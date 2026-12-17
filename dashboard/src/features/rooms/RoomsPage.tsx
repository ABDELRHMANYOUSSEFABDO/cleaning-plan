import { CalendarPlus, Pencil, Plus, Printer, QrCode, RefreshCw, Search } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Badge, Button, Card, Dialog, EmptyState, ErrorState, Field, Input, PageHeader, Segmented, Select, Skeleton, Textarea } from '@/components/ui';
import { cn, errorMessage } from '@/lib/core';
import type { Frequency, Room, Schedule } from '@/lib/types';
import { scheduleLabel, useRooms, useSaveRoom, useSaveSchedule, useStaff, WEEKDAYS } from './api';

export function QrImage({ payload, size = 96, className }: { payload: string; size?: number; className?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let alive = true;
    void QRCode.toString(payload, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#0d1915', light: '#ffffff' } }).then(
      (s) => alive && setSvg(s),
    );
    return () => {
      alive = false;
    };
  }, [payload]);
  return <div className={cn('bg-white', className)} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} aria-label="Room QR code" role="img" />;
}

export default function RoomsPage() {
  const rooms = useRooms();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [floor, setFloor] = useState('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Room | 'new' | null>(null);
  const [scheduling, setScheduling] = useState<{ room: Room; schedule?: Schedule } | null>(null);
  const [regen, setRegen] = useState<Room | null>(null);
  const save = useSaveRoom();

  const floors = useMemo(() => [...new Set((rooms.data ?? []).map((r) => r.floor))].sort((a, b) => a - b), [rooms.data]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rooms.data ?? []).filter(
      (r) => (floor === 'all' || String(r.floor) === floor) && (!q || r.name.toLowerCase().includes(q) || r.area.toLowerCase().includes(q)),
    );
  }, [rooms.data, search, floor]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const print = () => navigate(`/rooms/print?ids=${[...(selected.size ? selected : new Set(visible.map((r) => r.id)))].join(',')}`);

  return (
    <div>
      <PageHeader
        title="Rooms & schedules"
        description="Every room has its own QR sticker. A cleaning only counts after it is scanned on entry."
        actions={
          <>
            <Button variant="secondary" icon={Printer} onClick={print} disabled={!rooms.data?.length}>
              {selected.size ? `Print ${selected.size} QR sticker${selected.size > 1 ? 's' : ''}` : 'Print QR stickers'}
            </Button>
            <Button icon={Plus} onClick={() => setEditing('new')}>
              New room
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search rooms" className="pl-9" aria-label="Search rooms" />
        </div>
        {floors.length > 1 ? (
          <Segmented
            label="Floor"
            value={floor}
            onChange={setFloor}
            options={[{ value: 'all', label: 'All floors' }, ...floors.map((f) => ({ value: String(f), label: `Floor ${f}` }))]}
          />
        ) : null}
      </div>

      {rooms.isError ? (
        <ErrorState message={errorMessage(rooms.error)} onRetry={() => void rooms.refetch()} />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left">
              <thead className="border-b border-line bg-surface-2/60 text-xs text-muted">
                <tr>
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      className="size-4 accent-[var(--accent)]"
                      checked={visible.length > 0 && visible.every((r) => selected.has(r.id))}
                      onChange={(e) => setSelected(e.target.checked ? new Set(visible.map((r) => r.id)) : new Set())}
                    />
                  </th>
                  <th className="px-3 py-3 font-medium">Room</th>
                  <th className="px-3 py-3 font-medium">Schedules</th>
                  <th className="px-3 py-3 font-medium">QR sticker</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rooms.isPending
                  ? [0, 1, 2, 3, 4, 5].map((i) => (
                      <tr key={i}>
                        <td colSpan={6} className="px-4 py-3">
                          <Skeleton className="h-12" />
                        </td>
                      </tr>
                    ))
                  : visible.map((room) => (
                      <tr key={room.id} className={cn('align-top transition-colors hover:bg-surface-2/40', !room.isActive && 'opacity-55')}>
                        <td className="px-4 py-4">
                          <input type="checkbox" aria-label={`Select ${room.name}`} className="size-4 accent-[var(--accent)]" checked={selected.has(room.id)} onChange={() => toggle(room.id)} />
                        </td>
                        <td className="px-3 py-3.5">
                          <p className="font-semibold">{room.name}</p>
                          <p className="text-xs text-muted">
                            Floor {room.floor}
                            {room.area ? ` · ${room.area}` : ''} · {room.checklist.length} checklist items
                          </p>
                        </td>
                        <td className="px-3 py-3.5">
                          <div className="flex flex-wrap gap-1.5">
                            {room.schedules.length === 0 ? <span className="text-xs text-subtle">No schedule yet</span> : null}
                            {room.schedules.map((s) => (
                              <button
                                key={s.id}
                                onClick={() => setScheduling({ room, schedule: s })}
                                className={cn(
                                  'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors hover:border-accent hover:bg-accent-soft',
                                  s.isActive ? 'border-line bg-surface' : 'border-dashed border-line text-subtle line-through',
                                )}
                                title="Edit schedule"
                              >
                                <span className="tabular font-semibold">
                                  {s.windowStart}–{s.windowEnd}
                                </span>
                                <span className="text-muted">{scheduleLabel(s)}</span>
                                <span className="font-medium">{s.assigneeName?.split(' ')[0]}</span>
                              </button>
                            ))}
                            <button
                              onClick={() => setScheduling({ room })}
                              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-line px-2 py-1 text-xs text-muted hover:border-accent hover:text-accent-text"
                            >
                              <CalendarPlus className="size-3.5" /> Add
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-3">
                            <QrImage payload={room.qrPayload} size={44} className="rounded p-0.5 ring-1 ring-line" />
                            <div className="text-xs">
                              <p className="tabular font-semibold">v{room.qrVersion}</p>
                              <button onClick={() => setRegen(room)} className="inline-flex items-center gap-1 text-muted hover:text-danger">
                                <RefreshCw className="size-3" /> Regenerate
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3.5">
                          <Badge tone={room.isActive ? 'success' : 'neutral'} dot>
                            {room.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setEditing(room)}>
                            Edit
                          </Button>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
          {rooms.data && visible.length === 0 ? (
            <EmptyState icon={QrCode} title={rooms.data.length ? 'No rooms match' : 'No rooms yet'} message={rooms.data.length ? 'Try another search or floor.' : 'Create the first room to print its QR sticker.'} />
          ) : null}
        </Card>
      )}

      <RoomDialog room={editing} onClose={() => setEditing(null)} />
      <ScheduleDialog target={scheduling} onClose={() => setScheduling(null)} />
      <Dialog
        open={!!regen}
        onClose={() => setRegen(null)}
        title={`Regenerate QR for ${regen?.name ?? ''}?`}
        description="The current sticker stops working immediately — scans of it are rejected. Print the new sticker and replace the old one."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRegen(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              icon={RefreshCw}
              loading={save.isPending}
              onClick={() => regen && save.mutate({ id: regen.id, regenerateQr: true }, { onSuccess: () => setRegen(null) })}
            >
              Regenerate
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-muted">Offline scans of the old sticker that are still queued on a phone will be rejected when they sync.</p>
      </Dialog>
    </div>
  );
}

function RoomDialog({ room, onClose }: { room: Room | 'new' | null; onClose: () => void }) {
  const save = useSaveRoom();
  const existing = room && room !== 'new' ? room : null;
  const [name, setName] = useState('');
  const [floor, setFloor] = useState('1');
  const [area, setArea] = useState('');
  const [checklist, setChecklist] = useState('');
  const [active, setActive] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!room) return;
    setName(existing?.name ?? '');
    setFloor(String(existing?.floor ?? 1));
    setArea(existing?.area ?? '');
    setChecklist((existing?.checklist ?? ['Empty bins', 'Mop floor']).join('\n'));
    setActive(existing?.isActive ?? true);
    setError(null);
  }, [room, existing]);

  const submit = () => {
    const items = [...new Set(checklist.split('\n').map((s) => s.trim()).filter(Boolean))];
    if (!name.trim()) return setError('Give the room a name');
    if (!/^-?\d+$/.test(floor)) return setError('Floor must be a whole number');
    save.mutate(
      { id: existing?.id, name: name.trim(), floor: Number(floor), area: area.trim(), checklist: items, ...(existing ? { isActive: active } : {}) },
      { onSuccess: onClose },
    );
  };

  return (
    <Dialog
      open={!!room}
      onClose={onClose}
      title={existing ? `Edit ${existing.name}` : 'New room'}
      description={existing ? undefined : 'A unique QR token is generated for the room automatically.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={save.isPending}>
            {existing ? 'Save' : 'Create room'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-[1fr_96px] gap-3">
        <Field label="Name" htmlFor="r-name" error={error}>
          <Input id="r-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Meeting Room C" />
        </Field>
        <Field label="Floor" htmlFor="r-floor">
          <Input id="r-floor" inputMode="numeric" value={floor} onChange={(e) => setFloor(e.target.value)} />
        </Field>
      </div>
      <Field label="Area" htmlFor="r-area" hint="Optional — helps staff find the room">
        <Input id="r-area" value={area} onChange={(e) => setArea(e.target.value)} placeholder="East wing" />
      </Field>
      <Field label="Checklist" htmlFor="r-check" hint="One task per line — shown in the app after a scan">
        <Textarea id="r-check" rows={4} value={checklist} onChange={(e) => setChecklist(e.target.value)} />
      </Field>
      {existing ? (
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Room is active (inactive rooms reject scans and leave the plan)
        </label>
      ) : null}
    </Dialog>
  );
}

function ScheduleDialog({ target, onClose }: { target: { room: Room; schedule?: Schedule } | null; onClose: () => void }) {
  const staff = useStaff();
  const save = useSaveSchedule();
  const s = target?.schedule;
  const [assignedTo, setAssignedTo] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('daily');
  const [weekday, setWeekday] = useState(0);
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('10:00');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setAssignedTo(s?.assignedTo ?? '');
    setFrequency(s?.frequency ?? 'daily');
    setWeekday(s?.weekday ?? 0);
    setStart(s?.windowStart ?? '09:00');
    setEnd(s?.windowEnd ?? '10:00');
    setError(null);
  }, [target, s]);

  const submit = () => {
    if (!assignedTo) return setError('Choose who cleans this room');
    if (end <= start) return setError('The window must end after it starts');
    save.mutate(
      {
        id: s?.id,
        roomId: target!.room.id,
        assignedTo,
        frequency,
        weekday: frequency === 'weekly' ? weekday : null,
        windowStart: start,
        windowEnd: end,
        ...(s && !s.isActive ? { isActive: true } : {}),
      },
      { onSuccess: onClose },
    );
  };

  return (
    <Dialog
      open={!!target}
      onClose={onClose}
      title={s ? 'Edit schedule' : `Schedule for ${target?.room.name ?? ''}`}
      description="When the room must be cleaned, and by whom. Times are local."
      footer={
        <>
          {s?.isActive ? (
            <Button variant="danger" className="mr-auto" loading={save.isPending && save.variables?.isActive === false} onClick={() => save.mutate({ id: s.id, isActive: false }, { onSuccess: onClose })}>
              Deactivate
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={save.isPending && save.variables?.isActive !== false}>
            {s ? (s.isActive ? 'Save' : 'Save & reactivate') : 'Add schedule'}
          </Button>
        </>
      }
    >
      <Field label="Assigned to" htmlFor="s-staff" error={error}>
        <Select id="s-staff" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
          <option value="">Choose staff…</option>
          {staff.data?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Frequency" htmlFor="s-freq">
          <Select id="s-freq" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
            <option value="daily">Every day</option>
            <option value="weekdays">Work days (Sun–Thu)</option>
            <option value="weekly">Once a week</option>
          </Select>
        </Field>
        {frequency === 'weekly' ? (
          <Field label="Day" htmlFor="s-day">
            <Select id="s-day" value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
              {WEEKDAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Window opens" htmlFor="s-start">
          <Input id="s-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Window closes" htmlFor="s-end">
          <Input id="s-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
