import { AttendanceStatus, MealType, ScanMethod } from '../types';
import { sanitizeId, saveAttendanceEntry } from '../firebase';

const OFFLINE_QUEUE_KEY = 'canteen_offline_attendance_queue_v1';

export interface OfflineScanItem {
  id: string;
  uid: string;
  studentId: string;
  date: string;
  mealType: MealType;
  status: AttendanceStatus;
  scanMethod: ScanMethod;
  note: string;
  queuedAt: number;
}

export function loadOfflineQueue(uid?: string): OfflineScanItem[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineScanItem =>
        Boolean(item && typeof item.id === 'string' && typeof item.uid === 'string') &&
        (!uid || item.uid === uid)
    );
  } catch {
    return [];
  }
}

function writeOfflineQueue(items: OfflineScanItem[]): void {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota error
  }
}

export function enqueueOfflineScan(
  item: Omit<OfflineScanItem, 'id' | 'queuedAt'>
): OfflineScanItem {
  const recordId = sanitizeId(`${item.date}_${item.mealType}_${item.studentId}`);
  const entry: OfflineScanItem = {
    ...item,
    id: recordId,
    queuedAt: Date.now(),
  };
  const current = loadOfflineQueue();
  const filtered = current.filter((x) => !(x.uid === item.uid && x.id === recordId));
  filtered.push(entry);
  writeOfflineQueue(filtered);
  return entry;
}

export function clearOfflineQueue(uid: string): void {
  const remaining = loadOfflineQueue().filter((x) => x.uid !== uid);
  writeOfflineQueue(remaining);
}

export async function flushOfflineScansToFirestore(
  uid: string,
  existingAttendanceIds: Set<string>
): Promise<{ synced: number; remaining: number }> {
  const allItems = loadOfflineQueue();
  const userItems = allItems.filter((x) => x.uid === uid);
  if (userItems.length === 0) {
    return { synced: 0, remaining: 0 };
  }

  let synced = 0;
  const failedItems: OfflineScanItem[] = [];

  for (const item of userItems) {
    try {
      await saveAttendanceEntry(uid, {
        studentId: item.studentId,
        date: item.date,
        mealType: item.mealType,
        status: item.status,
        scanMethod: item.scanMethod,
        note: item.note,
        existsAlready: existingAttendanceIds.has(item.id),
      });
      existingAttendanceIds.add(item.id);
      synced += 1;
    } catch {
      failedItems.push(item);
    }
  }

  const otherUsers = allItems.filter((x) => x.uid !== uid);
  writeOfflineQueue([...otherUsers, ...failedItems]);

  return { synced, remaining: failedItems.length };
}
