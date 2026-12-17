import { occurrencesBetween, resolveOccurrences } from '../../domain/schedule/occurrences.js';
import { dayKey, dayRange } from '../../domain/time/calendar.js';
import type { AppSettings, Clock, PushMessage, PushSender, SystemStore } from '../ports.js';

/**
 * Runs every minute. When a window closes without a scan, the assigned staff
 * member gets exactly one push. `claimOverdueNotice` is an insert-if-absent, so
 * several API instances can run this job without sending duplicates.
 */
export class OverdueNotifier {
  constructor(
    private readonly store: SystemStore,
    private readonly push: PushSender,
    private readonly clock: Clock,
    private readonly settings: AppSettings,
  ) {}

  async tick(): Promise<number> {
    const now = this.clock.now();
    const today = dayKey(now, this.settings.timeZone);
    const schedules = await this.store.activeSchedules();
    const scans = await this.store.scansBetween(dayRange(now, this.settings.timeZone));
    const overdue = resolveOccurrences(occurrencesBetween(schedules, today, today, this.settings), scans, now, this.settings).filter(
      (o) => o.status === 'overdue',
    );
    if (overdue.length === 0) return 0;

    const fresh = [];
    for (const o of overdue) if (await this.store.claimOverdueNotice(o.scheduleId, o.day)) fresh.push(o);
    if (fresh.length === 0) return 0;

    const targets = await this.store.pushTargets(fresh.map((o) => o.assignedTo));
    const rooms = await this.store.roomNames(fresh.map((o) => o.roomId));
    const messages: PushMessage[] = fresh.flatMap((o) => {
      const t = targets.get(o.assignedTo);
      if (!t) return [];
      return [{
        to: t.token,
        title: `${rooms.get(o.roomId) ?? 'A room'} is overdue`,
        body: 'The cleaning window has closed. Scan the room QR as soon as you can.',
        data: { roomId: o.roomId, scheduleId: o.scheduleId },
      }];
    });
    if (messages.length > 0) await this.push.send(messages);
    return messages.length;
  }
}
