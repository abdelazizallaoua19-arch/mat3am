import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { ImagePlus, Printer, Search, User } from 'lucide-react';
import {
  REGIME_LABELS,
  SchoolSettings,
  StudentRecord,
  StudentRegime,
} from '../types';
import { compressStudentImage, saveStudentPhoto } from '../utils/photoStore';
import { SchoolLogoBadge } from './SchoolLogoBadge';

interface Props {
  settings: SchoolSettings;
  students: StudentRecord[];
  photos: Record<string, string>;
  customLogoUrl?: string | null;
  onPhotoUpdated: (studentId: string, dataUrl: string) => Promise<void>;
}

type CodeMode = 'qr' | 'barcode' | 'both';

const BarcodeSvg: React.FC<{ value: string }> = ({ value }) => {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (svgRef.current && value) {
      try {
        JsBarcode(svgRef.current, value, {
          format: 'CODE128',
          width: 1.4,
          height: 30,
          displayValue: true,
          fontSize: 9,
          margin: 2,
          background: '#FFFFFF',
          lineColor: '#0F172A',
        });
      } catch {
        // ignore invalid barcode characters
      }
    }
  }, [value]);

  return <svg ref={svgRef} className="max-w-full h-auto" />;
};

export const CardsGeneratorView: React.FC<Props> = ({
  settings,
  students,
  photos,
  customLogoUrl,
  onPhotoUpdated,
}) => {
  const [classFilter, setClassFilter] = useState('ALL');
  const [regimeFilter, setRegimeFilter] = useState<'ALL' | StudentRegime>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [codeMode, setCodeMode] = useState<CodeMode>('both');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  const uniqueClasses = useMemo(() => {
    const set = new Set(students.map((s) => s.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [students]);

  const eligibleStudents = useMemo(() => {
    return students
      .filter((s) => {
        if (!s.active) return false;
        if (settings.regimeMode === 'half_board' && s.regime !== 'half_board') return false;
        if (settings.regimeMode === 'boarding' && s.regime !== 'boarding') return false;
        if (classFilter !== 'ALL' && s.className !== classFilter) return false;
        if (regimeFilter !== 'ALL' && s.regime !== regimeFilter) return false;
        if (searchTerm.trim()) {
          const q = searchTerm.trim().toLowerCase();
          const full = `${s.lastName} ${s.firstName} ${s.matricule}`.toLowerCase();
          if (!full.includes(q)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          a.className.localeCompare(b.className, 'ar') ||
          a.lastName.localeCompare(b.lastName, 'ar')
      );
  }, [students, settings.regimeMode, classFilter, regimeFilter, searchTerm]);

  useEffect(() => {
    let cancelled = false;
    async function generateAllQrs() {
      const entries: Record<string, string> = {};
      for (const st of eligibleStudents) {
        if (qrMap[st.cardCode]) {
          entries[st.cardCode] = qrMap[st.cardCode];
          continue;
        }
        try {
          entries[st.cardCode] = await QRCode.toDataURL(st.cardCode, {
            width: 180,
            margin: 1,
            color: { dark: '#0F172A', light: '#FFFFFF' },
          });
        } catch {
          // ignore
        }
      }
      if (!cancelled) {
        setQrMap((prev) => ({ ...prev, ...entries }));
      }
    }
    if (eligibleStudents.length > 0 && (codeMode === 'qr' || codeMode === 'both')) {
      generateAllQrs();
    }
    return () => {
      cancelled = true;
    };
  }, [eligibleStudents, codeMode]);

  const handleCardPhotoUpload = async (
    studentId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressStudentImage(file);
      await saveStudentPhoto(studentId, dataUrl);
      await onPhotoUpdated(studentId, dataUrl);
    } catch {
      // ignore
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="no-print bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              بطاقات الإطعام التلقائية (QR / Barcode)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              اضغط على مربع الصورة في أي بطاقة لإرفاق صورة التلميذ، ثم اطبع مباشرة على ورق A4 (8 بطاقات في الصفحة).
            </p>
          </div>

          <button
            type="button"
            disabled={eligibleStudents.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F5132] text-white text-sm font-bold hover:bg-[#0c4128] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            طباعة البطاقات ({eligibleStudents.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="بحث باسم التلميذ..."
              className="w-full pr-9 pl-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="ALL">جميع الأقسام</option>
            {uniqueClasses.map((cls) => (
              <option key={cls} value={cls}>
                {cls}
              </option>
            ))}
          </select>

          <select
            value={regimeFilter}
            onChange={(e) =>
              setRegimeFilter(e.target.value as 'ALL' | StudentRegime)
            }
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="ALL">كل الأنظمة المؤهلة</option>
            <option value="half_board">نصف داخلي</option>
            <option value="boarding">داخلي</option>
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['both', 'QR + باركود'],
                ['qr', 'QR فقط'],
                ['barcode', 'باركود فقط'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setCodeMode(mode)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  codeMode === mode
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {eligibleStudents.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-600">
          لا توجد بطاقات للعرض حالياً. يرجى استيراد التلاميذ المستفيدين أولاً.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print:grid-cols-2 print:gap-3">
          {eligibleStudents.map((st) => {
            const photoUrl = photos[st.id];
            return (
              <div
                key={st.id}
                className="bg-white border border-dashed border-slate-400 rounded-xl p-3.5 print-break-inside-avoid flex flex-col justify-between min-h-[215px]"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <SchoolLogoBadge
                      mode={settings.logoMode || 'default'}
                      customLogoUrl={customLogoUrl}
                      className="w-7 h-7"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-[#0F5132] truncate">
                        {settings.schoolName}
                      </p>
                      <p className="text-[10px] text-slate-500 truncate">
                        بطاقة الإطعام المدرسي · {settings.academicYear}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 whitespace-nowrap shrink-0">
                    {REGIME_LABELS[st.regime]}
                  </span>
                </div>

                <div className="py-2.5 flex items-center justify-between gap-3 flex-1">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <label
                      title="اضغط لإضافة أو تغيير صورة التلميذ"
                      className="relative w-16 h-20 rounded-lg border border-slate-300 bg-slate-50 overflow-hidden flex flex-col items-center justify-center shrink-0 cursor-pointer group"
                    >
                      {photoUrl ? (
                        <img
                          src={photoUrl}
                          alt={`${st.lastName} ${st.firstName}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <>
                          <User className="w-6 h-6 text-slate-400" />
                          <span className="no-print text-[9px] text-slate-500 mt-0.5 inline-flex items-center gap-0.5">
                            <ImagePlus className="w-2.5 h-2.5" />
                            صورة
                          </span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleCardPhotoUpload(st.id, e)}
                        className="hidden"
                      />
                    </label>

                    <div className="min-w-0 space-y-1 text-xs">
                      <p className="text-sm font-extrabold text-slate-900 truncate">
                        {st.lastName} {st.firstName}
                      </p>
                      <p className="text-slate-700">
                        القسم: <span className="font-semibold">{st.className}</span>
                      </p>
                      <p className="text-slate-500 font-mono tabular-nums text-[11px]">
                        التعريف: {st.matricule}
                      </p>
                      {st.birthDate && (
                        <p className="text-slate-500 font-mono tabular-nums text-[11px]">
                          الميلاد: {st.birthDate}
                        </p>
                      )}
                    </div>
                  </div>

                  {(codeMode === 'qr' || codeMode === 'both') && (
                    <div className="shrink-0 bg-white p-1 border border-slate-200 rounded-md">
                      {qrMap[st.cardCode] ? (
                        <img
                          src={qrMap[st.cardCode]}
                          alt={st.cardCode}
                          className="w-20 h-20"
                        />
                      ) : (
                        <div className="w-20 h-20 bg-slate-100" />
                      )}
                    </div>
                  )}
                </div>

                {(codeMode === 'barcode' || codeMode === 'both') && (
                  <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex-1 flex justify-center overflow-hidden">
                      <BarcodeSvg value={st.cardCode} />
                    </div>
                    <span className="text-[10px] text-slate-500 whitespace-nowrap shrink-0">
                      تأشيرة المشرف
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
