import React, { useState, useEffect, useRef } from 'react';
import {
  Save,
  Building2,
  CheckCircle2,
  ImagePlus,
  Lock,
  ShieldOff,
  Ban,
  HardDriveDownload,
  HardDriveUpload,
} from 'lucide-react';
import {
  MEAL_LABELS,
  MealType,
  REGIME_MODE_LABELS,
  RegimeMode,
  SCHEMA_LIMITS,
  SchoolLogoMode,
  SchoolSettings,
} from '../types';
import { hashSchoolPin } from '../firebase';
import {
  compressStudentImage,
  deleteSchoolLogo,
  saveSchoolLogo,
} from '../utils/photoStore';
import { SchoolLogoBadge } from './SchoolLogoBadge';

interface Props {
  uid: string;
  settings: SchoolSettings | null;
  customLogoUrl?: string | null;
  isInitialOnboarding?: boolean;
  isLocalMode?: boolean;
  onCustomLogoChanged?: (dataUrl: string | null) => void;
  onExportFullBackup?: () => void;
  onImportFullBackup?: (file: File) => Promise<void>;
  onSave: (
    data: Omit<SchoolSettings, 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

const LOGO_OPTIONS: Array<{ mode: SchoolLogoMode; label: string; desc: string }> = [
  { mode: 'none', label: 'بدون شعار', desc: 'إخفاء الشعار تماماً' },
  { mode: 'default', label: 'الشعار الافتراضي', desc: 'الشعار التربوي الرسمي' },
  { mode: 'emblem_book', label: 'نموذج الكتاب', desc: 'شعار الكتاب والنجمة' },
  { mode: 'emblem_crescent', label: 'نموذج الهلال', desc: 'شعار الهلال والنجمة' },
  { mode: 'custom', label: 'صورة من جهازك', desc: 'رفع شعار الثانوية الخاص' },
];

export const SchoolSettingsView: React.FC<Props> = ({
  uid,
  settings,
  customLogoUrl = null,
  isInitialOnboarding = false,
  isLocalMode = false,
  onCustomLogoChanged,
  onExportFullBackup,
  onImportFullBackup,
  onSave,
}) => {
  const [schoolName, setSchoolName] = useState(settings?.schoolName || '');
  const [wilaya, setWilaya] = useState(settings?.wilaya || '');
  const [academicYear, setAcademicYear] = useState(
    settings?.academicYear || '2026/2027'
  );
  const [supervisorName, setSupervisorName] = useState(
    settings?.supervisorName || ''
  );
  const [advisorName, setAdvisorName] = useState(settings?.advisorName || '');
  const [bursarName, setBursarName] = useState(settings?.bursarName || '');
  const [regimeMode, setRegimeMode] = useState<RegimeMode>(
    settings?.regimeMode || 'half_board'
  );
  const [enabledMeals, setEnabledMeals] = useState<MealType[]>(
    settings?.enabledMeals || ['lunch']
  );
  const [absenceAlertThreshold, setAbsenceAlertThreshold] = useState<number>(
    settings?.absenceAlertThreshold || 3
  );
  const [logoMode, setLogoMode] = useState<SchoolLogoMode>(
    settings?.logoMode || 'default'
  );
  const [previewCustomLogo, setPreviewCustomLogo] = useState<string | null>(
    customLogoUrl
  );

  // Security PIN management
  const hasExistingPin = Boolean(settings?.pinHash);
  const [pinAction, setPinAction] = useState<'keep' | 'change' | 'remove'>('keep');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const logoFileInputRef = useRef<HTMLInputElement>(null);
  const backupFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (settings) {
      setSchoolName(settings.schoolName);
      setWilaya(settings.wilaya);
      setAcademicYear(settings.academicYear);
      setSupervisorName(settings.supervisorName);
      setAdvisorName(settings.advisorName);
      setBursarName(settings.bursarName);
      setRegimeMode(settings.regimeMode);
      setEnabledMeals(settings.enabledMeals);
      setAbsenceAlertThreshold(settings.absenceAlertThreshold);
      setLogoMode(settings.logoMode || 'default');
    }
  }, [settings]);

  useEffect(() => {
    setPreviewCustomLogo(customLogoUrl);
  }, [customLogoUrl]);

  const handleRegimeChange = (mode: RegimeMode) => {
    setRegimeMode(mode);
    if (mode === 'half_board') {
      setEnabledMeals(['lunch']);
    } else if (mode === 'boarding' || mode === 'both') {
      setEnabledMeals(['breakfast', 'lunch', 'dinner']);
    }
  };

