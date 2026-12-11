import React, { useMemo } from 'react';
import {
  ArrowLeft,
  BellRing,
  Building2,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  QrCode,
  ShieldAlert,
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
import { SchoolLogoBadge } from './SchoolLogoBadge';

interface Props {
  settings: SchoolSettings;
  students: StudentRecord[];
  attendance: AttendanceRecord[];
  reportsCount: number;
  alertCount: number;
  customLogoUrl?: string | null;
  onNavigate: (section: AppSection, reportTab?: 'daily' | 'monthly') => void;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const PortalHomeView: React.FC<Props> = ({
  settings,
  students,
  attendance,
  reportsCount,
  alertCount,
  customLogoUrl,
  onNavigate,
}) => {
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

  const frozenCount = useMemo(
    () => students.filter((s) => !s.active).length,
    [students]
  );

  const portalCards: Array<{
    id: string;
    section: AppSection;
    reportTab?: 'daily' | 'monthly';
    title: string;
    subtitle: string;
    statText: string;
    icon: React.FC<{ className?: string }>;
    circleBg: string;
    buttonBg: string;
    urgent?: boolean;
  }> = [
    {
      id: 'scanner',
      section: 'scanner',
      title: 'مسح الدخول اليومي',
      subtitle: 'كاميرا QR وقارئ الباركود ومنع الإعادة',
      statText: `${todayPresentCount} / ${activeStudents.length} حاضر اليوم`,
      icon: QrCode,
      circleBg: 'bg-[#0F5132]',
      buttonBg: 'bg-[#0F5132] hover:bg-[#0c4128]',
    },
    {
      id: 'import',
      section: 'import',
      title: 'التلاميذ والرقمنة',
      subtitle: 'أداة السحب، ملفات Excel، التجميد والصور',
      statText: `${students.length} مسجل${frozenCount > 0 ? ` · ${frozenCount} مجمد` : ''}`,
      icon: FileSpreadsheet,
      circleBg: 'bg-sky-700',
      buttonBg: 'bg-sky-700 hover:bg-sky-800',
    },
    {
      id: 'cards',
      section: 'cards',
      title: 'بطاقات الإطعام QR',
      subtitle: 'إعداد البطاقات بالصور والباركود للطباعة A4',
      statText: `${activeStudents.length} بطاقة جاهزة`,
      icon: CreditCard,
      circleBg: 'bg-teal-700',
      buttonBg: 'bg-teal-700 hover:bg-teal-800',
    },
    {
      id: 'alerts',
      section: 'alerts',
      title: 'إشعارات الغياب',
      subtitle: `رصد المتغيبين (≥ ${settings.absenceAlertThreshold} وجبات) وإشعار الولي`,
      statText:
        alertCount > 0 ? `${alertCount} تلميذ قيد التنبيه` : 'لا توجد تنبيهات غياب',
      icon: BellRing,
      circleBg: alertCount > 0 ? 'bg-red-700' : 'bg-amber-700',
      buttonBg:
        alertCount > 0
          ? 'bg-red-700 hover:bg-red-800'
          : 'bg-amber-700 hover:bg-amber-800',
      urgent: alertCount > 0,
    },
    {
      id: 'daily_report',
      section: 'reports',
      reportTab: 'daily',
      title: 'تقرير مشرف التربية اليومي',
      subtitle: 'حصر التلاميذ ووجبات الأساتذة للتأشيرة والطباعة',
      statText: `${MEAL_LABELS[primaryMeal]} · ${today}`,
      icon: FileText,
      circleBg: 'bg-emerald-800',
      buttonBg: 'bg-emerald-800 hover:bg-emerald-900',
    },
    {
      id: 'monthly_report',
      section: 'reports',
      reportTab: 'monthly',
      title: 'كشف المقتصدية (شهري/Excel)',
      subtitle: 'الحصيلة الأسبوعية والشهرية للوجبات المقدمة',
      statText: `${reportsCount} تقرير يومي محفوظ`,
      icon: ClipboardList,
      circleBg: 'bg-cyan-700',
      buttonBg: 'bg-cyan-700 hover:bg-cyan-800',
    },
    {
      id: 'overview',
      section: 'overview',
      title: 'لوحة المتابعة التفصيلية',
      subtitle: 'نسب الحضور الفورية وتوزيع الأقسام التربوية',
      statText:
        activeStudents.length > 0
          ? `نسبة الحضور ${Math.round((todayPresentCount / activeStudents.length) * 100)}%`
          : 'إحصائيات عامة',
      icon: LayoutDashboard,
      circleBg: 'bg-slate-700',
      buttonBg: 'bg-slate-700 hover:bg-slate-800',
    },
    {
      id: 'settings',
      section: 'settings',
      title: 'معلومات المؤسسة',
      subtitle: 'اسم الثانوية، الطاقم الإداري، ونظام التصفية',
      statText: REGIME_MODE_LABELS[settings.regimeMode],
      icon: Building2,
      circleBg: 'bg-slate-600',
      buttonBg: 'bg-slate-600 hover:bg-slate-700',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3.5">
            <SchoolLogoBadge
              mode={settings.logoMode || 'default'}
              customLogoUrl={customLogoUrl}
              className="w-12 h-12"
            />
            <div>
              <p className="text-xs font-semibold text-[#0F5132]">
                فضاء مشرف التربية — تسيير المطعم المدرسي
              </p>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-0.5">
                {settings.schoolName}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {settings.wilaya} · السنة الدراسية:{' '}
                <span className="font-mono tabular-nums">{settings.academicYear}</span> ·{' '}
                المشرف: {settings.supervisorName}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 shrink-0">
            <div>
              <span className="text-slate-500">تاريخ اليوم: </span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {today}
              </span>
            </div>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <div>
              <span className="text-slate-500">الوجبة: </span>
              <span className="font-bold text-[#0F5132]">
                {MEAL_LABELS[primaryMeal]}
              </span>
            </div>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <div>
              <span className="text-slate-500">النظام: </span>
              <span className="font-semibold text-slate-800">
                {REGIME_MODE_LABELS[settings.regimeMode]}
              </span>
            </div>
          </div>
        </div>

        {students.length === 0 ? (
          <div className="mt-4 p-3.5 rounded-lg bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
            <span>
              <strong>بداية العمل:</strong> لم يتم إدراج قائمة التلاميذ بعد. ابدأ بالدخول إلى «التلاميذ والرقمنة» لسحب المستفيدين وتصفيتهم تلقائياً.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className="px-3.5 py-1.5 rounded-md bg-amber-800 text-white font-bold hover:bg-amber-900 cursor-pointer whitespace-nowrap"
            >
              سحب التلاميذ الآن
            </button>
          </div>
        ) : alertCount > 0 ? (
          <div className="mt-4 p-3.5 rounded-lg bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-3 text-xs text-red-900">
            <span className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="w-4 h-4 text-red-700 shrink-0" />
              <span>
                تنبيه مواظبة: يوجد{' '}
                <strong className="font-mono tabular-nums">{alertCount}</strong> تلميذ
                بلغوا {settings.absenceAlertThreshold} وجبات غياب غير مبرر أو أكثر.
              </span>
            </span>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="px-3.5 py-1.5 rounded-md bg-red-700 text-white font-bold hover:bg-red-800 cursor-pointer whitespace-nowrap"
            >
              معاينة الإشعارات
            </button>
          </div>
        ) : (
          <div className="mt-4 p-3 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
            <span>
              اختر أحد الوحدات أدناه للعمل مباشرة في تسيير المطعم المدرسي، بطاقات التلاميذ، أو تقارير المقتصدية.
            </span>
            <span className="font-mono tabular-nums text-slate-700 font-semibold">
              المستفيدون النشطون: {activeStudents.length}
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {portalCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.id}
              onClick={() => onNavigate(card.section, card.reportTab)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onNavigate(card.section, card.reportTab);
                }
              }}
              className="group bg-white border border-slate-200 hover:border-slate-300 rounded-xl overflow-hidden flex flex-col justify-between transition-all hover:shadow-md cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0F5132]/40"
            >
              <div className="p-5 flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <h2 className="text-base font-extrabold text-slate-900 leading-snug group-hover:text-[#0F5132] transition-colors">
                    {card.title}
                  </h2>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {card.subtitle}
                  </p>
                  <p
                    className={`text-[11px] font-bold font-mono tabular-nums pt-1 ${
                      card.urgent ? 'text-red-700' : 'text-slate-700'
                    }`}
                  >
                    {card.statText}
                  </p>
                </div>

                <div
                  className={`w-14 h-14 rounded-full ${card.circleBg} text-white flex items-center justify-center shrink-0 shadow-sm group-hover:scale-105 transition-transform`}
                >
                  <Icon className="w-7 h-7" />
                </div>
              </div>

              <div
                className={`${card.buttonBg} text-white px-4 py-2.5 flex items-center justify-between text-xs font-bold transition-colors`}
              >
                <span>الدخول</span>
                <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
