import { ArrowLeft, Printer } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Button, Skeleton } from '@/components/ui';
import { useRooms } from './api';
import { QrImage } from './RoomsPage';

/** A4 sheet of door stickers: big QR, room name, floor — 2 × 3 per page. */
export default function PrintPage() {
  const [params] = useSearchParams();
  const ids = new Set((params.get('ids') ?? '').split(',').filter(Boolean));
  const rooms = useRooms();
  const list = (rooms.data ?? []).filter((r) => ids.size === 0 || ids.has(r.id));

  return (
    <div className="min-h-dvh bg-surface-2 print:bg-white">
      <div className="no-print sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-surface px-6 py-3">
        <Link to="/rooms" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-fg">
          <ArrowLeft className="size-4" /> Rooms
        </Link>
        <p className="flex-1 text-center text-[13px] text-muted">
          {list.length} sticker{list.length === 1 ? '' : 's'} · A4 · cut along the lines
        </p>
        <Button icon={Printer} onClick={() => window.print()} disabled={!list.length}>
          Print
        </Button>
      </div>
      <div className="mx-auto grid max-w-[210mm] grid-cols-2 gap-0 bg-white p-[8mm] print:p-0">
        {rooms.isPending
          ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="m-2 h-[85mm]" />)
          : list.map((r) => (
              <div key={r.id} className="flex h-[93mm] break-inside-avoid flex-col items-center justify-center gap-3 border border-dashed border-[#c9d3cd] p-5 text-[#0d1915]">
                <div className="flex items-center gap-2 self-stretch">
                  <img src="/favicon.svg" alt="" className="size-6" />
                  <span className="text-[11px] font-semibold tracking-[0.18em] uppercase">Scan on entry</span>
                  <span className="ml-auto font-mono text-[10px] text-[#82938c]">v{r.qrVersion}</span>
                </div>
                <QrImage payload={r.qrPayload} size={190} />
                <div className="text-center">
                  <p className="font-display text-[22px] leading-tight font-bold">{r.name}</p>
                  <p className="text-[12px] text-[#4f625a]">
                    Floor {r.floor}
                    {r.area ? ` · ${r.area}` : ''}
                  </p>
                </div>
              </div>
            ))}
      </div>
    </div>
  );
}
