import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  AttendanceRecord,
  AttendanceStatus,
  DailyReport,
  MealType,
  SCHEMA_LIMITS,
  ScanMethod,
  SchoolSettings,
  StudentRecord,
} from './types';

const app = initializeApp(firebaseConfig);
let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}
export const db = dbInstance;
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function logoutUser() {
  return signOut(auth);
}

function clampText(value: string | undefined | null, maxLen: number, fallback = ''): string {
  const trimmed = (value ?? '').toString().trim();
  const safe = trimmed.length > 0 ? trimmed : fallback;
  return safe.slice(0, maxLen);
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_');
  const sliced = cleaned.slice(0, 100);
  return sliced.length >= 1 ? sliced : `id_${Date.now()}`;
}

export function buildCardCode(matricule: string, fallbackIndex: number): string {
  const cleanMat = matricule.replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleanMat.length >= 3) {
    return `CAN_${cleanMat}`.slice(0, SCHEMA_LIMITS.cardCode);
  }
  return `CAN_${Date.now().toString(36).toUpperCase()}_${fallbackIndex}`.slice(
    0,
    SCHEMA_LIMITS.cardCode
  );
}

export function buildReissuedCardCode(matricule: string): string {
  const cleanMat = matricule.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 42);
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase() +
    Date.now().toString(36).slice(-2).toUpperCase();
  if (cleanMat.length >= 2) {
    return `CAN_${cleanMat}_${suffix}`.slice(0, SCHEMA_LIMITS.cardCode);
  }
  return `CAN_${Date.now().toString(36).toUpperCase()}_${suffix}`.slice(
    0,
    SCHEMA_LIMITS.cardCode
  );
}

