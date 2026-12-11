import React, { useMemo, useState } from 'react';
import {
  QrCode,
  FileSpreadsheet,
  BellRing,
  FileText,
  BookOpen,
  ChevronDown,
  ChevronUp,
  CreditCard,
} from 'lucide-react';
import {
  AppSection,
  AttendanceRecord,
  MEAL_LABELS,
  MealType,
  REGIME_MODE_LABELS,
  SchoolSettings,
  StudentRecord,
} from '../types';

interface Props {
  settings: SchoolSettings;
  students: StudentRecord[];
  attendance: AttendanceRecord[];
  onNavigate: (section: AppSection) => void;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const OverviewDashboard: React.FC<Props> = ({
  settings,
  students,
  attendance,
  onNavigate,
}) => {
  const [showGuide, setShowGuide] = useState(students.length === 0);
  const today = getTodayDateString();
  const primaryMeal: MealType = settings.enabledMeals.includes('lunch')
    ? 'lunch'
    : settings.enabledMeals[0] || 'lunch';

  const activeStudents = useMemo(
    () =>
      students.filter((s) => {
        if (!s.active) return false;
        if (settings.regimeMode === 'half_board') return s.regime === 'half_board';
        if (settings.regimeMode === 'boarding') return s.regime === 'boarding';
        return true;
      }),
    [students, settings.regimeMode]
  );

  const halfBoardCount = useMemo(
    () => activeStudents.filter((s) => s.regime === 'half_board').length,
    [activeStudents]
  );

  const boardingCount = useMemo(
    () => activeStudents.filter((s) => s.regime === 'boarding').length,
    [activeStudents]
  );

  const todayPresentCount = useMemo(() => {
    const presentSet = new Set(
      attendance
        .filter(
          (a) =>
            a.date === today &&
            a.mealType === primaryMeal &&
            a.status === 'present'
        )
        .map((a) => a.studentId)
    );
    return activeStudents.filter((s) => presentSet.has(s.id)).length;
  }, [attendance, activeStudents, today, primaryMeal]);

  const todayAbsentRecordedCount = useMemo(() => {
    const absentSet = new Set(
      attendance
        .filter(
          (a) =>
            a.date === today &&
            a.mealType === primaryMeal &&
            (a.status === 'absent_unjustified' || a.status === 'absent_justified')
        )
        .map((a) => a.studentId)
    );
    return activeStudents.filter((s) => absentSet.has(s.id)).length;
  }, [attendance, activeStudents, today, primaryMeal]);

  const alertStudentCount = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const rec of attendance) {
      if (rec.status === 'absent_unjustified') {
        counts[rec.studentId] = (counts[rec.studentId] || 0) + 1;
      }
    }
    return activeStudents.filter(
      (s) => (counts[s.id] || 0) >= settings.absenceAlertThreshold
    ).length;
  }, [attendance, activeStudents, settings.absenceAlertThreshold]);

  const classBreakdown = useMemo(() => {
    const presentSet = new Set(
      attendance
        .filter(
          (a) =>
            a.date === today &&
            a.mealType === primaryMeal &&
            a.status === 'present'
        )
        .map((a) => a.studentId)
    );
    const map = new Map<
      string,
      { className: string; total: number; present: number; halfBoard: number; boarding: number }
    >();

    for (const st of activeStudents) {
      const existing = map.get(st.className) || {
        className: st.className,
        total: 0,
        present: 0,
        halfBoard: 0,
        boarding: 0,
      };
      existing.total += 1;
      if (presentSet.has(st.id)) existing.present += 1;
      if (st.regime === 'half_board') existing.halfBoard += 1;
      else existing.boarding += 1;
      map.set(st.className, existing);
    }

    return Array.from(map.values()).sort((a, b) =>
      a.className.localeCompare(b.className, 'ar')
    );
  }, [activeStudents, attendance, today, primaryMeal]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
            <span>{settings.wilaya}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{settings.academicYear}</span>
            <span aria-hidden="true">·</span>
            <span>{REGIME_MODE_LABELS[settings.regimeMode]}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            {settings.schoolName} — لوحة المتابعة اليومية
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            المشرف المسؤول: {settings.supervisorName} · الوجبة الرئيسية اليوم: {MEAL_LABELS[primaryMeal]} ({today})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('scanner')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F5132] text-white text-sm font-bold hover:bg-[#0c4128] transition-colors cursor-pointer whitespace-nowrap"
          >
            <QrCode className="w-4 h-4" />
            فتح مسح الدخول
          </button>
          <button
            type="button"
            onClick={() => onNavigate('import')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            سحب من الرقمنة / Excel
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">المستفيدون المسجلون</p>
          <p className="text-3xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {activeStudents.length}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            نصف داخلي: <span className="font-mono tabular-nums">{halfBoardCount}</span> · داخلي:{' '}
            <span className="font-mono tabular-nums">{boardingCount}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            الحاضرون ({MEAL_LABELS[primaryMeal]})
          </p>
          <p className="text-3xl font-bold text-[#0F5132] font-mono tabular-nums mt-2">
            {todayPresentCount}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            نسبة الحضور:{' '}
            <span className="font-mono tabular-nums">
              {activeStudents.length > 0
                ? `${Math.round((todayPresentCount / activeStudents.length) * 100)}%`
                : '0%'}
            </span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            الغائبون عن {MEAL_LABELS[primaryMeal]}
          </p>
          <p className="text-3xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {activeStudents.length > 0
              ? activeStudents.length - todayPresentCount
              : 0}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            تم تثبيتهم في السجل:{' '}
            <span className="font-mono tabular-nums">{todayAbsentRecordedCount}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            إشعارات الغياب (≥ {settings.absenceAlertThreshold} وجبات)
          </p>
          <p
            className={`text-3xl font-bold font-mono tabular-nums mt-2 ${
              alertStudentCount > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {alertStudentCount}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('alerts')}
            className="text-xs font-semibold text-[#0F5132] hover:underline mt-2 inline-block cursor-pointer"
          >
            عرض وإصدار الإشعارات
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="w-full px-6 py-4 flex items-center justify-between text-right hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <BookOpen className="w-5 h-5 text-[#0F5132] shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                دليل سير العمل اليومي لمشرف التربية في المطعم المدرسي
              </h2>
              <p className="text-xs text-slate-500">
                الخطوات العملية المعتمدة في الثانويات للربط بين مشرف التربية ومستشار التربية والمقتصدية
              </p>
            </div>
          </div>
          {showGuide ? (
            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
          )}
        </button>

        {showGuide && (
          <div className="px-6 pb-6 pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-700 leading-relaxed">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/70">
              <p className="font-bold text-slate-900 mb-1.5">
                01. ضبط القوائم وتصفية النظام
              </p>
              <p>
                في بداية السنة أو عند كل تحيين، يسحب المشرف قوائم التلاميذ من أرضية الرقمنة عبر أداة المفضلة أو ملف Excel. يقوم البرنامج بتصفية التلاميذ تلقائياً (نصف داخلي / داخلي) واستبعاد الخارجي، مع توزيعهم حسب الأقسام.
              </p>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/70">
              <p className="font-bold text-slate-900 mb-1.5">
                02. البطاقات والمراقبة عند الدخول
              </p>
              <p>
                تُطبع بطاقات الإطعام برمز QR وصورة التلميذ. عند دخول المطعم، يمسح المشرف البطاقة بالكاميرا أو قارئ الباركود، فيتسجل الحضور وتُحسب قائمة الغائبين عن الوجبة تلقائياً.
              </p>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/70">
              <p className="font-bold text-slate-900 mb-1.5">
                03. التقرير اليومي وإشعار الغياب
              </p>
              <p>
                بنهاية الوجبة يثبّت المشرف الغائبين ويطبع «التقرير اليومي للإطعام» لتقديمه لمستشار التربية والمقتصد (لضبط الحصص الغذائية ومنع التبذير)، كما يُطبع إشعار غياب لكل تلميذ تجاوز 3 وجبات.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="text-base font-bold text-slate-900">
              توزيع المستفيدين والحضور اليوم حسب الأقسام
            </h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {classBreakdown.length} قسم
            </span>
          </div>

          {classBreakdown.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm text-slate-600 mb-4">
                لم يتم استيراد أو إضافة تلاميذ مستفيدين من المطعم بعد.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('import')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F5132] text-white text-sm font-semibold hover:bg-[#0c4128] cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                استيراد التلاميذ الآن
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-5 py-3 font-semibold">القسم / الفوج</th>
                    <th className="px-4 py-3 font-semibold">نصف داخلي</th>
                    <th className="px-4 py-3 font-semibold">داخلي</th>
                    <th className="px-4 py-3 font-semibold">الإجمالي</th>
                    <th className="px-4 py-3 font-semibold">حاضرون اليوم</th>
                    <th className="px-4 py-3 font-semibold">غائبون اليوم</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classBreakdown.map((row) => (
                    <tr key={row.className} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-semibold text-slate-900">
                        {row.className}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                        {row.halfBoard}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                        {row.boarding}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums font-semibold text-slate-900">
                        {row.total}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-[#0F5132] font-semibold">
                        {row.present}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                        {row.total - row.present}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-bold text-slate-900 mb-3">
            الوصول السريع للأدوات
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('cards')}
            className="w-full flex items-center justify-between p-3.5 rounded-lg border border-slate-200 hover:border-[#0F5132] hover:bg-slate-50 transition-colors text-right cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <CreditCard className="w-5 h-5 text-[#0F5132] shrink-0" />
              <div>
                <p className="text-sm font-bold text-slate-900">بطاقات الإطعام QR</p>
                <p className="text-xs text-slate-500">إضافة الصور والطباعة الجماعية</p>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="w-full flex items-center justify-between p-3.5 rounded-lg border border-slate-200 hover:border-[#0F5132] hover:bg-slate-50 transition-colors text-right cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <FileText className="w-5 h-5 text-[#0F5132] shrink-0" />
              <div>
                <p className="text-sm font-bold text-slate-900">تقرير مشرف التربية</p>
                <p className="text-xs text-slate-500">التقرير اليومي وحصر الحصص للمقتصد</p>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('alerts')}
            className="w-full flex items-center justify-between p-3.5 rounded-lg border border-slate-200 hover:border-amber-600 hover:bg-slate-50 transition-colors text-right cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <BellRing className="w-5 h-5 text-amber-700 shrink-0" />
              <div>
                <p className="text-sm font-bold text-slate-900">إشعارات الغياب</p>
                <p className="text-xs text-slate-500">متابعة المتغيبين أكثر من 3 وجبات</p>
              </div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
