const DB_NAME = 'school_canteen_photos_db';
const STORE_NAME = 'student_photos';
const DB_VERSION = 1;
const SCHOOL_LOGO_KEY = '__school_logo__';

function openPhotoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveStudentPhoto(studentId: string, dataUrl: string): Promise<void> {
  const db = await openPhotoDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(dataUrl, studentId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteStudentPhoto(studentId: string): Promise<void> {
  const db = await openPhotoDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(studentId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAllStudentPhotos(): Promise<Record<string, string>> {
  const db = await openPhotoDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const result: Record<string, string> = {};
    const cursorRequest = store.openCursor();
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (cursor) {
        const key = String(cursor.key);
        if (key !== SCHOOL_LOGO_KEY) {
          result[key] = String(cursor.value);
        }
        cursor.continue();
      } else {
        resolve(result);
      }
    };
    cursorRequest.onerror = () => reject(cursorRequest.error);
  });
}

export async function saveSchoolLogo(dataUrl: string): Promise<void> {
  return saveStudentPhoto(SCHOOL_LOGO_KEY, dataUrl);
}

export async function deleteSchoolLogo(): Promise<void> {
  return deleteStudentPhoto(SCHOOL_LOGO_KEY);
}

export async function loadSchoolLogo(): Promise<string | null> {
  const db = await openPhotoDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(SCHOOL_LOGO_KEY);
    req.onsuccess = () => resolve(req.result ? String(req.result) : null);
    req.onerror = () => reject(req.error);
  });
}

export async function compressStudentImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);

        const scale = Math.max(size / img.width, size / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const dx = (size - drawW) / 2;
        const dy = (size - drawH) / 2;
        ctx.drawImage(img, dx, dy, drawW, drawH);

        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('Failed to decode image'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function exportPhotosBackupJson(
  photos: Record<string, string>,
  schoolName = 'school'
): number {
  const entries = Object.entries(photos).filter(
    ([id, val]) => Boolean(id) && typeof val === 'string' && val.startsWith('data:image/')
  );
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    count: entries.length,
    photos: Object.fromEntries(entries),
  };
  const blob = new Blob([JSON.stringify(payload)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeName = schoolName.replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'canteen';
  anchor.href = url;
  anchor.download = `نسخة_صور_التلاميذ_${safeName}_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return entries.length;
}

export async function importPhotosBackupFile(
  file: File
): Promise<{ imported: Record<string, string>; count: number }> {
  const text = await file.text();
  const parsed = JSON.parse(text) as { photos?: Record<string, unknown> } | Record<string, unknown>;
  const source =
    parsed && typeof parsed === 'object' && 'photos' in parsed && parsed.photos && typeof parsed.photos === 'object'
      ? (parsed.photos as Record<string, unknown>)
      : (parsed as Record<string, unknown>);

  const imported: Record<string, string> = {};
  for (const [studentId, value] of Object.entries(source || {})) {
    if (
      typeof studentId === 'string' &&
      studentId.length > 0 &&
      typeof value === 'string' &&
      value.startsWith('data:image/') &&
      value.length < 300000
    ) {
      await saveStudentPhoto(studentId, value);
      imported[studentId] = value;
    }
  }
  return { imported, count: Object.keys(imported).length };
}

