import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, Printer, Save } from 'lucide-react';
import {
  AttendanceRecord,
  DailyReport,
  MEAL_LABELS,
  MealType,
  REGIME_LABELS,
  SCHEMA_LIMITS,
  SchoolSettings,
  StudentRecord,
} from '../types';
import {
  exportMonthlyReportToExcel,
  MonthlyReportExportRow,
} from '../utils/importParser';
import { SchoolLogoBadge } from './SchoolLogoBadge';

interface Props {
  settings: SchoolSettings;
  students: StudentRecord[];
  attendance: AttendanceRecord[];
  reports: DailyReport[];
  initialTab?: 'daily' | 'monthly';
  customLogoUrl?: string | null;
  onSaveReport: (
    report: Omit<DailyReport, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getStartOfMonthString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

function getWeekAgoString(): string {
  const now = new Date();
  now.setDate(now.getDate() - 6);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const SupervisorReportView: React.FC<Props> = ({
  settings,
  students,
  attendance,
  reports,
  initialTab = 'daily',
  customLogoUrl,
  onSaveReport,
}) => {
  const [viewMode, setViewMode] = useState<'daily' | 'monthly'>(initialTab);

  useEffect(() => {
    setViewMode(initialTab);
  }, [initialTab]);

  const [reportDate, setReportDate] = useState(getTodayDateString());
  const [mealFilter, setMealFilter] = useState<MealType | 'all'>(
    settings.enabledMeals.length === 1 ? settings.enabledMeals[0] : 'all'
  );
  const [staffMeals, setStaffMeals] = useState<number>(0);
  const [canteenCondition, setCanteenCondition] = useState(
    'ظروف عادية ومنظمة، احترام قواعد النظافة والانضباط داخل القاعة.'
  );
  const [supervisorNotes, setSupervisorNotes] = useState(
    'تم حصر الحضور الفعلي وموافاة مصالح المقتصدية بعدد الحصص المستهلكة لضبط التموين.'
  );
  const [bursarNotified, setBursarNotified] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const [startDate, setStartDate] = useState(getStartOfMonthString());
  const [endDate, setEndDate] = useState(getTodayDateString());
  const [periodMeal, setPeriodMeal] = useState<MealType>(
    settings.enabledMeals.includes('lunch')
      ? 'lunch'
      : settings.enabledMeals[0] || 'lunch'
  );

  useEffect(() => {
    const existing = reports.find(
      (r) => r.date === reportDate && r.mealType === mealFilter
    );
    if (existing) {
      setCanteenCondition(existing.canteenCondition);
      setSupervisorNotes(existing.supervisorNotes);
      setBursarNotified(existing.bursarNotified);
      setStaffMeals(existing.staffMeals ?? 0);
    } else {
      setStaffMeals(0);
    }
  }, [reportDate, mealFilter, reports]);

  const activeStudents = useMemo(() => {
    return students.filter((s) => {
      if (!s.active) return false;
      if (settings.regimeMode === 'half_board' && s.regime !== 'half_board') return false;
      if (settings.regimeMode === 'boarding' && s.regime !== 'boarding') return false;
      return true;
    });
  }, [students, settings.regimeMode]);

  const mealSummaryRows = useMemo(() => {
    const mealsToShow: MealType[] =
      mealFilter === 'all' ? settings.enabledMeals : [mealFilter];

    return mealsToShow.map((meal) => {
      const eligibleForMeal = activeStudents.filter(
        (s) => meal === 'lunch' || s.regime === 'boarding'
      );
      const dayRecords = attendance.filter(
        (a) => a.date === reportDate && a.mealType === meal
      );
      const presentSet = new Set(
        dayRecords.filter((r) => r.status === 'present').map((r) => r.studentId)
      );
      const justifiedSet = new Set(
        dayRecords
          .filter((r) => r.status === 'absent_justified')
          .map((r) => r.studentId)
      );

      const total = eligibleForMeal.length;
      const present = eligibleForMeal.filter((s) => presentSet.has(s.id)).length;
      const justified = eligibleForMeal.filter((s) => justifiedSet.has(s.id)).length;
      const absent = Math.max(0, total - present);

      return {
        meal,
        label: MEAL_LABELS[meal],
        total,
        present,
        absent,
        justified,
      };
    });
  }, [activeStudents, attendance, reportDate, mealFilter, settings.enabledMeals]);

  const totals = useMemo(() => {
    const primary = mealSummaryRows.find((r) => r.meal === 'lunch') || mealSummaryRows[0];
    if (!primary) {
      return { totalEligible: 0, presentCount: 0, absentCount: 0, justifiedCount: 0 };
    }
    return {
      totalEligible: primary.total,
      presentCount: primary.present,
      absentCount: primary.absent,
      justifiedCount: primary.justified,
    };
  }, [mealSummaryRows]);

  const totalKitchenMealsToday = totals.presentCount + Math.max(0, staffMeals);

  const absentDetailsForDate = useMemo(() => {
    const targetMeals: MealType[] =
      mealFilter === 'all' ? settings.enabledMeals : [mealFilter];

    const list: Array<{
      student: StudentRecord;
      meal: MealType;
      statusLabel: string;
      note: string;
    }> = [];

    for (const meal of targetMeals) {
      const eligible = activeStudents.filter(
        (s) => meal === 'lunch' || s.regime === 'boarding'
      );
      const dayMap = new Map(
        attendance
          .filter((a) => a.date === reportDate && a.mealType === meal)
          .map((a) => [a.studentId, a])
      );
      for (const st of eligible) {
        const rec = dayMap.get(st.id);
        if (!rec || rec.status !== 'present') {
          list.push({
            student: st,
            meal,
            statusLabel:
              rec?.status === 'absent_justified' ? 'غياب مبرر' : 'غياب غير مبرر',
            note: rec?.note || '—',
          });
        }
      }
    }
    return list;
  }, [activeStudents, attendance, reportDate, mealFilter, settings.enabledMeals]);

  const monthlyRows = useMemo<MonthlyReportExportRow[]>(() => {
    const dateSet = new Set<string>();
    for (const rec of attendance) {
      if (
        rec.mealType === periodMeal &&
        rec.date >= startDate &&
        rec.date <= endDate
      ) {
        dateSet.add(rec.date);
      }
    }
    for (const rep of reports) {
      if (rep.date >= startDate && rep.date <= endDate) {
        dateSet.add(rep.date);
      }
    }

    const halfBoardEligibleStudents = activeStudents.filter(
      (s) => s.regime === 'half_board' && periodMeal === 'lunch'
    );
    const boardingEligibleStudents = activeStudents.filter(
      (s) => s.regime === 'boarding'
    );
    const halfBoardEligibleSet = new Set(halfBoardEligibleStudents.map((s) => s.id));
    const boardingEligibleSet = new Set(boardingEligibleStudents.map((s) => s.id));

    return Array.from(dateSet)
      .sort((a, b) => a.localeCompare(b))
      .map((date) => {
        const dayPresentIds = new Set(
          attendance
            .filter(
              (a) =>
                a.date === date &&
                a.mealType === periodMeal &&
                a.status === 'present'
            )
            .map((a) => a.studentId)
        );

        let halfBoardPresent = 0;
        let boardingPresent = 0;
        for (const id of dayPresentIds) {
          if (halfBoardEligibleSet.has(id)) halfBoardPresent++;
          else if (boardingEligibleSet.has(id)) boardingPresent++;
        }

        const matchedReport =
          reports.find((r) => r.date === date && r.mealType === periodMeal) ||
          reports.find((r) => r.date === date && r.mealType === 'all') ||
          reports.find((r) => r.date === date);
        const dayStaffMeals = matchedReport?.staffMeals ?? 0;

        const halfBoardEligible = halfBoardEligibleStudents.length;
        const boardingEligible = boardingEligibleStudents.length;
        const totalStudentsPresent = halfBoardPresent + boardingPresent;

        return {
          date,
          halfBoardEligible,
          halfBoardPresent,
          boardingEligible,
          boardingPresent,
          staffMeals: dayStaffMeals,
          totalMealsServed: totalStudentsPresent + dayStaffMeals,
          absentStudents: Math.max(
            0,
            halfBoardEligible + boardingEligible - totalStudentsPresent
          ),
        };
      });
  }, [activeStudents, attendance, reports, startDate, endDate, periodMeal]);

  const monthlyTotals = useMemo(() => {
    return monthlyRows.reduce(
      (acc, r) => ({
        halfBoardPresent: acc.halfBoardPresent + r.halfBoardPresent,
        boardingPresent: acc.boardingPresent + r.boardingPresent,
        staffMeals: acc.staffMeals + r.staffMeals,
        totalMealsServed: acc.totalMealsServed + r.totalMealsServed,
        absentStudents: acc.absentStudents + r.absentStudents,
      }),
      {
        halfBoardPresent: 0,
        boardingPresent: 0,
        staffMeals: 0,
        totalMealsServed: 0,
        absentStudents: 0,
      }
    );
  }, [monthlyRows]);

  const handleSave = async () => {
    setSaving(true);
    setSavedBanner(false);
    try {
      await onSaveReport({
        date: reportDate,
        mealType: mealFilter,
        totalEligible: totals.totalEligible,
        presentCount: totals.presentCount,
        absentCount: totals.absentCount,
        justifiedCount: totals.justifiedCount,
        staffMeals: Math.min(1000, Math.max(0, Math.round(staffMeals))),
        supervisorNotes,
        canteenCondition,
        bursarNotified,
      });
      setSavedBanner(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            التقارير وكشف المقتصدية — مشرف التربية
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            التقرير اليومي الموجه لمستشار التربية والمقتصد، بالإضافة إلى الكشف الأسبوعي والشهري للإطعام.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('daily')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'daily'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            التقرير اليومي
          </button>
          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'monthly'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            الكشف الشهري والأسبوعي للمقتصدية
          </button>
        </div>
      </div>

      {viewMode === 'daily' ? (
        <>
          <div className="no-print bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
              />

              <select
                value={mealFilter}
                onChange={(e) => setMealFilter(e.target.value as MealType | 'all')}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="all">ملخص اليوم كاملاً</option>
                {settings.enabledMeals.map((m) => (
                  <option key={m} value={m}>
                    {MEAL_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-4 h-4 text-[#0F5132]" />
                {saving ? 'جاري الحفظ...' : 'حفظ التقرير'}
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F5132] text-white text-xs font-bold hover:bg-[#0c4128] cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                طباعة التقرير (A4)
              </button>
            </div>
          </div>

          {savedBanner && (
            <div className="no-print p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>تم حفظ التقرير اليومي في السجل بنجاح.</span>
            </div>
          )}

          <div className="no-print bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1.5">
                وجبات الأساتذة المناوبين والضيوف
              </label>
              <input
                type="number"
                min={0}
                max={1000}
                value={staffMeals}
                onChange={(e) =>
                  setStaffMeals(
                    Math.min(1000, Math.max(0, Number(e.target.value) || 0))
                  )
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono tabular-nums"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                تضاف إلى إجمالي الوجبات المقدمة في المطبخ للمقتصدية.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1.5">
                الحالة التنظيمية والنظافة داخل المطعم
              </label>
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.canteenCondition}
                value={canteenCondition}
                onChange={(e) => setCanteenCondition(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bursarNotified}
                  onChange={(e) => setBursarNotified(e.target.checked)}
                  className="rounded border-slate-300 text-[#0F5132]"
                />
                تم إبلاغ مصالح المقتصدية (المسير المالي) بعدد الحصص والغائبين
              </label>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-bold text-slate-800 mb-1.5">
                ملاحظات مشرف التربية
              </label>
              <textarea
                rows={2}
                maxLength={SCHEMA_LIMITS.supervisorNotes}
                value={supervisorNotes}
                onChange={(e) => setSupervisorNotes(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="bg-white border border-slate-300 rounded-xl p-8 print:border-0 print:p-2 space-y-6 text-slate-900">
            <div className="text-center border-b border-slate-300 pb-4 space-y-1">
              <p className="text-sm font-bold">الجمهورية الجزائرية الديمقراطية الشعبية</p>
              <p className="text-xs font-semibold">وزارة التربية الوطنية</p>
              <div className="flex items-center justify-between text-xs pt-3">
                <div className="text-right space-y-0.5">
                  <p>{settings.wilaya}</p>
                  <p className="font-bold text-sm">{settings.schoolName}</p>
                </div>
                <SchoolLogoBadge
                  mode={settings.logoMode || 'default'}
                  customLogoUrl={customLogoUrl}
                  className="w-12 h-12"
                />
                <div className="text-left space-y-0.5 font-mono tabular-nums">
                  <p>السنة الدراسية: {settings.academicYear}</p>
                  <p>التاريخ: {reportDate}</p>
                </div>
              </div>
            </div>

            <div className="text-center">
              <h3 className="text-lg font-extrabold">
                التقرير اليومي للإطعام المدرسي (مشرف التربية)
              </h3>
            </div>

            <div>
              <h4 className="text-xs font-bold mb-2">
                1. جدول حصر التلاميذ المستفيدين والوجبات المقدمة:
              </h4>
              <table className="w-full text-xs border border-slate-400">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="border border-slate-400 px-3 py-2 text-right">الوجبة</th>
                    <th className="border border-slate-400 px-3 py-2 text-center">المسجلون</th>
                    <th className="border border-slate-400 px-3 py-2 text-center">الحاضرون فعلياً</th>
                    <th className="border border-slate-400 px-3 py-2 text-center">الغائبون</th>
                    <th className="border border-slate-400 px-3 py-2 text-center">المبرر منها</th>
                    <th className="border border-slate-400 px-3 py-2 text-center">نسبة الحضور</th>
                  </tr>
                </thead>
                <tbody>
                  {mealSummaryRows.map((row) => (
                    <tr key={row.meal}>
                      <td className="border border-slate-400 px-3 py-2 font-semibold">
                        {row.label}
                      </td>
                      <td className="border border-slate-400 px-3 py-2 text-center font-mono tabular-nums">
                        {row.total}
                      </td>
                      <td className="border border-slate-400 px-3 py-2 text-center font-mono tabular-nums font-bold">
                        {row.present}
                      </td>
                      <td className="border border-slate-400 px-3 py-2 text-center font-mono tabular-nums">
                        {row.absent}
                      </td>
                      <td className="border border-slate-400 px-3 py-2 text-center font-mono tabular-nums">
                        {row.justified}
                      </td>
                      <td className="border border-slate-400 px-3 py-2 text-center font-mono tabular-nums">
                        {row.total > 0 ? `${Math.round((row.present / row.total) * 100)}%` : '0%'}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-semibold">
                    <td className="border border-slate-400 px-3 py-2">
                      وجبات الأساتذة المناوبين والضيوف
                    </td>
                    <td className="border border-slate-400 px-3 py-2 text-center">—</td>
                    <td className="border border-slate-400 px-3 py-2 text-center font-mono tabular-nums">
                      {staffMeals}
                    </td>
                    <td className="border border-slate-400 px-3 py-2 text-center">—</td>
                    <td className="border border-slate-400 px-3 py-2 text-center">—</td>
                    <td className="border border-slate-400 px-3 py-2 text-center">—</td>
                  </tr>
                  <tr className="bg-slate-100 font-bold">
                    <td className="border border-slate-400 px-3 py-2">
                      إجمالي الوجبات المقدمة من المطبخ (الوجبة الرئيسية)
                    </td>
                    <td className="border border-slate-400 px-3 py-2 text-center font-mono tabular-nums">
                      {totals.totalEligible}
                    </td>
                    <td className="border border-slate-400 px-3 py-2 text-center font-mono tabular-nums text-[#0F5132]">
                      {totalKitchenMealsToday}
                    </td>
                    <td className="border border-slate-400 px-3 py-2 text-center font-mono tabular-nums">
                      {totals.absentCount}
                    </td>
                    <td className="border border-slate-400 px-3 py-2 text-center font-mono tabular-nums">
                      {totals.justifiedCount}
                    </td>
                    <td className="border border-slate-400 px-3 py-2 text-center">—</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div>
              <h4 className="text-xs font-bold mb-2">
                2. قائمة التلاميذ المتغيبين عن الوجبات ({absentDetailsForDate.length} حالة):
              </h4>
              {absentDetailsForDate.length === 0 ? (
                <p className="text-xs text-slate-600 border border-slate-300 p-3 rounded">
                  لا توجد حالات غياب مسجلة في هذا التاريخ.
                </p>
              ) : (
                <table className="w-full text-xs border border-slate-400">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="border border-slate-400 px-2.5 py-1.5 text-right">#</th>
                      <th className="border border-slate-400 px-2.5 py-1.5 text-right">اللقب والاسم</th>
                      <th className="border border-slate-400 px-2.5 py-1.5 text-right">القسم</th>
                      <th className="border border-slate-400 px-2.5 py-1.5 text-right">النظام</th>
                      <th className="border border-slate-400 px-2.5 py-1.5 text-right">الوجبة</th>
                      <th className="border border-slate-400 px-2.5 py-1.5 text-right">التبرير / الملاحظة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {absentDetailsForDate.slice(0, 60).map((item, idx) => (
                      <tr key={`${item.student.id}_${item.meal}`}>
                        <td className="border border-slate-400 px-2.5 py-1.5 font-mono tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-1.5 font-semibold">
                          {item.student.lastName} {item.student.firstName}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-1.5">
                          {item.student.className}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-1.5">
                          {REGIME_LABELS[item.student.regime]}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-1.5">
                          {MEAL_LABELS[item.meal]}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-1.5">
                          {item.statusLabel} {item.note !== '—' ? `(${item.note})` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="space-y-2 text-xs border border-slate-300 rounded p-4">
              <p>
                <strong>الحالة التنظيمية والنظافة:</strong> {canteenCondition}
              </p>
              <p>
                <strong>ملاحظات مشرف التربية:</strong> {supervisorNotes}
              </p>
              <p>
                <strong>إبلاغ المقتصدية بالحصص:</strong>{' '}
                {bursarNotified ? 'نعم، تم التبليغ في الوقت المناسب.' : 'قيد التبليغ.'}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-6 pt-6 text-xs font-bold text-center">
              <div>
                <p>مشرف التربية</p>
                <p className="font-normal text-slate-600 mt-1">{settings.supervisorName}</p>
                <div className="h-14" />
              </div>
              <div>
                <p>مستشار التربية</p>
                <p className="font-normal text-slate-600 mt-1">
                  {settings.advisorName || '........................'}
                </p>
                <div className="h-14" />
              </div>
              <div>
                <p>المسير المالي (المقتصد)</p>
                <p className="font-normal text-slate-600 mt-1">
                  {settings.bursarName || '........................'}
                </p>
                <div className="h-14" />
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="no-print bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setStartDate(getWeekAgoString());
                  setEndDate(getTodayDateString());
                }}
                className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                آخر 7 أيام (أسبوعي)
              </button>
              <button
                type="button"
                onClick={() => {
                  setStartDate(getStartOfMonthString());
                  setEndDate(getTodayDateString());
                }}
                className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                الشهر الحالي
              </button>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">من</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
                />
                <span className="text-slate-500">إلى</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>

              <select
                value={periodMeal}
                onChange={(e) => setPeriodMeal(e.target.value as MealType)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {settings.enabledMeals.map((m) => (
                  <option key={m} value={m}>
                    {MEAL_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={monthlyRows.length === 0}
                onClick={() =>
                  exportMonthlyReportToExcel({
                    schoolName: settings.schoolName,
                    academicYear: settings.academicYear,
                    startDate,
                    endDate,
                    rows: monthlyRows,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4 text-[#0F5132]" />
                تصدير كشف Excel
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F5132] text-white text-xs font-bold hover:bg-[#0c4128] cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                طباعة الكشف (A4)
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-300 rounded-xl p-8 print:border-0 print:p-2 space-y-6 text-slate-900">
            <div className="text-center border-b border-slate-300 pb-4 space-y-1">
              <p className="text-sm font-bold">الجمهورية الجزائرية الديمقراطية الشعبية</p>
              <p className="text-xs font-semibold">وزارة التربية الوطنية</p>
              <div className="flex items-center justify-between text-xs pt-3">
                <div className="text-right space-y-0.5">
                  <p>{settings.wilaya}</p>
                  <p className="font-bold text-sm">{settings.schoolName}</p>
                </div>
                <SchoolLogoBadge
                  mode={settings.logoMode || 'default'}
                  customLogoUrl={customLogoUrl}
                  className="w-12 h-12"
                />
                <div className="text-left space-y-0.5 font-mono tabular-nums">
                  <p>السنة الدراسية: {settings.academicYear}</p>
                  <p>
                    الفترة: {startDate} — {endDate}
                  </p>
                </div>
              </div>
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-lg font-extrabold">
                الكشف الدوري للوجبات المقدمة — موجه لمصالح المقتصدية
              </h3>
              <p className="text-xs text-slate-600">
                الوجبة المحتسبة: {MEAL_LABELS[periodMeal]} · عدد الأيام المسجلة:{' '}
                <span className="font-mono tabular-nums font-bold">{monthlyRows.length}</span>
              </p>
            </div>

            {monthlyRows.length === 0 ? (
              <div className="p-8 text-center border border-slate-200 rounded-lg text-xs text-slate-600">
                لا توجد سجلات حضور أو تقارير محفوظة ضمن هذه الفترة الزمنية.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border border-slate-400">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="border border-slate-400 px-3 py-2 text-right">التاريخ</th>
                      <th className="border border-slate-400 px-2.5 py-2 text-center">ن. داخلي مسجل</th>
                      <th className="border border-slate-400 px-2.5 py-2 text-center">ن. داخلي حاضر</th>
                      <th className="border border-slate-400 px-2.5 py-2 text-center">داخلي مسجل</th>
                      <th className="border border-slate-400 px-2.5 py-2 text-center">داخلي حاضر</th>
                      <th className="border border-slate-400 px-2.5 py-2 text-center">الأساتذة والضيوف</th>
                      <th className="border border-slate-400 px-2.5 py-2 text-center">إجمالي الوجبات</th>
                      <th className="border border-slate-400 px-2.5 py-2 text-center">الغياب المسجل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthlyRows.map((row) => (
                      <tr key={row.date}>
                        <td className="border border-slate-400 px-3 py-2 font-mono tabular-nums font-semibold">
                          {row.date}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-2 text-center font-mono tabular-nums">
                          {row.halfBoardEligible}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-2 text-center font-mono tabular-nums font-semibold">
                          {row.halfBoardPresent}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-2 text-center font-mono tabular-nums">
                          {row.boardingEligible}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-2 text-center font-mono tabular-nums font-semibold">
                          {row.boardingPresent}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-2 text-center font-mono tabular-nums">
                          {row.staffMeals}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-2 text-center font-mono tabular-nums font-bold text-[#0F5132]">
                          {row.totalMealsServed}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-2 text-center font-mono tabular-nums">
                          {row.absentStudents}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100 font-extrabold">
                      <td className="border border-slate-400 px-3 py-2">
                        المجموع التراكمي للفترة
                      </td>
                      <td className="border border-slate-400 px-2.5 py-2 text-center">—</td>
                      <td className="border border-slate-400 px-2.5 py-2 text-center font-mono tabular-nums">
                        {monthlyTotals.halfBoardPresent}
                      </td>
                      <td className="border border-slate-400 px-2.5 py-2 text-center">—</td>
                      <td className="border border-slate-400 px-2.5 py-2 text-center font-mono tabular-nums">
                        {monthlyTotals.boardingPresent}
                      </td>
                      <td className="border border-slate-400 px-2.5 py-2 text-center font-mono tabular-nums">
                        {monthlyTotals.staffMeals}
                      </td>
                      <td className="border border-slate-400 px-2.5 py-2 text-center font-mono tabular-nums text-[#0F5132]">
                        {monthlyTotals.totalMealsServed}
                      </td>
                      <td className="border border-slate-400 px-2.5 py-2 text-center font-mono tabular-nums">
                        {monthlyTotals.absentStudents}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            <div className="grid grid-cols-3 gap-6 pt-6 text-xs font-bold text-center">
              <div>
                <p>مشرف التربية</p>
                <p className="font-normal text-slate-600 mt-1">{settings.supervisorName}</p>
                <div className="h-14" />
              </div>
              <div>
                <p>مستشار التربية</p>
                <p className="font-normal text-slate-600 mt-1">
                  {settings.advisorName || '........................'}
                </p>
                <div className="h-14" />
              </div>
              <div>
                <p>المسير المالي (المقتصد)</p>
                <p className="font-normal text-slate-600 mt-1">
                  {settings.bursarName || '........................'}
                </p>
                <div className="h-14" />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
