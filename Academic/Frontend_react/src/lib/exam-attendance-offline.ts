import { markExaminationAttendance } from '@/services/api';

/**
 * Offline queue for manual examination attendance.
 *
 * When the device is offline (or a request fails due to connectivity), the
 * submission is persisted to localStorage and replayed automatically when the
 * connection returns. The backend upserts attendance per
 * list/room/date/session/student, so replaying a queued batch can never create
 * duplicates. The original recording time is kept via `recordedAt`.
 */

export type ExamAttendancePayload = {
  examinationListId: string;
  roomId: string;
  examDate: string;
  session?: string;
  sessionCode?: string;
  records: Array<{ studentId: string; status: string; notes?: string }>;
  manualAttendance?: boolean;
  reason?: string;
  recordedAt?: string;
};

export type ExamAttendanceQueueItem = {
  id: string;
  createdAt: string;
  attempts: number;
  lastError?: string;
  payload: ExamAttendancePayload;
};

const STORAGE_KEY = 'shuleplus.exam.attendance.offline.v1';
const EVENT = 'shuleplus:exam-attendance-queue';

function read(): ExamAttendanceQueueItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(items: ExamAttendanceQueueItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** Stable key so re-submitting the same room/session replaces the queued batch. */
function dedupeKey(payload: ExamAttendancePayload) {
  return `${payload.examinationListId}|${payload.roomId}|${payload.examDate}|${payload.sessionCode || payload.session || ''}`;
}

export function getAttendanceQueue(): ExamAttendanceQueueItem[] {
  return read();
}

export function enqueueAttendance(payload: ExamAttendancePayload): ExamAttendanceQueueItem {
  const items = read();
  const key = dedupeKey(payload);
  const filtered = items.filter((i) => dedupeKey(i.payload) !== key);
  const item: ExamAttendanceQueueItem = {
    id: `${key}|${Date.now()}`,
    createdAt: new Date().toISOString(),
    attempts: 0,
    payload: { ...payload, recordedAt: payload.recordedAt || new Date().toISOString() },
  };
  filtered.push(item);
  write(filtered);
  return item;
}

export function removeAttendanceQueueItem(id: string) {
  write(read().filter((i) => i.id !== id));
}

function markFailure(id: string, error: string) {
  write(read().map((i) => (i.id === id ? { ...i, attempts: i.attempts + 1, lastError: error } : i)));
}

export function subscribeAttendanceQueue(listener: () => void): () => void {
  const handler = () => listener();
  window.addEventListener(EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

/** Try to flush the queue. Returns counts of synced / remaining items. */
export async function flushAttendanceQueue(): Promise<{ synced: number; remaining: number }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { synced: 0, remaining: read().length };
  }
  let synced = 0;
  for (const item of read()) {
    try {
      await markExaminationAttendance(item.payload as any);
      removeAttendanceQueueItem(item.id);
      synced += 1;
    } catch (e: any) {
      const status = e?.response?.status;
      // 4xx (validation/permission) will never succeed on retry — drop it so it
      // does not block the rest of the queue. Network/5xx stay for a retry.
      if (status && status >= 400 && status < 500) {
        removeAttendanceQueueItem(item.id);
      } else {
        markFailure(item.id, e?.response?.data?.message || e?.message || 'Sync failed');
      }
    }
  }
  return { synced, remaining: read().length };
}
