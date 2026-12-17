import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorMessage, keys } from '@/lib/core';
import type { Frequency, Profile, Room, Schedule } from '@/lib/types';

export const useRooms = () => useQuery({ queryKey: keys.rooms, queryFn: () => api.get<Room[]>('/rooms') });
export const useStaff = () => useQuery({ queryKey: keys.staff, queryFn: () => api.get<Profile[]>('/staff'), staleTime: 5 * 60_000 });

export interface RoomInput {
  name: string;
  floor: number;
  area: string;
  checklist: string[];
}

export interface ScheduleInput {
  assignedTo: string;
  frequency: Frequency;
  weekday: number | null;
  windowStart: string;
  windowEnd: string;
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: keys.rooms });
    void qc.invalidateQueries({ queryKey: keys.summary });
  };
}

export function useSaveRoom() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<RoomInput> & { id?: string; isActive?: boolean; regenerateQr?: boolean }) =>
      id ? api.patch<Room>(`/rooms/${id}`, body) : api.post<Room>('/rooms', body),
    onSuccess: (room, vars) => {
      done();
      toast.success(vars.regenerateQr ? `New QR for ${room.name} — print and replace the old sticker` : vars.id ? `${room.name} updated` : `${room.name} created`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export function useSaveSchedule() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: ({ id, roomId, ...body }: Partial<ScheduleInput> & { id?: string; roomId?: string; isActive?: boolean }) =>
      id ? api.patch<Schedule>(`/schedules/${id}`, body) : api.post<Schedule>(`/rooms/${roomId}/schedules`, body),
    onSuccess: (_s, vars) => {
      done();
      toast.success(vars.isActive === false ? 'Schedule deactivated' : vars.id ? 'Schedule updated' : 'Schedule added');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export const FREQ_LABEL: Record<Frequency, string> = { daily: 'Daily', weekdays: 'Sun–Thu', weekly: 'Weekly' };
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const scheduleLabel = (s: Pick<Schedule, 'frequency' | 'weekday'>) =>
  s.frequency === 'weekly' ? `Every ${WEEKDAYS[s.weekday ?? 0]}` : FREQ_LABEL[s.frequency];
