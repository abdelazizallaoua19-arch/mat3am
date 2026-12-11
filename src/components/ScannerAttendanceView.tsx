import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  QrCode,
  Search,
  User,
  UserCheck,
  UserX,
  Volume2,
  VolumeX,
  AlertCircle,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import {
  AttendanceRecord,
  AttendanceStatus,
  MEAL_LABELS,
  MealType,
  REGIME_LABELS,
  ScanMethod,
  SchoolSettings,
  StudentRecord,
} from '../types';

interface Props {
  settings: SchoolSettings;
  students: StudentRecord[];
  attendance: AttendanceRecord[];
  photos: Record<string, string>;
  isOnline: boolean;
  offlineQueueCount: number;
  onSyncOfflineQueue: () => Promise<number>;
  onRecordAttendance: (params: {
    studentId: string;
    date: string;
    mealType: MealType;
    status: AttendanceStatus;
    scanMethod: ScanMethod;
    note?: string;
  }) => Promise<void>;
  onFinalizeAbsent: (
    entries: Array<{ studentId: string; date: string; mealType: MealType }>
  ) => Promise<void>;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function playBeep(kind: 'success' | 'duplicate' | 'error') {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();

    const playTone = (freq: number, startOffset: number, duration: number, volume = 0.1) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      gain.gain.value = volume;
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + duration);
    };

    if (kind === 'success') {
      playTone(880, 0, 0.13, 0.08);
    } else if (kind === 'duplicate') {
      playTone(960, 0, 0.13, 0.15);
      playTone(620, 0.16, 0.13, 0.15);
      playTone(960, 0.32, 0.18, 0.15);
    } else {
      playTone(260, 0, 0.28, 0.12);
    }
  } catch {
    // ignore audio restriction
  }
}

const AZERTY_DIGIT_MAP: Record<string, string> = {
  '&': '1',
  'é': '2',
  '"': '3',
  "'": '4',
  '(': '5',
  '-': '6',
  'è': '7',
  '_': '8',
  'ç': '9',
  'à': '0',
  '°': '_',
  ')': '-',
};

function normalizeScannedCode(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const candidates = new Set<string>([trimmed.toLowerCase()]);

  let azertyFixed = '';
  for (const ch of trimmed) {
    if (AZERTY_DIGIT_MAP[ch]) {
      azertyFixed += AZERTY_DIGIT_MAP[ch];
    } else {
      azertyFixed += ch;
    }
  }
  candidates.add(azertyFixed.toLowerCase());

  const digitsOnly = azertyFixed.replace(/[^0-9]/g, '');
  if (digitsOnly.length >= 3) {
    candidates.add(digitsOnly);
    candidates.add(`can_${digitsOnly}`);
  }

  return Array.from(candidates);
}

interface ScanFeedback {
  type: 'success' | 'duplicate' | 'error';
  message: string;
  student?: StudentRecord;
  timeText: string;
  firstEntryTime?: string;
  attemptNumber?: number;
}

interface DuplicateAttemptLog {
  id: string;
  student: StudentRecord;
  timeText: string;
  firstEntryTime: string;
  mealType: MealType;
}

