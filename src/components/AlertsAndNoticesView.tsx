import React, { useMemo, useState } from 'react';
import { BellRing, Printer, User, CheckCircle2 } from 'lucide-react';
import {
  AttendanceRecord,
  MEAL_LABELS,
  REGIME_LABELS,
  SchoolSettings,
  StudentRecord,
} from '../types';
import { SchoolLogoBadge } from './SchoolLogoBadge';

interface Props {
  settings: SchoolSettings;
  students: StudentRecord[];
  attendance: AttendanceRecord[];
  photos: Record<string, string>;
  customLogoUrl?: string | null;
}

interface FlaggedStudent {
  student: StudentRecord;
  unjustifiedAbsences: AttendanceRecord[];
  justifiedAbsences: AttendanceRecord[];
  presentCount: number;
}

export const AlertsAndNoticesView: React.FC<Props> = ({
  settings,
  students,
  attendance,
  photos,
  customLogoUrl,
}) => {
  const [selectedNotice, setSelectedNotice] = useState<FlaggedStudent | null>(null);
  const [includeApproaching, setIncludeApproaching] = useState(false);

  const flaggedList = useMemo(() => {
    const byStudent = new Map<
      string,
      { unjustified: AttendanceRecord[]; justified: AttendanceRecord[]; present: number }
    >();

    for (const rec of attendance) {
      const entry = byStudent.get(rec.studentId) || {
        unjustified: [],
        justified: [],
        present: 0,
      };
      if (rec.status === 'absent_unjustified') entry.unjustified.push(rec);
      else if (rec.status === 'absent_justified') entry.justified.push(rec);
      else entry.present += 1;
      byStudent.set(rec.studentId, entry);
    }

    const threshold = includeApproaching
      ? Math.max(1, settings.absenceAlertThreshold - 1)
      : settings.absenceAlertThreshold;

    const list: FlaggedStudent[] = [];
    for (const st of students) {
      if (!st.active) continue;
      const stats = byStudent.get(st.id);
      if (!stats) continue;
      if (stats.unjustified.length >= threshold) {
        list.push({
          student: st,
          unjustifiedAbsences: stats.unjustified.sort((a, b) =>
            b.date.localeCompare(a.date)
          ),
          justifiedAbsences: stats.justified,
          presentCount: stats.present,
        });
      }
    }

    return list.sort(
      (a, b) => b.unjustifiedAbsences.length - a.unjustifiedAbsences.length
    );
  }, [students, attendance, settings.absenceAlertThreshold, includeApproaching]);

  const handlePrintNotice = (item: FlaggedStudent) => {
    setSelectedNotice(item);
    setTimeout(() => window.print(), 120);
  };

  return (
    <div className="space-y-6">
      <div className="no-print bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            إشعارات المتغيبين أكثر من {settings.absenceAlertThreshold} وجبات
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            يرصد النظام تلقائياً التلاميذ الذين بلغوا أو تجاوزوا حد الغياب غير المبرر لإشعار الولي ومستشار التربية.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={includeApproaching}
            onChange={(e) => setIncludeApproaching(e.target.checked)}
            className="rounded border-slate-300 text-[#0F5132]"
          />
          إظهار التلاميذ القريبين من الحد ({Math.max(1, settings.absenceAlertThreshold - 1)} وجبات)
        </label>
      </div>

      {flaggedList.length === 0 ? (
        <div className="no-print bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-[#0F5132] mx-auto" />
          <p className="text-sm font-bold text-slate-900">
            لا يوجد أي تلميذ متغيب تجاوز حد التنبيه حالياً
          </p>
          <p className="text-xs text-slate-500">
            عند اعتماد الغيابات في شاشة المراقبة اليومية، سيظهر هنا كل تلميذ يتجاوز {settings.absenceAlertThreshold} وجبات غياب غير مبررة.
          </p>
        </div>
      ) : (
        <div className="no-print grid grid-cols-1 md:grid-cols-2 gap-4">
          {flaggedList.map((item) => {
            const count = item.unjustifiedAbsences.length;
            const isCritical = count > settings.absenceAlertThreshold;
            const photoUrl = photos[item.student.id];

            return (
              <div
                key={item.student.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-lg border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                      {photoUrl ? (
                        <img
                          src={photoUrl}
                          alt={`${item.student.lastName} ${item.student.firstName}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 truncate">
                        {item.student.lastName} {item.student.firstName}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {item.student.className} · {REGIME_LABELS[item.student.regime]}
                      </p>
                      {item.student.guardianPhone && (
                        <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                          هاتف الولي: {item.student.guardianPhone}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-left shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold ${
                        isCritical ? 'text-red-700' : 'text-amber-700'
                      }`}
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      <span className="font-mono tabular-nums">{count}</span> وجبات غياب
                    </span>
                    <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                      حضور: {item.presentCount} · مبرر: {item.justifiedAbsences.length}
                    </p>
                  </div>
                </div>

                <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200/70 rounded-lg p-3">
                  <p className="font-semibold text-slate-800 mb-1">
                    تواريخ الغياب المسجلة:
                  </p>
                  <p className="leading-relaxed">
                    {item.unjustifiedAbsences
                      .slice(0, 6)
                      .map((a) => `${a.date} (${MEAL_LABELS[a.mealType]})`)
                      .join(' · ')}
                  </p>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedNotice(item)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    معاينة الإشعار
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePrintNotice(item)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F5132] text-white text-xs font-bold hover:bg-[#0c4128] cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    طباعة إشعار غياب
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedNotice && (
        <div className="bg-white border border-slate-300 rounded-xl p-8 max-w-3xl mx-auto print:border-0 print:p-2">
          <div className="no-print flex items-center justify-between pb-4 mb-6 border-b border-slate-200">
            <span className="text-xs font-bold text-slate-600">
              معاينة إشعار الغياب الجاهز للطباعة (A4)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSelectedNotice(null)}
                className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                إغلاق
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#0F5132] text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                طباعة الآن
              </button>
            </div>
          </div>

          <div className="space-y-6 text-sm text-slate-900 leading-relaxed">
            <div className="text-center space-y-1 border-b border-slate-300 pb-4">
              <p className="font-bold">الجمهورية الجزائرية الديمقراطية الشعبية</p>
              <p className="font-semibold">وزارة التربية الوطنية</p>
              <div className="flex items-center justify-between text-xs pt-3">
                <div className="text-right space-y-0.5">
                  <p>{settings.wilaya}</p>
                  <p className="font-bold">{settings.schoolName}</p>
                </div>
                <SchoolLogoBadge
                  mode={settings.logoMode || 'default'}
                  customLogoUrl={customLogoUrl}
                  className="w-12 h-12"
                />
                <div className="text-left space-y-0.5 font-mono tabular-nums">
                  <p>السنة الدراسية: {settings.academicYear}</p>
                  <p>التاريخ: {new Date().toISOString().slice(0, 10)}</p>
                </div>
              </div>
            </div>

            <div className="text-center py-2">
              <h3 className="text-lg font-extrabold underline underline-offset-8">
                إشعار بالغياب عن المطعم المدرسي
              </h3>
            </div>

            <div className="space-y-3">
              <p>
                <strong>إلى السيد(ة) ولي أمر التلميذ(ة):</strong>{' '}
                {selectedNotice.student.lastName} {selectedNotice.student.firstName}
              </p>
              <p>
                <strong>القسم:</strong> {selectedNotice.student.className} ·{' '}
                <strong>النظام:</strong> {REGIME_LABELS[selectedNotice.student.regime]} ·{' '}
                <strong>رقم التعريف:</strong>{' '}
                <span className="font-mono tabular-nums">
                  {selectedNotice.student.matricule}
                </span>
              </p>
              <p className="pt-2">
                يشرفني أن أعلمكم بأن ابنكم/ابنتكم المسجل(ة) في النظام{' '}
                {REGIME_LABELS[selectedNotice.student.regime]} قد تغيب(ت) عن وجبات المطعم المدرسي بدون تبرير مسبق بمجموع{' '}
                <strong className="font-mono tabular-nums">
                  ({selectedNotice.unjustifiedAbsences.length})
                </strong>{' '}
                وجبات، وذلك في التواريخ التالية:
              </p>
            </div>

            <table className="w-full text-xs border border-slate-400">
              <thead className="bg-slate-100">
                <tr>
                  <th className="border border-slate-400 px-3 py-2 text-right">#</th>
                  <th className="border border-slate-400 px-3 py-2 text-right">التاريخ</th>
                  <th className="border border-slate-400 px-3 py-2 text-right">الوجبة</th>
                  <th className="border border-slate-400 px-3 py-2 text-right">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {selectedNotice.unjustifiedAbsences.map((rec, idx) => (
                  <tr key={rec.id}>
                    <td className="border border-slate-400 px-3 py-1.5 font-mono tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-400 px-3 py-1.5 font-mono tabular-nums">
                      {rec.date}
                    </td>
                    <td className="border border-slate-400 px-3 py-1.5">
                      {MEAL_LABELS[rec.mealType]}
                    </td>
                    <td className="border border-slate-400 px-3 py-1.5">
                      غياب غير مبرر
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <p className="text-xs text-slate-700 pt-2">
              وعليه، يُرجى منكم الحضور إلى مكتب الاستشارة التربوية أو تقديم تبرير رسمي للغياب في أقرب الآجال تفادياً لتعليق الاستفادة من خدمة الإطعام المدرسي، وتطبيقاً للنظام الداخلي للمؤسسة.
            </p>

            <div className="grid grid-cols-2 gap-8 pt-8 text-xs font-bold text-center">
              <div>
                <p>مشرف التربية المكلف بالمطعم</p>
                <p className="mt-1 font-normal text-slate-600">
                  {settings.supervisorName}
                </p>
                <div className="h-16" />
              </div>
              <div>
                <p>تأشيرة مستشار التربية / الإدارة</p>
                <p className="mt-1 font-normal text-slate-600">
                  {settings.advisorName || '................................'}
                </p>
                <div className="h-16" />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