export async function hashSchoolPin(uid: string, pin: string): Promise<string> {
  const input = new TextEncoder().encode(`${uid}:${pin.trim()}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', input);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function fetchSchoolSettings(uid: string): Promise<SchoolSettings | null> {
  const path = `schools/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'schools', uid));
    if (!snap.exists()) return null;
    return snap.data() as SchoolSettings;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSchoolSettings(
  uid: string,
  settings: Omit<SchoolSettings, 'ownerId' | 'createdAt' | 'updatedAt'>,
  isExisting: boolean
): Promise<SchoolSettings> {
  const path = `schools/${uid}`;
  const cleanMeals: MealType[] =
    settings.enabledMeals.length > 0
      ? (settings.enabledMeals.slice(0, 3) as MealType[])
      : ['lunch'];

  const allowedLogos = ['default', 'emblem_book', 'emblem_crescent', 'custom', 'none'] as const;
  const cleanLogoMode =
    settings.logoMode && (allowedLogos as readonly string[]).includes(settings.logoMode)
      ? settings.logoMode
      : 'default';

  const sanitizedBase = {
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
  };

  try {
    const ref = doc(db, 'schools', uid);
    if (!isExisting) {
      const payload = {
        ownerId: uid,
        ...sanitizedBase,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return { ...payload };
    } else {
      await updateDoc(ref, {
        ...sanitizedBase,
        updatedAt: serverTimestamp(),
      });
      return { ownerId: uid, ...sanitizedBase };
    }
  } catch (error) {
    handleFirestoreError(error, isExisting ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function fetchStudents(uid: string): Promise<StudentRecord[]> {
  const path = `schools/${uid}/students`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(1500)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<StudentRecord, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertStudentsBatch(
  uid: string,
  items: Array<Omit<StudentRecord, 'ownerId' | 'createdAt' | 'updatedAt'>>,
  existingIds: Set<string>
): Promise<void> {
  const path = `schools/${uid}/students`;
  const chunkSize = 350;
  try {
    for (let i = 0; i < items.length; i += chunkSize) {
      const slice = items.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of slice) {
        const studentId = sanitizeId(item.id);
        const ref = doc(db, path, studentId);
        const baseFields = {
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
        };

        if (existingIds.has(studentId)) {
          batch.update(ref, {
            ...baseFields,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            ownerId: uid,
            ...baseFields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateStudentFields(
  uid: string,
  studentId: string,
  updates: Partial<
    Pick<
      StudentRecord,
      | 'matricule'
      | 'lastName'
      | 'firstName'
      | 'birthDate'
      | 'gender'
      | 'className'
      | 'level'
      | 'regime'
      | 'cardCode'
      | 'hasPhoto'
      | 'guardianPhone'
      | 'active'
    >
  >
): Promise<void> {
  const path = `schools/${uid}/students/${studentId}`;
  try {
    const cleanUpdates: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.matricule !== undefined) {
      cleanUpdates.matricule = clampText(updates.matricule, SCHEMA_LIMITS.matricule, studentId);
    }
    if (updates.lastName !== undefined) {
      cleanUpdates.lastName = clampText(updates.lastName, SCHEMA_LIMITS.lastName, 'بدون لقب');
    }
    if (updates.firstName !== undefined) {
      cleanUpdates.firstName = clampText(updates.firstName, SCHEMA_LIMITS.firstName, 'بدون اسم');
    }
    if (updates.birthDate !== undefined) {
      cleanUpdates.birthDate = clampText(updates.birthDate, SCHEMA_LIMITS.birthDate, '');
    }
    if (updates.gender !== undefined) cleanUpdates.gender = updates.gender;
    if (updates.className !== undefined) {
      cleanUpdates.className = clampText(updates.className, SCHEMA_LIMITS.className, 'غير محدد');
    }
    if (updates.level !== undefined) {
      cleanUpdates.level = clampText(updates.level, SCHEMA_LIMITS.level, '');
    }
    if (updates.regime !== undefined) cleanUpdates.regime = updates.regime;
    if (updates.cardCode !== undefined) {
      cleanUpdates.cardCode = sanitizeId(updates.cardCode).slice(0, SCHEMA_LIMITS.cardCode);
    }
    if (updates.hasPhoto !== undefined) cleanUpdates.hasPhoto = Boolean(updates.hasPhoto);
    if (updates.guardianPhone !== undefined) {
      cleanUpdates.guardianPhone = clampText(updates.guardianPhone, SCHEMA_LIMITS.guardianPhone, '');
    }
    if (updates.active !== undefined) cleanUpdates.active = Boolean(updates.active);

    await updateDoc(doc(db, `schools/${uid}/students`, studentId), cleanUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeStudent(uid: string, studentId: string): Promise<void> {
  const path = `schools/${uid}/students/${studentId}`;
  try {
    await deleteDoc(doc(db, `schools/${uid}/students`, studentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function removeStudentsBatch(
  uid: string,
  studentIds: string[]
): Promise<void> {
  const path = `schools/${uid}/students`;
  const chunkSize = 350;
  try {
    for (let i = 0; i < studentIds.length; i += chunkSize) {
      const slice = studentIds.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const id of slice) {
        batch.delete(doc(db, path, id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearSchoolRecordsBatch(
  uid: string,
  attendanceIds: string[],
  reportIds: string[]
): Promise<void> {
  const chunkSize = 350;
  try {
    for (let i = 0; i < attendanceIds.length; i += chunkSize) {
      const slice = attendanceIds.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const id of slice) {
        batch.delete(doc(db, `schools/${uid}/attendance`, id));
      }
      await batch.commit();
    }
    for (let i = 0; i < reportIds.length; i += chunkSize) {
      const slice = reportIds.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const id of slice) {
        batch.delete(doc(db, `schools/${uid}/reports`, id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `schools/${uid}/attendance`);
  }
}

export async function fetchAttendanceRecords(uid: string): Promise<AttendanceRecord[]> {
  const path = `schools/${uid}/attendance`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(3000)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        ...(d.data() as Omit<AttendanceRecord, 'id'>),
        id: d.id,
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveAttendanceEntry(
  uid: string,
  params: {
    studentId: string;
    date: string;
    mealType: MealType;
    status: AttendanceStatus;
    scanMethod: ScanMethod;
    note?: string;
    existsAlready: boolean;
  }
): Promise<AttendanceRecord> {
  const recordId = sanitizeId(`${params.date}_${params.mealType}_${params.studentId}`);
  const path = `schools/${uid}/attendance/${recordId}`;
  const cleanNote = clampText(params.note, SCHEMA_LIMITS.note, '');
  try {
    const ref = doc(db, `schools/${uid}/attendance`, recordId);
    if (params.existsAlready) {
      await updateDoc(ref, {
        status: params.status,
        scanMethod: params.scanMethod,
        note: cleanNote,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        studentId: params.studentId,
        date: params.date,
        mealType: params.mealType,
        status: params.status,
        scanMethod: params.scanMethod,
        note: cleanNote,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      id: recordId,
      ownerId: uid,
      studentId: params.studentId,
      date: params.date,
      mealType: params.mealType,
      status: params.status,
      scanMethod: params.scanMethod,
      note: cleanNote,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      params.existsAlready ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function finalizeAbsentBatch(
  uid: string,
  entries: Array<{
    studentId: string;
    date: string;
    mealType: MealType;
  }>
): Promise<void> {
  const path = `schools/${uid}/attendance`;
  const chunkSize = 350;
  try {
    for (let i = 0; i < entries.length; i += chunkSize) {
      const slice = entries.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const entry of slice) {
        const recordId = sanitizeId(`${entry.date}_${entry.mealType}_${entry.studentId}`);
        const ref = doc(db, path, recordId);
        batch.set(ref, {
          ownerId: uid,
          studentId: entry.studentId,
          date: entry.date,
          mealType: entry.mealType,
          status: 'absent_unjustified',
          scanMethod: 'auto_absent',
          note: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchDailyReports(uid: string): Promise<DailyReport[]> {
  const path = `schools/${uid}/reports`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        ...(d.data() as Omit<DailyReport, 'id'>),
        id: d.id,
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveDailyReport(
  uid: string,
  report: Omit<DailyReport, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existsAlready: boolean
): Promise<DailyReport> {
  const reportId = sanitizeId(`${report.date}_${report.mealType}`);
  const path = `schools/${uid}/reports/${reportId}`;
  const cleanPayload = {
    totalEligible: Math.max(0, Math.round(report.totalEligible)),
    presentCount: Math.max(0, Math.round(report.presentCount)),
    absentCount: Math.max(0, Math.round(report.absentCount)),
    justifiedCount: Math.max(0, Math.round(report.justifiedCount)),
    staffMeals: Math.min(1000, Math.max(0, Math.round(report.staffMeals ?? 0))),
    supervisorNotes: clampText(report.supervisorNotes, SCHEMA_LIMITS.supervisorNotes, ''),
    canteenCondition: clampText(report.canteenCondition, SCHEMA_LIMITS.canteenCondition, ''),
    bursarNotified: Boolean(report.bursarNotified),
  };

  try {
    const ref = doc(db, `schools/${uid}/reports`, reportId);
    if (existsAlready) {
      await updateDoc(ref, {
        ...cleanPayload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        date: report.date,
        mealType: report.mealType,
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      id: reportId,
      ownerId: uid,
      date: report.date,
      mealType: report.mealType,
      ...cleanPayload,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      existsAlready ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}