  const toggleMeal = (meal: MealType) => {
    if (enabledMeals.includes(meal)) {
      if (enabledMeals.length === 1) return;
      setEnabledMeals(enabledMeals.filter((m) => m !== meal));
    } else {
      const order: MealType[] = ['breakfast', 'lunch', 'dinner'];
      setEnabledMeals(order.filter((m) => m === meal || enabledMeals.includes(m)));
    }
  };

  const handleCustomLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    try {
      const dataUrl = await compressStudentImage(file);
      await saveSchoolLogo(dataUrl);
      setPreviewCustomLogo(dataUrl);
      setLogoMode('custom');
      onCustomLogoChanged?.(dataUrl);
    } catch {
      setFormError('تعذر قراءة صورة الشعار. يرجى اختيار صورة صالحة (PNG / JPG).');
    }
    e.target.value = '';
  };

  const handleClearCustomLogo = async () => {
    await deleteSchoolLogo().catch(() => {});
    setPreviewCustomLogo(null);
    onCustomLogoChanged?.(null);
    if (logoMode === 'custom') {
      setLogoMode('default');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSavedSuccess(false);

    if (schoolName.trim().length < 2) {
      setFormError('يرجى إدخال اسم الثانوية بشكل صحيح.');
      return;
    }
    if (wilaya.trim().length < 2) {
      setFormError('يرجى إدخال مديرية التربية / الولاية.');
      return;
    }
    if (supervisorName.trim().length < 2) {
      setFormError('يرجى إدخال اسم ولقب مشرف التربية.');
      return;
    }
    if (logoMode === 'custom' && !previewCustomLogo) {
      setFormError('اختر صورة شعار من جهازك أو حدد نموذجاً آخر من الشعارات.');
      return;
    }

    let nextPinHash = settings?.pinHash || '';

    if (!hasExistingPin) {
      if (newPin.trim().length > 0 || confirmPin.trim().length > 0) {
        if (newPin.trim().length < 4) {
          setFormError('يجب أن تتكون كلمة الحماية من 4 أحرف أو أرقام على الأقل.');
          return;
        }
        if (newPin.trim() !== confirmPin.trim()) {
          setFormError('كلمتا الحماية غير متطابقتين.');
          return;
        }
        nextPinHash = await hashSchoolPin(uid, newPin.trim());
      }
    } else if (pinAction === 'change') {
      if (!currentPin.trim()) {
        setFormError('يرجى إدخال كلمة الحماية الحالية لتغييرها.');
        return;
      }
      const curHash = await hashSchoolPin(uid, currentPin.trim());
      if (curHash !== settings?.pinHash) {
        setFormError('كلمة الحماية الحالية غير صحيحة.');
        return;
      }
      if (newPin.trim().length < 4) {
        setFormError('يجب أن تتكون كلمة الحماية الجديدة من 4 أحرف أو أرقام على الأقل.');
        return;
      }
      if (newPin.trim() !== confirmPin.trim()) {
        setFormError('كلمتا الحماية الجديدتان غير متطابقتين.');
        return;
      }
      nextPinHash = await hashSchoolPin(uid, newPin.trim());
    } else if (pinAction === 'remove') {
      if (!currentPin.trim()) {
        setFormError('يرجى إدخال كلمة الحماية الحالية لتأكيد الإلغاء.');
        return;
      }
      const curHash = await hashSchoolPin(uid, currentPin.trim());
      if (curHash !== settings?.pinHash) {
        setFormError('كلمة الحماية الحالية غير صحيحة.');
        return;
      }
      nextPinHash = '';
    }

    setSaving(true);
    try {
      await onSave({
        schoolName: schoolName.trim(),
        wilaya: wilaya.trim(),
        academicYear: academicYear.trim() || '2026/2027',
        supervisorName: supervisorName.trim(),
        advisorName: advisorName.trim(),
        bursarName: bursarName.trim(),
        regimeMode,
        enabledMeals,
        absenceAlertThreshold,
        logoMode,
        pinHash: nextPinHash,
      });
      setPinAction('keep');
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setSavedSuccess(true);
    } catch {
      setFormError('حدث خطأ أثناء حفظ معلومات المؤسسة.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-start justify-between gap-4 pb-5 mb-6 border-b border-slate-200">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {isInitialOnboarding
                ? 'الخطوة الأولى: تهيئة معلومات المؤسسة لبدء البرنامج'
                : 'معلومات المؤسسة وإعدادات المطعم'}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {isInitialOnboarding
                ? 'أدخل بيانات الثانوية والنظام المعتمد لفتح مساحة العمل الخاصة بمؤسستك وتوليد الترويسات الرسمية.'
                : 'تظهر هذه البيانات تلقائياً في ترويسة بطاقات الإطعام، إشعارات الغياب، والتقرير اليومي لمشرف التربية.'}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-slate-100 text-[#0F5132] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                مديرية التربية لولاية <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.wilaya}
                value={wilaya}
                onChange={(e) => setWilaya(e.target.value)}
                placeholder="مثال: مديرية التربية لولاية سطيف"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                اسم الثانوية <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.schoolName}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="مثال: ثانوية العقيد لطفي"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                السنة الدراسية <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.academicYear}
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="2026/2027"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                اسم ولقب مشرف التربية <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.supervisorName}
                value={supervisorName}
                onChange={(e) => setSupervisorName(e.target.value)}
                placeholder="مشرف التربية المكلف بالمطعم"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                مستشار التربية / ناظر الثانوية
              </label>
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.advisorName}
                value={advisorName}
                onChange={(e) => setAdvisorName(e.target.value)}
                placeholder="يظهر في خانة التأشيرة بالتقرير"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                المسير المالي (المقتصد)
              </label>
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.bursarName}
                value={bursarName}
                onChange={(e) => setBursarName(e.target.value)}
                placeholder="لتوجيه نسخة حصر الحصص اليومية"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-2">
                النظام المعتمد في تصفية التلاميذ بالمطعم
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(['half_board', 'boarding', 'both'] as RegimeMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handleRegimeChange(mode)}
                    className={`p-3.5 rounded-xl border text-right transition-colors cursor-pointer ${
                      regimeMode === mode
                        ? 'bg-[#0F5132]/5 border-[#0F5132] text-[#0F5132]'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-sm font-bold">{REGIME_MODE_LABELS[mode]}</p>
                    <p className="text-xs text-slate-500 mt-1">
                      {mode === 'half_board'
                        ? 'يستبعد الخارجي والداخلي عند الاستيراد'
                        : mode === 'boarding'
                          ? 'مخصص للثانويات ذات النظام الداخلي'
                          : 'يقبل النصف داخلي والداخلي معاً ويستبعد الخارجي'}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">
                  الوجبات المفعلة في المطعم
                </label>
                <div className="flex flex-wrap gap-2">
                  {(['breakfast', 'lunch', 'dinner'] as MealType[]).map((meal) => {
                    const active = enabledMeals.includes(meal);
                    return (
                      <button
                        key={meal}
                        type="button"
                        onClick={() => toggleMeal(meal)}
                        className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#0F5132] text-white border-[#0F5132]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {MEAL_LABELS[meal]}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-500 mt-1.5">
                  تلاميذ النصف داخلي يستفيدون من وجبة الغداء فقط، بينما تلاميذ الداخلي يستفيدون من الوجبات الثلاث.
                </p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">
                  حد التنبيه لإشعار الغياب (عدد الوجبات)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={absenceAlertThreshold}
                    onChange={(e) =>
                      setAbsenceAlertThreshold(
                        Math.min(20, Math.max(1, Number(e.target.value) || 3))
                      )
                    }
                    className="w-28 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
                  />
                  <span className="text-sm text-slate-600">
                    وجبات غياب غير مبرر (الافتراضي: 3 وجبات)
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label className="block text-sm font-semibold text-slate-800">
                  شعار المؤسسة (اختياري)
                </label>
                <p className="text-xs text-slate-500 mt-0.5">
                  اختر إخفاء الشعار أو اعتماد نموذج جاهز من التطبيق أو رفع شعار ثانويتك ليظهر في البطاقات والتقارير.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={logoFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleCustomLogoUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => logoFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#0F5132]" />
                  {previewCustomLogo ? 'تغيير الصورة المرفوعة' : 'رفع صورة شعار'}
                </button>
                {previewCustomLogo && (
                  <button
                    type="button"
                    onClick={handleClearCustomLogo}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-red-600 hover:bg-red-50 cursor-pointer whitespace-nowrap"
                  >
                    حذف الصورة
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {LOGO_OPTIONS.map((opt) => {
                const selected = logoMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => {
                      if (opt.mode === 'custom' && !previewCustomLogo) {
                        logoFileInputRef.current?.click();
                      } else {
                        setLogoMode(opt.mode);
                      }
                    }}
                    className={`p-3 rounded-xl border text-center flex flex-col items-center gap-2 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#0F5132]/5 border-[#0F5132] text-[#0F5132]'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {opt.mode === 'none' ? (
                      <div className="w-11 h-11 rounded-md border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-slate-400">
                        <Ban className="w-5 h-5" />
                      </div>
                    ) : opt.mode === 'custom' && !previewCustomLogo ? (
                      <div className="w-11 h-11 rounded-md border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-slate-500">
                        <ImagePlus className="w-5 h-5" />
                      </div>
                    ) : (
                      <SchoolLogoBadge
                        mode={opt.mode}
                        customLogoUrl={previewCustomLogo}
                        className="w-11 h-11"
                      />
                    )}
                    <div>
                      <p className="text-xs font-bold">{opt.label}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-[#0F5132]" />
                  حماية البرنامج بكلمة مرور (اختياري)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  فعّل كلمة حماية لمنع العبث بقوائم التلاميذ أو الإعدادات عند مشاركة الحاسوب داخل مكتب الاستشارة أو المطعم.
                </p>
              </div>
              {hasExistingPin && (
                <span className="text-xs font-bold text-[#0F5132] bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md whitespace-nowrap">
                  الحماية مفعّلة
                </span>
              )}
            </div>

            {!hasExistingPin ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    كلمة الحماية الجديدة (اتركها فارغة بدون حماية)
                  </label>
                  <input
                    type="password"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="4 أحرف أو أرقام على الأقل"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    تأكيد كلمة الحماية
                  </label>
                  <input
                    type="password"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value)}
                    placeholder="أعد كتابة كلمة الحماية"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
                  />
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPinAction('keep');
                      setCurrentPin('');
                      setNewPin('');
                      setConfirmPin('');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      pinAction === 'keep'
                        ? 'bg-[#0F5132] text-white border-[#0F5132]'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    الإبقاء على الكلمة الحالية
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinAction('change')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      pinAction === 'change'
                        ? 'bg-[#0F5132] text-white border-[#0F5132]'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    تغيير كلمة الحماية
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinAction('remove')}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      pinAction === 'remove'
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
                    }`}
                  >
                    <ShieldOff className="w-3.5 h-3.5" />
                    إلغاء القفل والحماية
                  </button>
                </div>

                {pinAction !== 'keep' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        كلمة الحماية الحالية *
                      </label>
                      <input
                        type="password"
                        value={currentPin}
                        onChange={(e) => setCurrentPin(e.target.value)}
                        placeholder="أدخل الكلمة الحالية"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    {pinAction === 'change' && (
                      <>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            كلمة الحماية الجديدة *
                          </label>
                          <input
                            type="password"
                            value={newPin}
                            onChange={(e) => setNewPin(e.target.value)}
                            placeholder="4 أحرف أو أرقام على الأقل"
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            تأكيد الجديدة *
                          </label>
                          <input
                            type="password"
                            value={confirmPin}
                            onChange={(e) => setConfirmPin(e.target.value)}
                            placeholder="أعد كتابة الكلمة"
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {formError}
            </div>
          )}

          {savedSuccess && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>تم حفظ معلومات المؤسسة وإعدادات النظام بنجاح.</span>
            </div>
          )}

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#0F5132] text-white text-sm font-bold hover:bg-[#0c4128] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              {saving
                ? 'جاري الحفظ...'
                : isInitialOnboarding
                  ? 'حفظ المعلومات وبدء العمل في البرنامج'
                  : 'حفظ الإعدادات'}
            </button>
          </div>
        </form>
      </div>

      {(onExportFullBackup || onImportFullBackup) && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                النسخة الاحتياطية الشاملة (نقل البيانات بين الأجهزة بدون نت)
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                {isLocalMode
                  ? 'بما أنك تعمل بالوضع المحلي على هذا الجهاز، يُنصح بحفظ نسخة احتياطية دورياً تضم إعدادات الثانوية وقائمة التلاميذ وسجلات الحضور والتقارير والصور.'
                  : 'صدّر نسخة شاملة من بيانات ثانويّتك إلى ملف واحد لحفظها أو استيرادها لاحقاً في الوضع المحلي بدون إنترنت.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {onExportFullBackup && !isInitialOnboarding && (
                <button
                  type="button"
                  onClick={() => {
                    onExportFullBackup();
                    setBackupMessage('تم تحميل ملف النسخة الاحتياطية الكاملة بنجاح.');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <HardDriveDownload className="w-4 h-4 text-[#0F5132]" />
                  تصدير نسخة كاملة (.json)
                </button>
              )}

              {onImportFullBackup && (
                <>
                  <input
                    ref={backupFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setBackupMessage(null);
                      setRestoringBackup(true);
                      try {
                        await onImportFullBackup(file);
                        setBackupMessage('تمت استعادة جميع بيانات المؤسسة والصور من النسخة الاحتياطية بنجاح.');
                      } catch {
                        setBackupMessage('تعذر استعادة الملف. تأكد من اختيار ملف نسخة احتياطية صالحة.');
                      } finally {
                        setRestoringBackup(false);
                      }
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={restoringBackup}
                    onClick={() => backupFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F5132] text-white text-xs font-bold hover:bg-[#0c4128] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <HardDriveUpload className="w-4 h-4" />
                    {restoringBackup ? 'جاري الاستعادة...' : 'استعادة من نسخة احتياطية'}
                  </button>
                </>
              )}
            </div>
          </div>

          {backupMessage && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
              {backupMessage}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
