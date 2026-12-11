import {
  AttendanceRecord,
  AttendanceStatus,
  DailyReport,
  MealType,
  SCHEMA_LIMITS,
  ScanMethod,
  SchoolSettings,
  StudentRecord,
} from '../types';
import { sanitizeId } from '../firebase';
import {
  saveSchoolLogo,
  saveStudentPhoto,
} from './photoStore';

export const LOCAL_UID = 'local_device';
const MODE_STORAGE_KEY = 'canteen_workspace_mode';

export type WorkspaceMode = 'cloud' | 'local';

const DB_NAME = 'school_canteen_local_workspace_db';
const DB_VERSION = 1;
const STORE_SETTINGS = 'settings';
const STORE_STUDENTS = 'students';
const STORE_ATTENDANCE = 'attendance';
const STORE_REPORTS = 'reports';

export function getSavedWorkspaceMode(): WorkspaceMode | null {
  try {
    const val = localStorage.getItem(MODE_STORAGE_KEY);
    if (val === 'local' || val === 'cloud') return val;
    return null;
  } catch {
    return null;
  }
}

export function setSavedWorkspaceMode(mode: WorkspaceMode | null): void {
  try {
    if (mode) localStorage.setItem(MODE_STORAGE_KEY, mode);
    else localStorage.removeItem(MODE_STORAGE_KEY);
  } catch {
    // ignore storage quota
  }
}

function openLocalDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS);
      }
      if (!db.objectStoreNames.contains(STORE_STUDENTS)) {
        db.createObjectStore(STORE_STUDENTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ATTENDANCE)) {
        db.createObjectStore(STORE_ATTENDANCE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_REPORTS)) {
        db.createObjectStore(STORE_REPORTS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function clampText(value: string | undefined | null, maxLen: number, fallback = ''): string {
  const trimmed = (value ?? '').toString().trim();
  const safe = trimmed.length > 0 ? trimmed : fallback;
  return safe.slice(0, maxLen);
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function fetchLocalSchoolSettings(): Promise<SchoolSettings | null> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, 'readonly');
    const req = tx.objectStore(STORE_SETTINGS).get('school');
    req.onsuccess = () => resolve((req.result as SchoolSettings) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalSchoolSettings(
  settings: Omit<SchoolSettings, 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<SchoolSettings> {
  const allowedLogos = ['default', 'emblem_book', 'emblem_crescent', 'custom', 'none'] as const;
  const cleanLogoMode =
    settings.logoMode && (allowedLogos as readonly string[]).includes(settings.logoMode)
      ? settings.logoMode
      : 'default';

  const cleanMeals: MealType[] =
    settings.enabledMeals.length > 0
      ? (settings.enabledMeals.slice(0, 3) as MealType[])
      : ['lunch'];

  const record: SchoolSettings = {
    ownerId: LOCAL_UID,
    schoolName: clampText(settings.schoolName, SCHEMA_LIMITS.schoolName, 'ثانوية نموذجية'),
    wilaya: clampText(settings.wilaya, SCHEMA_LIMITS.wilaya, 'مديرية التربية'),
    academicYear: clampText(settings.academicYear, SCHEMA_LIMITS.academicYear, '2026/2027'),
    supervisorName: clampText(settings.supervisorName, SCHEMA_LIMITS.supervisorName, 'مشرف التربية'),
    advisorName: clampText(settings.advisorName, SCHEMA_LIMITS.advisorName, ''),
    bursarName: clampText(settings.bursarName, SCHEMA_LIMITS.bursarName, ''),
    regimeMode: settings.regimeMode,
    enabledMeals: cleanMeals,
    absenceAlertThreshold: Math.min(20, Math.max(1, Math.round(settings.absenceAlertThreshold || 3))),
    logoMode: cleanLogoMode,
    pinHash: clampText(settings.pinHash, 128, ''),
    updatedAt: Date.now(),
  };

  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).put(record, 'school');
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function fetchLocalStudents(): Promise<StudentRecord[]> {
  return getAllFromStore<StudentRecord>(STORE_STUDENTS);
}

export async function upsertLocalStudentsBatch(
  items: Array<Omit<StudentRecord, 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_STUDENTS, 'readwrite');
    const store = tx.objectStore(STORE_STUDENTS);
    const now = Date.now();
    for (const item of items) {
      const studentId = sanitizeId(item.id);
      const record: StudentRecord = {
        id: studentId,
        ownerId: LOCAL_UID,
        matricule: clampText(item.matricule, SCHEMA_LIMITS.matricule, studentId),
        lastName: clampText(item.lastName, SCHEMA_LIMITS.lastName, 'بدون لقب'),
        firstName: clampText(item.firstName, SCHEMA_LIMITS.firstName, 'بدون اسم'),
        birthDate: clampText(item.birthDate, SCHEMA_LIMITS.birthDate, ''),
        gender: item.gender,
        className: clampText(item.className, SCHEMA_LIMITS.className, 'غير محدد'),
        level: clampText(item.level, SCHEMA_LIMITS.level, ''),
        regime: item.regime,
        cardCode: sanitizeId(item.cardCode).slice(0, SCHEMA_LIMITS.cardCode),
        hasPhoto: Boolean(item.hasPhoto),
        guardianPhone: clampText(item.guardianPhone, SCHEMA_LIMITS.guardianPhone, ''),
        active: Boolean(item.active),
        updatedAt: now,
      };
      store.put(record);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function updateLocalStudentFields(
  studentId: string,
  updates: Partial<StudentRecord>
): Promise<void> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_STUDENTS, 'readwrite');
    const store = tx.objectStore(STORE_STUDENTS);
    const req = store.get(studentId);
    req.onsuccess = () => {
      const current = req.result as StudentRecord | undefined;
      if (!current) return;
      store.put({
        ...current,
        ...updates,
        updatedAt: Date.now(),
      });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeLocalStudent(studentId: string): Promise<void> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_STUDENTS, 'readwrite');
    tx.objectStore(STORE_STUDENTS).delete(studentId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeLocalStudentsBatch(studentIds: string[]): Promise<void> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_STUDENTS, 'readwrite');
    const store = tx.objectStore(STORE_STUDENTS);
    for (const id of studentIds) store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearLocalSchoolRecordsBatch(
  attendanceIds: string[],
  reportIds: string[]
): Promise<void> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_ATTENDANCE, STORE_REPORTS], 'readwrite');
    const attStore = tx.objectStore(STORE_ATTENDANCE);
    const repStore = tx.objectStore(STORE_REPORTS);
    for (const id of attendanceIds) attStore.delete(id);
    for (const id of reportIds) repStore.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function fetchLocalAttendanceRecords(): Promise<AttendanceRecord[]> {
  const rows = await getAllFromStore<AttendanceRecord>(STORE_ATTENDANCE);
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

export async function saveLocalAttendanceEntry(params: {
  studentId: string;
  date: string;
  mealType: MealType;
  status: AttendanceStatus;
  scanMethod: ScanMethod;
  note?: string;
}): Promise<AttendanceRecord> {
  const recordId = sanitizeId(`${params.date}_${params.mealType}_${params.studentId}`);
  const record: AttendanceRecord = {
    id: recordId,
    ownerId: LOCAL_UID,
    studentId: params.studentId,
    date: params.date,
    mealType: params.mealType,
    status: params.status,
    scanMethod: params.scanMethod,
    note: clampText(params.note, SCHEMA_LIMITS.note, ''),
    updatedAt: Date.now(),
  };

  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ATTENDANCE, 'readwrite');
    tx.objectStore(STORE_ATTENDANCE).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function finalizeLocalAbsentBatch(
  entries: Array<{ studentId: string; date: string; mealType: MealType }>
): Promise<void> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ATTENDANCE, 'readwrite');
    const store = tx.objectStore(STORE_ATTENDANCE);
    const now = Date.now();
    for (const entry of entries) {
      const recordId = sanitizeId(`${entry.date}_${entry.mealType}_${entry.studentId}`);
      const record: AttendanceRecord = {
        id: recordId,
        ownerId: LOCAL_UID,
        studentId: entry.studentId,
        date: entry.date,
        mealType: entry.mealType,
        status: 'absent_unjustified',
        scanMethod: 'auto_absent',
        note: '',
        updatedAt: now,
      };
      store.put(record);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function fetchLocalDailyReports(): Promise<DailyReport[]> {
  const rows = await getAllFromStore<DailyReport>(STORE_REPORTS);
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

export async function saveLocalDailyReport(
  report: Omit<DailyReport, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<DailyReport> {
  const reportId = sanitizeId(`${report.date}_${report.mealType}`);
  const record: DailyReport = {
    id: reportId,
    ownerId: LOCAL_UID,
    date: report.date,
    mealType: report.mealType,
    totalEligible: Math.max(0, Math.round(report.totalEligible)),
    presentCount: Math.max(0, Math.round(report.presentCount)),
    absentCount: Math.max(0, Math.round(report.absentCount)),
    justifiedCount: Math.max(0, Math.round(report.justifiedCount)),
    staffMeals: Math.min(1000, Math.max(0, Math.round(report.staffMeals ?? 0))),
    supervisorNotes: clampText(report.supervisorNotes, SCHEMA_LIMITS.supervisorNotes, ''),
    canteenCondition: clampText(report.canteenCondition, SCHEMA_LIMITS.canteenCondition, ''),
    bursarNotified: Boolean(report.bursarNotified),
    updatedAt: Date.now(),
  };

  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_REPORTS, 'readwrite');
    tx.objectStore(STORE_REPORTS).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export interface FullWorkspaceBackupPayload {
  version: number;
  exportedAt: string;
  settings: SchoolSettings | null;
  students: StudentRecord[];
  attendance: AttendanceRecord[];
  reports: DailyReport[];
  photos: Record<string, string>;
  customLogoUrl: string | null;
}

export function exportWorkspaceBackupJson(data: {
  settings: SchoolSettings | null;
  students: StudentRecord[];
  attendance: AttendanceRecord[];
  reports: DailyReport[];
  photos: Record<string, string>;
  customLogoUrl: string | null;
}): void {
  const payload: FullWorkspaceBackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    ...data,
  };
  const blob = new Blob([JSON.stringify(payload)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeName =
    (data.settings?.schoolName || 'canteen')
      .replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, '_')
      .slice(0, 40) || 'canteen';
  anchor.href = url;
  anchor.download = `نسخة_كاملة_المطعم_${safeName}_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export async function parseWorkspaceBackupFile(
  file: File
): Promise<FullWorkspaceBackupPayload> {
  const text = await file.text();
  const parsed = JSON.parse(text) as Partial<FullWorkspaceBackupPayload>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.students)) {
    throw new Error('صيغة ملف النسخة الاحتياطية غير صالحة.');
  }
  return {
    version: Number(parsed.version) || 1,
    exportedAt: String(parsed.exportedAt || ''),
    settings: parsed.settings || null,
    students: Array.isArray(parsed.students) ? parsed.students : [],
    attendance: Array.isArray(parsed.attendance) ? parsed.attendance : [],
    reports: Array.isArray(parsed.reports) ? parsed.reports : [],
    photos:
      parsed.photos && typeof parsed.photos === 'object' ? parsed.photos : {},
    customLogoUrl:
      typeof parsed.customLogoUrl === 'string' &&
      parsed.customLogoUrl.startsWith('data:image/')
        ? parsed.customLogoUrl
        : null,
  };
}

export async function restoreLocalWorkspaceFromBackup(
  payload: FullWorkspaceBackupPayload
): Promise<void> {
  const db = await openLocalDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [STORE_SETTINGS, STORE_STUDENTS, STORE_ATTENDANCE, STORE_REPORTS],
      'readwrite'
    );
    const sStore = tx.objectStore(STORE_SETTINGS);
    const stStore = tx.objectStore(STORE_STUDENTS);
    const attStore = tx.objectStore(STORE_ATTENDANCE);
    const repStore = tx.objectStore(STORE_REPORTS);

    stStore.clear();
    attStore.clear();
    repStore.clear();

    if (payload.settings) {
      sStore.put({ ...payload.settings, ownerId: LOCAL_UID }, 'school');
    }
    for (const st of payload.students) {
      stStore.put({ ...st, ownerId: LOCAL_UID });
    }
    for (const att of payload.attendance) {
      attStore.put({ ...att, ownerId: LOCAL_UID });
    }
    for (const rep of payload.reports) {
      repStore.put({ ...rep, ownerId: LOCAL_UID });
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  if (payload.customLogoUrl) {
    await saveSchoolLogo(payload.customLogoUrl).catch(() => {});
  }
  for (const [studentId, dataUrl] of Object.entries(payload.photos)) {
    if (
      typeof dataUrl === 'string' &&
      dataUrl.startsWith('data:image/') &&
      dataUrl.length < 300000
    ) {
      await saveStudentPhoto(studentId, dataUrl).catch(() => {});
    }
  }
}