export const ScannerAttendanceView: React.FC<Props> = ({
  settings,
  students,
  attendance,
  photos,
  isOnline,
  offlineQueueCount,
  onSyncOfflineQueue,
  onRecordAttendance,
  onFinalizeAbsent,
}) => {
  const [selectedDate, setSelectedDate] = useState(getTodayDateString());
  const [selectedMeal, setSelectedMeal] = useState<MealType>(
    settings.enabledMeals.includes('lunch')
      ? 'lunch'
      : settings.enabledMeals[0] || 'lunch'
  );
  const [scanInput, setScanInput] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  const [duplicateLogs, setDuplicateLogs] = useState<DuplicateAttemptLog[]>([]);
  const [entryTimes, setEntryTimes] = useState<Record<string, string>>({});
  const [listTab, setListTab] = useState<'present' | 'absent'>('present');
  const [manualQuery, setManualQuery] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [finalizing, setFinalizing] = useState(false);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const qrHostRef = useRef<HTMLDivElement>(null);
  const processScanRef = useRef<(code: string, method: ScanMethod) => Promise<void>>(async () => {});
  const inputRef = useRef<HTMLInputElement>(null);
  const lastScannedCodeRef = useRef<{ code: string; ts: number }>({
    code: '',
    ts: 0,
  });

  const eligibleStudents = useMemo(() => {
    return students.filter((s) => {
      if (!s.active) return false;
      if (settings.regimeMode === 'half_board' && s.regime !== 'half_board') return false;
      if (settings.regimeMode === 'boarding' && s.regime !== 'boarding') return false;
      if (selectedMeal !== 'lunch' && s.regime === 'half_board') return false;
      return true;
    });
  }, [students, settings.regimeMode, selectedMeal]);

  const uniqueClasses = useMemo(() => {
    const set = new Set(eligibleStudents.map((s) => s.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [eligibleStudents]);

  const sessionRecordsByStudent = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const rec of attendance) {
      if (rec.date === selectedDate && rec.mealType === selectedMeal) {
        map.set(rec.studentId, rec);
      }
    }
    return map;
  }, [attendance, selectedDate, selectedMeal]);

  const presentStudents = useMemo(() => {
    return eligibleStudents.filter((s) => {
      const rec = sessionRecordsByStudent.get(s.id);
      if (!rec || rec.status !== 'present') return false;
      if (classFilter !== 'ALL' && s.className !== classFilter) return false;
      if (manualQuery.trim()) {
        const q = manualQuery.trim().toLowerCase();
        if (!`${s.lastName} ${s.firstName} ${s.matricule}`.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [eligibleStudents, sessionRecordsByStudent, classFilter, manualQuery]);

  const absentOrPendingStudents = useMemo(() => {
    return eligibleStudents.filter((s) => {
      const rec = sessionRecordsByStudent.get(s.id);
      if (rec && rec.status === 'present') return false;
      if (classFilter !== 'ALL' && s.className !== classFilter) return false;
      if (manualQuery.trim()) {
        const q = manualQuery.trim().toLowerCase();
        if (!`${s.lastName} ${s.firstName} ${s.matricule}`.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [eligibleStudents, sessionRecordsByStudent, classFilter, manualQuery]);

  const unrecordedCount = useMemo(() => {
    return eligibleStudents.filter((s) => !sessionRecordsByStudent.has(s.id)).length;
  }, [eligibleStudents, sessionRecordsByStudent]);

  const processScanCode = async (rawCode: string, method: ScanMethod) => {
    const trimmed = rawCode.trim();
    if (!trimmed) return;

    const nowTs = Date.now();
    if (
      lastScannedCodeRef.current.code === trimmed &&
      nowTs - lastScannedCodeRef.current.ts < 2000
    ) {
      return;
    }
    lastScannedCodeRef.current = { code: trimmed, ts: nowTs };

    const timeText = new Date().toLocaleTimeString('ar-DZ', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    const candidates = normalizeScannedCode(trimmed);
    const isExplicitCardScan = candidates.some((c) => c.startsWith('can_'));
    const student = students.find((s) => {
      const cardLower = s.cardCode.toLowerCase();
      if (candidates.some((c) => c === cardLower)) return true;
      if (!isExplicitCardScan) {
        const matLower = s.matricule.toLowerCase();
        return candidates.some((c) => c === matLower);
      }
      return false;
    });

    if (!student) {
      // Check if an invalidated old card (CAN_<matricule>...) was scanned
      const revokedOwner = isExplicitCardScan
        ? students.find((s) => {
            const matLower = s.matricule.toLowerCase();
            return (
              matLower.length >= 3 &&
              candidates.some(
                (c) =>
                  c.startsWith(`can_${matLower}`) &&
                  c !== s.cardCode.toLowerCase()
              )
            );
          })
        : undefined;

      if (soundEnabled) playBeep('error');
      setFeedback({
        type: 'error',
        student: revokedOwner,
        message: revokedOwner
          ? `بطاقة ملغاة! تم إصدار بطاقة جديدة للتلميذ (${revokedOwner.lastName} ${revokedOwner.firstName}) — يرجى مسح البطاقة الجديدة فقط.`
          : `الرمز (${trimmed}) غير مسجل في قائمة المستفيدين من المطعم.`,
        timeText,
      });
      return;
    }

    if (!student.active) {
      if (soundEnabled) playBeep('error');
      setFeedback({
        type: 'error',
        student,
        message: 'تم تجميد استفادة هذا التلميذ من المطعم مؤقتاً من طرف الإدارة.',
        timeText,
      });
      return;
    }

    if (selectedMeal !== 'lunch' && student.regime === 'half_board') {
      if (soundEnabled) playBeep('error');
      setFeedback({
        type: 'error',
        student,
        message: `التلميذ مسجل في نظام (نصف داخلي) ولا يستفيد من ${MEAL_LABELS[selectedMeal]}.`,
        timeText,
      });
      return;
    }

    const sessionKey = `${selectedDate}_${selectedMeal}_${student.id}`;
    const existing = sessionRecordsByStudent.get(student.id);
    if (existing && existing.status === 'present') {
      if (soundEnabled) playBeep('duplicate');
      const firstEntryTime = entryTimes[sessionKey] || 'سابقاً في نفس الوجبة';
      const priorCount = duplicateLogs.filter(
        (l) => l.student.id === student.id && l.mealType === selectedMeal
      ).length;
      const attemptNumber = priorCount + 2;

      setDuplicateLogs((prev) => [
        {
          id: `${student.id}_${nowTs}`,
          student,
          timeText,
          firstEntryTime,
          mealType: selectedMeal,
        },
        ...prev,
      ]);

      setFeedback({
        type: 'duplicate',
        student,
        message: `تنبيه: محاولة إعادة الوجبة! هذا التلميذ أخذ ${MEAL_LABELS[selectedMeal]} مسبقاً.`,
        timeText,
        firstEntryTime,
        attemptNumber,
      });
      return;
    }

    try {
      await onRecordAttendance({
        studentId: student.id,
        date: selectedDate,
        mealType: selectedMeal,
        status: 'present',
        scanMethod: method,
      });

      setEntryTimes((prev) => ({ ...prev, [sessionKey]: timeText }));
      if (soundEnabled) playBeep('success');
      setFeedback({
        type: 'success',
        student,
        message: `تم تسجيل الدخول بنجاح إلى ${MEAL_LABELS[selectedMeal]}.`,
        timeText,
      });
    } catch {
      if (soundEnabled) playBeep('error');
      setFeedback({
        type: 'error',
        student,
        message: 'تعذر حفظ تسجيل الحضور في قاعدة البيانات. تحقق من الاتصال.',
        timeText,
      });
    }
  };

  processScanRef.current = processScanCode;

  // Global USB / Bluetooth / 2.4GHz HID barcode & QR scanner listener
  useEffect(() => {
    let buffer = '';
    let lastKeyTs = 0;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (isInputFocused) return;

      const now = Date.now();
      if (now - lastKeyTs > 80) {
        buffer = '';
      }
      lastKeyTs = now;

      if (e.key === 'Enter' || e.key === 'Tab') {
        if (buffer.length >= 3) {
          e.preventDefault();
          const captured = buffer;
          buffer = '';
          processScanRef.current(captured, 'barcode').catch(() => {});
        } else {
          buffer = '';
        }
        return;
      }

      if (e.key.length === 1) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const handleBarcodeFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = scanInput;
    setScanInput('');
    await processScanCode(code, 'barcode');
    inputRef.current?.focus();
  };

  useEffect(() => {
    const host = qrHostRef.current;

    const stopScannerSafely = async () => {
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (instance) {
        try {
          if (instance.isScanning) {
            await instance.stop();
          }
        } catch {
          // ignore stop error when not scanning
        }
        try {
          instance.clear();
        } catch {
          // ignore DOM clear error
        }
      }
      if (host) {
        host.innerHTML = '';
      }
    };

    if (!cameraActive) {
      stopScannerSafely();
      return;
    }

    let cancelled = false;

    const startCamera = async () => {
      setCameraError(null);
      if (!host) return;
      host.innerHTML = '';

      const mountNode = document.createElement('div');
      mountNode.id = `canteen-qr-reader-${Date.now()}`;
      mountNode.style.width = '100%';
      host.appendChild(mountNode);

      try {
        const html5Qr = new Html5Qrcode(mountNode.id);
        scannerRef.current = html5Qr;

        let cameraConfig: string | { facingMode: string } = { facingMode: 'environment' };
        try {
          const cameras = await Html5Qrcode.getCameras();
          if (cameras && cameras.length > 0) {
            const backCam = cameras.find((c) =>
              /back|rear|environment|خلف/i.test(c.label)
            );
            cameraConfig = (backCam || cameras[0]).id;
          }
        } catch {
          // fallback to facingMode
        }

        if (cancelled) {
          await stopScannerSafely();
          return;
        }

        const scanConfig = { fps: 10, qrbox: { width: 220, height: 220 } };
        const onSuccess = (decodedText: string) => {
          if (!cancelled) {
            processScanRef.current(decodedText, 'qr').catch(() => {});
          }
        };

        try {
          await html5Qr.start(cameraConfig, scanConfig, onSuccess, () => {});
        } catch {
          if (cancelled) return;
          await html5Qr.start({ facingMode: 'user' }, scanConfig, onSuccess, () => {});
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : '';
          if (/Permission|NotAllowed/i.test(msg)) {
            setCameraError(
              'تم رفض إذن الكاميرا في المتصفح. يرجى السماح باستخدام الكاميرا من أيقونة القفل في شريط العنوان.'
            );
          } else if (/NotFound|Requested device not found/i.test(msg)) {
            setCameraError(
              'لم يتم العثور على كاميرا متصلة بهذا الجهاز. يمكنك استخدام قارئ الباركود USB أو البحث اليدوي.'
            );
          } else {
            setCameraError(
              'تعذر تشغيل الكاميرا حالياً. تأكد من عدم استخدامها في برنامج آخر أو استخدم قارئ الباركود.'
            );
          }
          await stopScannerSafely();
          setCameraActive(false);
        }
      }
    };

    const timer = window.setTimeout(() => {
      if (!cancelled) startCamera();
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stopScannerSafely();
    };
  }, [cameraActive]);

  const handleFinalizeAllUnrecorded = async () => {
    const missing = eligibleStudents
      .filter((s) => !sessionRecordsByStudent.has(s.id))
      .map((s) => ({
        studentId: s.id,
        date: selectedDate,
        mealType: selectedMeal,
      }));
    if (missing.length === 0) return;
    setFinalizing(true);
    try {
      await onFinalizeAbsent(missing);
    } finally {
      setFinalizing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            مراقبة دخول المطعم (مسح QR / الباركود)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            امسح بطاقة التلميذ بالكاميرا أو بقارئ الباركود لتسجيل الحضور واستخراج الغائبين تلقائياً.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
          />

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {settings.enabledMeals.map((meal) => (
              <button
                key={meal}
                type="button"
                onClick={() => setSelectedMeal(meal)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  selectedMeal === meal
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {MEAL_LABELS[meal]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            title="تنبيه صوتي عند المسح"
            className="p-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-[#0F5132]" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
          </button>
        </div>
      </div>

      {(!isOnline || offlineQueueCount > 0) && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-center gap-2 font-semibold">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              {!isOnline
                ? `البرنامج يعمل الآن بدون إنترنت: يتم حفظ عمليات المسح محلياً بأمان (${offlineQueueCount} عملية في الانتظار) وستُزامن فور عودة الشبكة.`
                : `توجد ${offlineQueueCount} عملية مسح محفوظة أثناء انقطاع الإنترنت وجاهزة للمزامنة.`}
            </span>
          </div>
          {isOnline && offlineQueueCount > 0 && (
            <button
              type="button"
              onClick={() => onSyncOfflineQueue()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-800 text-white font-bold hover:bg-amber-900 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              مزامنة الآن
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <form onSubmit={handleBarcodeFormSubmit} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-slate-800">
                  جهاز الماسح الضوئي (USB / Bluetooth) أو الإدخال المباشر
                </label>
                <span className="text-[11px] font-semibold text-[#0F5132]">
                  مستعد للاستقبال التلقائي
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  autoFocus
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  placeholder="وجّه جهاز الماسح للبطاقة (QR أو باركود)..."
                  className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-lg bg-[#0F5132] text-white text-xs font-bold hover:bg-[#0c4128] cursor-pointer whitespace-nowrap"
                >
                  تسجيل
                </button>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                يعمل جهاز الماسح والكاميرا معاً تلقائياً. ملاحظة: إذا كان جهاز الماسح يقرأ الخطوط فقط (ليزر 1D)، تأكد من طباعة البطاقات بخيار «QR + باركود».
              </p>
            </form>

            <div className="pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setCameraActive((v) => !v)}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  cameraActive
                    ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                    : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {cameraActive ? (
                  <>
                    <CameraOff className="w-4 h-4" />
                    إيقاف الكاميرا
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4 text-[#0F5132]" />
                    تشغيل الكاميرا لمسح رمز QR أو الباركود
                  </>
                )}
              </button>

              {cameraError && (
                <p className="mt-2 text-xs text-red-700">{cameraError}</p>
              )}

              <div
                ref={qrHostRef}
                className={
                  cameraActive
                    ? 'mt-3 rounded-lg overflow-hidden border border-slate-200 min-h-[240px] bg-slate-900'
                    : 'hidden'
                }
              />
            </div>
          </div>

          {feedback && (
            <div
              className={`border rounded-xl p-5 space-y-3 ${
                feedback.type === 'success'
                  ? 'border-emerald-300 bg-emerald-50'
                  : feedback.type === 'duplicate'
                    ? 'border-red-400 bg-red-50 ring-2 ring-red-500/30'
                    : 'border-red-300 bg-red-50/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-extrabold">
                  {feedback.type === 'success' ? (
                    <CheckCircle2 className="w-5 h-5 text-[#0F5132] shrink-0" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-red-700 shrink-0" />
                  )}
                  <span
                    className={
                      feedback.type === 'success'
                        ? 'text-[#0F5132]'
                        : 'text-red-800'
                    }
                  >
                    {feedback.message}
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
                  {feedback.timeText}
                </span>
              </div>

              {feedback.type === 'duplicate' && (
                <div className="text-xs font-bold text-red-800 bg-white/80 border border-red-200 rounded-lg px-3 py-2">
                  المحاولة رقم <span className="font-mono tabular-nums">{feedback.attemptNumber}</span> · وقت الدخول الأول:{' '}
                  <span className="font-mono tabular-nums">{feedback.firstEntryTime}</span>
                </div>
              )}

              {feedback.student && (
                <div className="flex items-center gap-3.5 pt-2 border-t border-slate-200/70">
                  <div className="w-14 h-14 rounded-lg border border-slate-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
                    {photos[feedback.student.id] ? (
                      <img
                        src={photos[feedback.student.id]}
                        alt={`${feedback.student.lastName} ${feedback.student.firstName}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="text-xs space-y-0.5">
                    <p className="text-sm font-bold text-slate-900">
                      {feedback.student.lastName} {feedback.student.firstName}
                    </p>
                    <p className="text-slate-600">
                      القسم: {feedback.student.className} ·{' '}
                      {REGIME_LABELS[feedback.student.regime]}
                    </p>
                    <p className="text-slate-500 font-mono tabular-nums">
                      التعريف: {feedback.student.matricule}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {duplicateLogs.length > 0 && (
            <div className="bg-white border border-red-200 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-red-800">
                  سجل محاولات إعادة الوجبة في هذه الجلسة ({duplicateLogs.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setDuplicateLogs([])}
                  className="text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  مسح السجل
                </button>
              </div>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 text-xs">
                {duplicateLogs.map((log) => (
                  <div key={log.id} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 truncate">
                      {log.student.lastName} {log.student.firstName} ({log.student.className})
                    </span>
                    <span className="font-mono tabular-nums text-red-700 shrink-0">
                      {log.timeText}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setListTab('present')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  listTab === 'present'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                الحاضرون ({presentStudents.length})
              </button>
              <button
                type="button"
                onClick={() => setListTab('absent')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  listTab === 'absent'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                الغائبون / لم يسجلوا ({absentOrPendingStudents.length})
              </button>
            </div>

            {unrecordedCount > 0 && (
              <button
                type="button"
                disabled={finalizing}
                onClick={handleFinalizeAllUnrecorded}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-700 text-white text-xs font-bold hover:bg-amber-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <UserX className="w-3.5 h-3.5" />
                {finalizing
                  ? 'جاري التثبيت...'
                  : `اعتماد الغائبين (${unrecordedCount})`}
              </button>
            )}
          </div>

          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-2.5">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="بحث سريع لتسجيل حضور يدوي أو تبرير غياب..."
                className="w-full pr-9 pl-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="ALL">جميع الأقسام</option>
              {uniqueClasses.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto max-h-[460px] flex-1">
            {listTab === 'present' ? (
              presentStudents.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  <QrCode className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  لم يتم مسح أي بطاقة لهذه الوجبة بعد.
                </div>
              ) : (
                <table className="w-full text-xs text-right">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                    <tr>
                      <th className="px-4 py-2.5">التلميذ</th>
                      <th className="px-4 py-2.5">القسم</th>
                      <th className="px-4 py-2.5">النظام</th>
                      <th className="px-4 py-2.5">الطريقة</th>
                      <th className="px-4 py-2.5 text-left">تعديل</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {presentStudents.map((st) => {
                      const rec = sessionRecordsByStudent.get(st.id);
                      return (
                        <tr key={st.id}>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">
                            {st.lastName} {st.firstName}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">{st.className}</td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {REGIME_LABELS[st.regime]}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-500">
                            {rec?.scanMethod === 'qr'
                              ? 'QR'
                              : rec?.scanMethod === 'barcode'
                                ? 'باركود'
                                : 'يدوي'}
                          </td>
                          <td className="px-4 py-2.5 text-left">
                            <button
                              type="button"
                              onClick={() =>
                                onRecordAttendance({
                                  studentId: st.id,
                                  date: selectedDate,
                                  mealType: selectedMeal,
                                  status: 'absent_unjustified',
                                  scanMethod: 'manual',
                                  note: 'تصحيح من المشرف',
                                })
                              }
                              className="text-red-700 hover:underline cursor-pointer"
                            >
                              تحويل لغياب
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )
            ) : absentOrPendingStudents.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                كل التلاميذ المستفيدين مسجلون حاضرين في هذه الوجبة.
              </div>
            ) : (
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5">التلميذ</th>
                    <th className="px-4 py-2.5">القسم</th>
                    <th className="px-4 py-2.5">الحالة</th>
                    <th className="px-4 py-2.5 text-left">إجراء سريع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {absentOrPendingStudents.map((st) => {
                    const rec = sessionRecordsByStudent.get(st.id);
                    return (
                      <tr key={st.id}>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">
                          {st.lastName} {st.firstName}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700">{st.className}</td>
                        <td className="px-4 py-2.5">
                          {!rec ? (
                            <span className="text-slate-500">لم يمسح بعد</span>
                          ) : rec.status === 'absent_justified' ? (
                            <span className="text-amber-700 font-semibold">غياب مبرر</span>
                          ) : (
                            <span className="text-red-700 font-semibold">غياب غير مبرر</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-left space-x-2 space-x-reverse whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              onRecordAttendance({
                                studentId: st.id,
                                date: selectedDate,
                                mealType: selectedMeal,
                                status: 'present',
                                scanMethod: 'manual',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0F5132] text-white font-semibold hover:bg-[#0c4128] cursor-pointer"
                          >
                            <UserCheck className="w-3 h-3" />
                            تسجيل حضور
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onRecordAttendance({
                                studentId: st.id,
                                date: selectedDate,
                                mealType: selectedMeal,
                                status: 'absent_justified',
                                scanMethod: 'manual',
                                note: 'مبرر إدارياً',
                              })
                            }
                            className="px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            تبرير
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
