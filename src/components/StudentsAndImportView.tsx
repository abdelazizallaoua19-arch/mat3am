import React, { useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ClipboardPaste,
  Copy,
  Download,
  FileSpreadsheet,
  ImagePlus,
  Plus,
  Search,
  Trash2,
  Upload,
  Check,
  RefreshCw,
  PauseCircle,
  PlayCircle,
  HardDriveDownload,
  HardDriveUpload,
  ListPlus,
  Save,
} from 'lucide-react';
import {
  ParsedImportRow,
  REGIME_LABELS,
  REGIME_MODE_LABELS,
  SCHEMA_LIMITS,
  SchoolSettings,
  StudentRecord,
  StudentRegime,
} from '../types';
import { generateRaqmanaBookmarkletCode } from '../utils/bookmarklet';
import {
  DetectedColumns,
  downloadSampleRaqmanaExcel,
  exportStudentsToExcel,
  mapRowsToStudents,
  parseExcelOrCsvFile,
  parsePastedRaqmanaText,
} from '../utils/importParser';
import { buildCardCode, sanitizeId } from '../firebase';
import {
  compressStudentImage,
  exportPhotosBackupJson,
  importPhotosBackupFile,
  saveStudentPhoto,
} from '../utils/photoStore';

interface Props {
  uid: string;
  settings: SchoolSettings;
  students: StudentRecord[];
  photos: Record<string, string>;
  onUpsertStudents: (
    items: Array<Omit<StudentRecord, 'ownerId' | 'createdAt' | 'updatedAt'>>
  ) => Promise<void>;
  onDeleteStudent: (studentId: string) => Promise<void>;
  onDeleteStudentsBatch: (
    studentIds: string[],
    alsoClearAllReports: boolean
  ) => Promise<void>;
  onPhotoUpdated: (studentId: string, dataUrl: string) => Promise<void>;
  onToggleStudentActive: (studentId: string, active: boolean) => Promise<void>;
  onReissueStudentCard: (studentId: string) => Promise<string>;
  onPhotosImported: (importedMap: Record<string, string>) => Promise<void>;
}

type ManualRow = {
  key: string;
  lastName: string;
  firstName: string;
  className: string;
  regime: StudentRegime;
  matricule: string;
  birthDate: string;
  guardianPhone: string;
};

function createBlankManualRows(
  count: number,
  defaultRegime: StudentRegime
): ManualRow[] {
  const base = Date.now();
  return Array.from({ length: count }, (_, idx) => ({
    key: `row_${base}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    lastName: '',
    firstName: '',
    className: '',
    regime: defaultRegime,
    matricule: '',
    birthDate: '',
    guardianPhone: '',
  }));
}

export const StudentsAndImportView: React.FC<Props> = ({
  settings,
  students,
  photos,
  onUpsertStudents,
  onDeleteStudent,
  onDeleteStudentsBatch,
  onPhotoUpdated,
  onToggleStudentActive,
  onReissueStudentCard,
  onPhotosImported,
}) => {
  const [activeTab, setActiveTab] = useState<
    'list' | 'manual' | 'bookmarklet' | 'excel'
  >('list');
  const [searchTerm, setSearchTerm] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [regimeFilter, setRegimeFilter] = useState<'ALL' | StudentRegime>('ALL');

  const [pastedText, setPastedText] = useState('');
  const [detected, setDetected] = useState<DetectedColumns | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [importFilterMode, setImportFilterMode] = useState(settings.regimeMode);
  const [importClassFilter, setImportClassFilter] = useState('ALL');
  const [importing, setImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);

  const [showAddModal, setShowAddModal] = useState(false);
  const [newMatricule, setNewMatricule] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newFirstName, setNewFirstName] = useState('');
  const [newBirthDate, setNewBirthDate] = useState('');
  const [newClassName, setNewClassName] = useState('');
  const [newRegime, setNewRegime] = useState<StudentRegime>(
    settings.regimeMode === 'boarding' ? 'boarding' : 'half_board'
  );
  const [newPhone, setNewPhone] = useState('');
  const [addingSingle, setAddingSingle] = useState(false);

  const initialRegime: StudentRegime =
    settings.regimeMode === 'boarding' ? 'boarding' : 'half_board';
  const [manualDefaultClass, setManualDefaultClass] = useState('');
  const [manualDefaultRegime, setManualDefaultRegime] =
    useState<StudentRegime>(initialRegime);
  const [manualRows, setManualRows] = useState<ManualRow[]>(() =>
    createBlankManualRows(5, initialRegime)
  );
  const [savingManualList, setSavingManualList] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteModal, setDeleteModal] = useState<{
    ids: string[];
    title: string;
    isAll: boolean;
  } | null>(null);
  const [clearReportsOnDelete, setClearReportsOnDelete] = useState(true);
  const [deletingBatch, setDeletingBatch] = useState(false);

  const bookmarkletHref = useMemo(() => generateRaqmanaBookmarkletCode(), []);
  const bookmarkletAnchorRef = useRef<HTMLAnchorElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const bulkPhotosInputRef = useRef<HTMLInputElement>(null);
  const photoBackupInputRef = useRef<HTMLInputElement>(null);
  const [bulkPhotoMessage, setBulkPhotoMessage] = useState<string | null>(null);
  const [busyStudentId, setBusyStudentId] = useState<string | null>(null);

  React.useEffect(() => {
    if (bookmarkletAnchorRef.current) {
      bookmarkletAnchorRef.current.setAttribute('href', bookmarkletHref);
    }
  }, [bookmarkletHref, activeTab]);

  const uniqueClasses = useMemo(() => {
    const set = new Set(students.map((s) => s.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [students]);

  const filteredStudents = useMemo(() => {
    return students
      .filter((s) => {
        if (classFilter !== 'ALL' && s.className !== classFilter) return false;
        if (regimeFilter !== 'ALL' && s.regime !== regimeFilter) return false;
        if (searchTerm.trim()) {
          const q = searchTerm.trim().toLowerCase();
          const full = `${s.lastName} ${s.firstName} ${s.matricule} ${s.className}`.toLowerCase();
          if (!full.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        a.className.localeCompare(b.className, 'ar') ||
        a.lastName.localeCompare(b.lastName, 'ar')
      );
  }, [students, classFilter, regimeFilter, searchTerm]);

  const previewClasses = useMemo(() => {
    const set = new Set(parsedRows.map((r) => r.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [parsedRows]);

  const filteredPreviewRows = useMemo(() => {
    return parsedRows.filter((r) => {
      if (r.rawRegime === 'external') return false;
      if (importFilterMode === 'half_board' && r.rawRegime !== 'half_board') return false;
      if (importFilterMode === 'boarding' && r.rawRegime !== 'boarding') return false;
      if (importClassFilter !== 'ALL' && r.className !== importClassFilter) return false;
      return true;
    });
  }, [parsedRows, importFilterMode, importClassFilter]);

  const excludedExternalCount = useMemo(
    () => parsedRows.filter((r) => r.rawRegime === 'external').length,
    [parsedRows]
  );

  const handleParsePaste = (raw: string) => {
    setImportFeedback(null);
    const det = parsePastedRaqmanaText(raw);
    setDetected(det);
    setParsedRows(mapRowsToStudents(det));
    setImportClassFilter('ALL');
  };

  const handleReadClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      setPastedText(text);
      handleParsePaste(text);
    } catch {
      setImportFeedback('يرجى لصق البيانات يدوياً داخل المربع باستخدام Ctrl+V.');
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFeedback(null);
    try {
      const det = await parseExcelOrCsvFile(file);
      setDetected(det);
      setParsedRows(mapRowsToStudents(det));
      setImportClassFilter('ALL');
    } catch {
      setImportFeedback('تعذر قراءة الملف. تأكد من أنه ملف Excel (.xlsx/.xls) أو CSV صالح.');
    }
    e.target.value = '';
  };

  const updateMappingColumn = (
    field: keyof DetectedColumns['mapping'],
    colIndex: number
  ) => {
    if (!detected) return;
    const next: DetectedColumns = {
      ...detected,
      mapping: { ...detected.mapping, [field]: colIndex },
    };
    setDetected(next);
    setParsedRows(mapRowsToStudents(next));
  };

  const handleConfirmImport = async () => {
    if (filteredPreviewRows.length === 0) return;
    setImporting(true);
    setImportFeedback(null);
    try {
      const existingById = new Map(students.map((s) => [s.id, s]));
      const items: Array<Omit<StudentRecord, 'ownerId' | 'createdAt' | 'updatedAt'>> =
        filteredPreviewRows.map((row, idx) => {
          const id = sanitizeId(row.matricule || `${row.lastName}_${row.firstName}_${idx}`);
          const prev = existingById.get(id);
          return {
            id,
            matricule: row.matricule.slice(0, SCHEMA_LIMITS.matricule),
            lastName: row.lastName.slice(0, SCHEMA_LIMITS.lastName),
            firstName: row.firstName.slice(0, SCHEMA_LIMITS.firstName),
            birthDate: row.birthDate.slice(0, SCHEMA_LIMITS.birthDate),
            gender: row.gender,
            className: row.className.slice(0, SCHEMA_LIMITS.className),
            level: row.level.slice(0, SCHEMA_LIMITS.level),
            regime: row.rawRegime === 'boarding' ? 'boarding' : 'half_board',
            cardCode: prev?.cardCode || buildCardCode(row.matricule, idx),
            hasPhoto: Boolean(photos[id] || prev?.hasPhoto),
            guardianPhone: row.guardianPhone.slice(0, SCHEMA_LIMITS.guardianPhone),
            active: true,
          };
        });

      await onUpsertStudents(items);
      setImportFeedback(
        `تم اعتماد وحفظ ${items.length} تلميذ مستفيد بنجاح، وتحديث البطاقات تلقائياً.`
      );
      setParsedRows([]);
      setDetected(null);
      setPastedText('');
      setActiveTab('list');
    } catch {
      setImportFeedback('حدث خطأ أثناء حفظ التلاميذ في قاعدة البيانات.');
    } finally {
      setImporting(false);
    }
  };

  const handleCopyBookmarklet = async () => {
    try {
      await navigator.clipboard.writeText(bookmarkletHref);
      setCopiedBookmarklet(true);
      setTimeout(() => setCopiedBookmarklet(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleSinglePhotoChange = async (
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

  const handleBulkPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    let matched = 0;
    for (const file of files) {
      const baseName = file.name.replace(/\.[^.]+$/, '').trim().toLowerCase();
      const target = students.find(
        (s) =>
          s.matricule.toLowerCase() === baseName ||
          s.cardCode.toLowerCase() === baseName ||
          `${s.lastName} ${s.firstName}`.toLowerCase() === baseName ||
          `${s.lastName}_${s.firstName}`.toLowerCase() === baseName
      );
      if (target) {
        try {
          const dataUrl = await compressStudentImage(file);
          await saveStudentPhoto(target.id, dataUrl);
          await onPhotoUpdated(target.id, dataUrl);
          matched++;
        } catch {
          // continue
        }
      }
    }
    setBulkPhotoMessage(
      `تم ربط ${matched} صورة من أصل ${files.length} ملف (تُطابق الصور حسب رقم التعريف أو اللقب والاسم).`
    );
    e.target.value = '';
  };

  const handleExportPhotoBackup = () => {
    const count = exportPhotosBackupJson(photos, settings.schoolName);
    setBulkPhotoMessage(
      count > 0
        ? `تم تحميل نسخة احتياطية تحتوي على ${count} صورة تلميذ بنجاح.`
        : 'لا توجد صور محفوظة حالياً لتصديرها.'
    );
  };

  const handleImportPhotoBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { imported, count } = await importPhotosBackupFile(file);
      if (count > 0) {
        await onPhotosImported(imported);
      }
      setBulkPhotoMessage(
        count > 0
          ? `تمت استعادة ${count} صورة تلميذ من النسخة الاحتياطية وحفظها في المتصفح.`
          : 'لم يتم العثور على صور صالحة داخل هذا الملف.'
      );
    } catch {
      setBulkPhotoMessage('تعذر قراءة ملف النسخة الاحتياطية للصور. تأكد من اختيار ملف JSON صالح.');
    }
    e.target.value = '';
  };

  const handleToggleActive = async (st: StudentRecord) => {
    setBusyStudentId(st.id);
    try {
      const nextActive = !st.active;
      await onToggleStudentActive(st.id, nextActive);
      setImportFeedback(
        nextActive
          ? `تم تفعيل استفادة التلميذ (${st.lastName} ${st.firstName}) في المطعم.`
          : `تم تجميد استفادة التلميذ (${st.lastName} ${st.firstName}) مؤقتاً (لن تظهر بطاقته في القوائم والطباعة).`
      );
    } finally {
      setBusyStudentId(null);
    }
  };

  const handleReissueCard = async (st: StudentRecord) => {
    setBusyStudentId(st.id);
    try {
      const newCode = await onReissueStudentCard(st.id);
      setImportFeedback(
        `تم إصدار بطاقة جديدة للتلميذ (${st.lastName} ${st.firstName}) برمز ${newCode} وإلغاء البطاقة المفقودة السابقة تلقائياً.`
      );
    } finally {
      setBusyStudentId(null);
    }
  };

  const handleAddSingleStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLastName.trim() || !newFirstName.trim() || !newClassName.trim()) return;
    setAddingSingle(true);
    try {
      const mat = newMatricule.trim() || `STD${Date.now().toString().slice(-6)}`;
      const id = sanitizeId(mat);
      await onUpsertStudents([
        {
          id,
          matricule: mat,
          lastName: newLastName.trim(),
          firstName: newFirstName.trim(),
          birthDate: newBirthDate.trim(),
          gender: 'U',
          className: newClassName.trim(),
          level: '',
          regime: newRegime,
          cardCode: buildCardCode(mat, 1),
          hasPhoto: false,
          guardianPhone: newPhone.trim(),
          active: true,
        },
      ]);
      setNewMatricule('');
      setNewLastName('');
      setNewFirstName('');
      setNewBirthDate('');
      setNewClassName('');
      setNewPhone('');
      setShowAddModal(false);
    } finally {
      setAddingSingle(false);
    }
  };

  const updateManualRow = (
    key: string,
    field: keyof Omit<ManualRow, 'key'>,
    value: string
  ) => {
    setManualError(null);
    setManualRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, [field]: value } : row))
    );
  };

  const applyDefaultRegimeToAllRows = (reg: StudentRegime) => {
    setManualDefaultRegime(reg);
    setManualRows((prev) => prev.map((row) => ({ ...row, regime: reg })));
  };

  const readyManualRows = useMemo(() => {
    return manualRows.filter((row) => {
      const hasNames = Boolean(row.lastName.trim() && row.firstName.trim());
      const hasClass = Boolean(row.className.trim() || manualDefaultClass.trim());
      return hasNames && hasClass;
    });
  }, [manualRows, manualDefaultClass]);

  const handleSaveManualList = async () => {
    setManualError(null);
    const nonEmptyRows = manualRows.filter(
      (r) =>
        r.lastName.trim() ||
        r.firstName.trim() ||
        r.matricule.trim() ||
        r.birthDate.trim() ||
        r.guardianPhone.trim()
    );

    if (nonEmptyRows.length === 0) {
      setManualError('يرجى كتابة اسم ولقب تلميذ واحد على الأقل قبل الحفظ.');
      return;
    }

    const incompleteRowIndex = nonEmptyRows.findIndex(
      (r) =>
        !r.lastName.trim() ||
        !r.firstName.trim() ||
        (!r.className.trim() && !manualDefaultClass.trim())
    );
    if (incompleteRowIndex !== -1) {
      setManualError(
        'تأكد من إدخال اللقب والاسم والقسم (أو كتابة القسم الافتراضي أعلى الجدول) لجميع الصفوف المعبأة.'
      );
      return;
    }

    setSavingManualList(true);
    try {
      const existingById = new Map(students.map((s) => [s.id, s]));
      const stamp = Date.now().toString(36).toUpperCase();
      const items: Array<Omit<StudentRecord, 'ownerId' | 'createdAt' | 'updatedAt'>> =
        nonEmptyRows.map((row, idx) => {
          const mat =
            row.matricule.trim() ||
            `M${stamp}${String(idx + 1).padStart(2, '0')}`;
          const id = sanitizeId(mat);
          const prev = existingById.get(id);
          return {
            id,
            matricule: mat.slice(0, SCHEMA_LIMITS.matricule),
            lastName: row.lastName.trim().slice(0, SCHEMA_LIMITS.lastName),
            firstName: row.firstName.trim().slice(0, SCHEMA_LIMITS.firstName),
            birthDate: row.birthDate.trim().slice(0, SCHEMA_LIMITS.birthDate),
            gender: 'U',
            className: (row.className.trim() || manualDefaultClass.trim()).slice(
              0,
              SCHEMA_LIMITS.className
            ),
            level: '',
            regime: row.regime,
            cardCode: prev?.cardCode || buildCardCode(mat, idx + 1),
            hasPhoto: Boolean(photos[id] || prev?.hasPhoto),
            guardianPhone: row.guardianPhone
              .trim()
              .slice(0, SCHEMA_LIMITS.guardianPhone),
            active: true,
          };
        });

      await onUpsertStudents(items);
      setManualRows(createBlankManualRows(5, manualDefaultRegime));
      setImportFeedback(
        `تم حفظ وإضافة ${items.length} تلميذ يدوياً إلى القائمة وتوليد بطاقاتهم بنجاح.`
      );
      setActiveTab('list');
    } catch {
      setManualError('حدث خطأ أثناء حفظ القائمة اليدوية في قاعدة البيانات.');
    } finally {
      setSavingManualList(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            إعداد وتصفية التلاميذ المستفيدين
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            نظام المؤسسة الحالي: {REGIME_MODE_LABELS[settings.regimeMode]} · المسجلون:{' '}
            <span className="font-mono tabular-nums">{students.length}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'list'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            قائمة التلاميذ ({students.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('manual')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'manual'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            إدخال قائمة يدوياً
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bookmarklet')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'bookmarklet'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            أداة السحب من الرقمنة (المفضلة)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('excel')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'excel'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            استيراد Excel / CSV
          </button>
        </div>
      </div>

      {importFeedback && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
          {importFeedback}
        </div>
      )}

      {activeTab === 'manual' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ListPlus className="w-4 h-4 text-[#0F5132]" />
                الإدخال اليدوي السريع لقائمة التلاميذ
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                اكتب التلاميذ مباشرة في الجدول أو حدد قسماً افتراضياً أعلى القائمة ليُطبّق تلقائياً على جميع الصفوف. يُولَّد رقم التعريف ورمز البطاقة تلقائياً إذا تُرك فارغاً.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setManualRows((prev) => [
                    ...prev,
                    ...createBlankManualRows(1, manualDefaultRegime),
                  ])
                }
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                إضافة صف
              </button>
              <button
                type="button"
                onClick={() =>
                  setManualRows((prev) => [
                    ...prev,
                    ...createBlankManualRows(5, manualDefaultRegime),
                  ])
                }
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                + 5 صفوف
              </button>
              <button
                type="button"
                onClick={() => {
                  setManualRows(createBlankManualRows(5, manualDefaultRegime));
                  setManualError(null);
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                تفريغ الجدول
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                القسم الافتراضي (يطبق على الصفوف التي يترك قسمها فارغاً)
              </label>
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.className}
                value={manualDefaultClass}
                onChange={(e) => {
                  setManualError(null);
                  setManualDefaultClass(e.target.value);
                }}
                placeholder="مثال: 2 ع ت 1"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                النظام الافتراضي للصفوف الجديدة
              </label>
              <select
                value={manualDefaultRegime}
                onChange={(e) =>
                  applyDefaultRegimeToAllRows(e.target.value as StudentRegime)
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="half_board">نصف داخلي</option>
                <option value="boarding">داخلي</option>
              </select>
            </div>
          </div>

          {manualError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {manualError}
            </div>
          )}

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-2.5 py-2.5 w-10 text-center">#</th>
                  <th className="px-2.5 py-2.5 min-w-[130px]">اللقب *</th>
                  <th className="px-2.5 py-2.5 min-w-[130px]">الاسم *</th>
                  <th className="px-2.5 py-2.5 min-w-[120px]">القسم</th>
                  <th className="px-2.5 py-2.5 min-w-[115px]">النظام</th>
                  <th className="px-2.5 py-2.5 min-w-[130px]">رقم التعريف (اختياري)</th>
                  <th className="px-2.5 py-2.5 min-w-[120px]">تاريخ الميلاد</th>
                  <th className="px-2.5 py-2.5 min-w-[120px]">هاتف الولي</th>
                  <th className="px-2.5 py-2.5 w-10 text-center">حذف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {manualRows.map((row, idx) => (
                  <tr key={row.key} className="hover:bg-slate-50/50">
                    <td className="px-2.5 py-2 text-center font-mono tabular-nums text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        maxLength={SCHEMA_LIMITS.lastName}
                        value={row.lastName}
                        onChange={(e) =>
                          updateManualRow(row.key, 'lastName', e.target.value)
                        }
                        placeholder="اللقب"
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F5132]"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        maxLength={SCHEMA_LIMITS.firstName}
                        value={row.firstName}
                        onChange={(e) =>
                          updateManualRow(row.key, 'firstName', e.target.value)
                        }
                        placeholder="الاسم"
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F5132]"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        maxLength={SCHEMA_LIMITS.className}
                        value={row.className}
                        onChange={(e) =>
                          updateManualRow(row.key, 'className', e.target.value)
                        }
                        placeholder={manualDefaultClass.trim() || 'القسم *'}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#0F5132]"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <select
                        value={row.regime}
                        onChange={(e) =>
                          updateManualRow(row.key, 'regime', e.target.value)
                        }
                        className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-md"
                      >
                        <option value="half_board">نصف داخلي</option>
                        <option value="boarding">داخلي</option>
                      </select>
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        maxLength={SCHEMA_LIMITS.matricule}
                        value={row.matricule}
                        onChange={(e) =>
                          updateManualRow(row.key, 'matricule', e.target.value)
                        }
                        placeholder="تلقائي"
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md font-mono tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        maxLength={SCHEMA_LIMITS.birthDate}
                        value={row.birthDate}
                        onChange={(e) =>
                          updateManualRow(row.key, 'birthDate', e.target.value)
                        }
                        placeholder="2009-05-10"
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md font-mono tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        maxLength={SCHEMA_LIMITS.guardianPhone}
                        value={row.guardianPhone}
                        onChange={(e) =>
                          updateManualRow(row.key, 'guardianPhone', e.target.value)
                        }
                        placeholder="05/06/07..."
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md font-mono tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        disabled={manualRows.length <= 1}
                        onClick={() =>
                          setManualRows((prev) =>
                            prev.filter((r) => r.key !== row.key)
                          )
                        }
                        title="حذف الصف"
                        className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-600">
              الصفوف الجاهزة للحفظ:{' '}
              <strong className="font-mono tabular-nums text-[#0F5132]">
                {readyManualRows.length}
              </strong>
            </span>
            <button
              type="button"
              disabled={savingManualList || readyManualRows.length === 0}
              onClick={handleSaveManualList}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F5132] text-white text-xs font-bold hover:bg-[#0c4128] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              {savingManualList
                ? 'جاري الحفظ...'
                : `حفظ وإضافة التلاميذ (${readyManualRows.length})`}
            </button>
          </div>
        </div>
      )}

      {activeTab === 'bookmarklet' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900">
                1. تثبيت أداة السحب في شريط المفضلة (لأرضية الرقمنة amatti)
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                تدعم هذه الأداة قراءة جداول التلاميذ في الرقمنة بالكامل (حتى الجداول المقسمة على عدة صفحات DataTables) مع تخطي أعمدة الصور والإجراءات، وتتيح لك نسخ الكل أو تحميله كملف CSV.
              </p>

              <div className="flex flex-wrap items-center gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <a
                  ref={bookmarkletAnchorRef}
                  onClick={(e) => {
                    e.preventDefault();
                    setImportFeedback(
                      'لا تضغط هنا — اسحب هذا الزر الأخضر بالماوس وأفلته في شريط المفضلة أعلى المتصفح، أو انسخ الكود وأضفه يدوياً.'
                    );
                  }}
                  draggable
                  title="اسحب هذا الزر وأفلته في شريط المفضلة"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F5132] text-white text-sm font-bold shadow-sm cursor-grab active:cursor-grabbing whitespace-nowrap select-none"
                >
                  <Bookmark className="w-4 h-4" />
                  سحب تلاميذ الرقمنة — المطعم
                </a>

                <button
                  type="button"
                  onClick={handleCopyBookmarklet}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  {copiedBookmarklet ? (
                    <>
                      <Check className="w-4 h-4 text-[#0F5132]" />
                      تم نسخ الكود بنجاح
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      نسخ كود الأداة للتثبيت اليدوي
                    </>
                  )}
                </button>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs text-slate-700 leading-relaxed">
                <p className="font-bold text-slate-900">
                  طريقة التثبيت في المتصفح (مرة واحدة فقط):
                </p>
                <ol className="space-y-1.5 list-decimal list-inside">
                  <li>
                    أظهر شريط المفضلة في المتصفح بالضغط على{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      Ctrl + Shift + B
                    </span>
                    .
                  </li>
                  <li>
                    <strong>الطريقة السريعة:</strong> اسحب الزر الأخضر أعلاه وأفلته مباشرة فوق شريط المفضلة.
                  </li>
                  <li>
                    <strong>أو الطريقة اليدوية:</strong> اضغط «نسخ كود الأداة»، ثم انقر بزر الماوس الأيمن على شريط المفضلة واختر{' '}
                    <strong>إضافة صفحة (Add Page)</strong>، واكتب الاسم:{' '}
                    <strong>سحب تلاميذ الرقمنة</strong>، ثم ألصق الكود في خانة{' '}
                    <strong>العنوان (URL)</strong> واضغط حفظ.
                  </li>
                  <li>
                    افتح صفحة <strong>قوائم التلاميذ</strong> في موقع الرقمنة (
                    <span className="font-mono">amatti.education.dz</span>)، ثم اضغط على الأداة من شريط المفضلة.
                  </li>
                  <li>
                    ستظهر نافذة عائمة تسحب كل التلاميذ: اضغط <strong>«نسخ الكل للحافظة»</strong>، ثم عد هنا واضغط <strong>«لصق من الحافظة»</strong>.
                  </li>
                </ol>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-bold text-slate-900">
                  2. لصق البيانات المسحوبة مباشرة
                </h3>
                <button
                  type="button"
                  onClick={handleReadClipboard}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  لصق من الحافظة
                </button>
              </div>

              <textarea
                rows={7}
                value={pastedText}
                onChange={(e) => {
                  setPastedText(e.target.value);
                  handleParsePaste(e.target.value);
                }}
                placeholder="ألصق هنا محتوى جدول التلاميذ المسحوب من الرقمنة (Ctrl+V)..."
                className="w-full p-3.5 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
              />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'excel' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                رفع ملف Excel أو CSV مستخرج من الرقمنة
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                يدعم الصيغ <span className="font-mono">.xlsx / .xls / .csv</span> ويتعرف تلقائياً على الأعمدة العربية (اللقب، الاسم، القسم، الصفة/النظام، رقم التعريف).
              </p>
            </div>
            <button
              type="button"
              onClick={downloadSampleRaqmanaExcel}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              تحميل ملف نموذج تجريبي
            </button>
          </div>

          <div
            onClick={() => excelInputRef.current?.click()}
            className="border-2 border-dashed border-slate-300 hover:border-[#0F5132] rounded-xl p-8 text-center cursor-pointer transition-colors bg-slate-50/50"
          >
            <FileSpreadsheet className="w-10 h-10 text-[#0F5132] mx-auto mb-3" />
            <p className="text-sm font-bold text-slate-900">
              اضغط هنا لاختيار ملف Excel أو CSV من جهازك
            </p>
            <p className="text-xs text-slate-500 mt-1">
              تتم معالجة الملف محلياً وتصفية التلاميذ حسب النظام والأقسام قبل الحفظ
            </p>
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleExcelUpload}
              className="hidden"
            />
          </div>
        </div>
      )}

      {parsedRows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                معاينة وتصفية التلاميذ قبل الاعتماد
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                إجمالي الصفوف المقروءة: <span className="font-mono tabular-nums">{parsedRows.length}</span> · مستبعد (خارجي):{' '}
                <span className="font-mono tabular-nums text-red-700">{excludedExternalCount}</span> · جاهز للحفظ بعد التصفية:{' '}
                <span className="font-mono tabular-nums font-bold text-[#0F5132]">{filteredPreviewRows.length}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={importFilterMode}
                onChange={(e) => setImportFilterMode(e.target.value as SchoolSettings['regimeMode'])}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="half_board">تصفية: نصف داخلي فقط</option>
                <option value="boarding">تصفية: داخلي فقط</option>
                <option value="both">تصفية: النظامين (نصف داخلي + داخلي)</option>
              </select>

              <select
                value={importClassFilter}
                onChange={(e) => setImportClassFilter(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="ALL">كل الأقسام ({previewClasses.length})</option>
                {previewClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={importing || filteredPreviewRows.length === 0}
                onClick={handleConfirmImport}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#0F5132] text-white text-xs font-bold hover:bg-[#0c4128] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                {importing
                  ? 'جاري الحفظ...'
                  : `اعتماد وحفظ (${filteredPreviewRows.length}) تلميذ`}
              </button>
            </div>
          </div>

          {detected && detected.headers.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              {(
                [
                  ['matricule', 'عمود رقم التعريف'],
                  ['lastName', 'عمود اللقب'],
                  ['firstName', 'عمود الاسم'],
                  ['className', 'عمود القسم'],
                  ['regime', 'عمود الصفة/النظام'],
                  ['guardianPhone', 'عمود الهاتف'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    {label}
                  </label>
                  <select
                    value={detected.mapping[field]}
                    onChange={(e) =>
                      updateMappingColumn(field, Number(e.target.value))
                    }
                    className="w-full px-2 py-1.5 bg-slate-50 border border-slate-300 rounded-md text-xs"
                  >
                    <option value={-1}>— غير محدد —</option>
                    {detected.headers.map((h, i) => (
                      <option key={`${h}_${i}`} value={i}>
                        {h || `عمود ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          )}

          <div className="overflow-x-auto max-h-80 border border-slate-200 rounded-lg">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5">رقم التعريف</th>
                  <th className="px-4 py-2.5">اللقب والاسم</th>
                  <th className="px-4 py-2.5">القسم</th>
                  <th className="px-4 py-2.5">الصفة بعد التصفية</th>
                  <th className="px-4 py-2.5">تاريخ الميلاد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPreviewRows.slice(0, 80).map((r) => (
                  <tr key={r.tempId}>
                    <td className="px-4 py-2 font-mono tabular-nums text-slate-600">
                      {r.matricule}
                    </td>
                    <td className="px-4 py-2 font-semibold text-slate-900">
                      {r.lastName} {r.firstName}
                    </td>
                    <td className="px-4 py-2 text-slate-700">{r.className}</td>
                    <td className="px-4 py-2 font-semibold text-[#0F5132]">
                      {r.rawRegime === 'boarding' ? 'داخلي' : 'نصف داخلي'}
                    </td>
                    <td className="px-4 py-2 font-mono tabular-nums text-slate-500">
                      {r.birthDate || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'list' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="بحث بالاسم، اللقب، أو رقم التعريف..."
                  className="w-full pr-9 pl-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F5132]"
                />
              </div>

              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="ALL">جميع الأقسام ({uniqueClasses.length})</option>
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
                <option value="ALL">كل الأنظمة</option>
                <option value="half_board">نصف داخلي</option>
                <option value="boarding">داخلي</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => bulkPhotosInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <ImagePlus className="w-4 h-4 text-[#0F5132]" />
                ربط صور جماعي
              </button>
              <input
                ref={bulkPhotosInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleBulkPhotoUpload}
                className="hidden"
              />

              <button
                type="button"
                disabled={Object.keys(photos).length === 0}
                onClick={handleExportPhotoBackup}
                title="تصدير نسخة احتياطية لجميع الصور لنقلها إلى حاسوب آخر"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <HardDriveDownload className="w-4 h-4 text-slate-600" />
                نسخ الصور
              </button>

              <button
                type="button"
                onClick={() => photoBackupInputRef.current?.click()}
                title="استعادة الصور من ملف نسخة احتياطية"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <HardDriveUpload className="w-4 h-4 text-slate-600" />
                استعادة الصور
              </button>
              <input
                ref={photoBackupInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportPhotoBackup}
                className="hidden"
              />

              <button
                type="button"
                disabled={filteredStudents.length === 0}
                onClick={() => exportStudentsToExcel(filteredStudents)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                تصدير Excel
              </button>

              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F5132] text-white text-xs font-bold hover:bg-[#0c4128] cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                إضافة تلميذ
              </button>

              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setClearReportsOnDelete(false);
                    setDeleteModal({
                      ids: Array.from(selectedIds),
                      title: `حذف التلاميذ المحددين (${selectedIds.size})`,
                      isAll: false,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4" />
                  حذف المحدد ({selectedIds.size})
                </button>
              )}

              {students.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const targetIds =
                      filteredStudents.length < students.length &&
                      filteredStudents.length > 0
                        ? filteredStudents.map((s) => s.id)
                        : students.map((s) => s.id);
                    const isAll = targetIds.length === students.length;
                    setClearReportsOnDelete(isAll);
                    setDeleteModal({
                      ids: targetIds,
                      title: isAll
                        ? `حذف جميع التلاميذ (${targetIds.length})`
                        : `حذف التلاميذ المعروضين (${targetIds.length})`,
                      isAll,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold hover:bg-red-100 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4" />
                  {filteredStudents.length < students.length &&
                  filteredStudents.length > 0
                    ? `حذف المعروضين (${filteredStudents.length})`
                    : 'حذف الكل'}
                </button>
              )}
            </div>
          </div>

          {bulkPhotoMessage && (
            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-700">
              {bulkPhotoMessage}
            </div>
          )}

          {filteredStudents.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <p className="text-sm text-slate-600">
                لا يوجد تلاميذ مطابقون لمعايير البحث أو التصفية الحالية.
              </p>
              {students.length === 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('manual')}
                    className="px-4 py-2 rounded-lg bg-[#0F5132] text-white text-xs font-bold cursor-pointer"
                  >
                    إدخال قائمة يدوياً
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('bookmarklet')}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    السحب من الرقمنة
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('excel')}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    استيراد Excel
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-3 py-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={
                          filteredStudents.length > 0 &&
                          filteredStudents.every((s) => selectedIds.has(s.id))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedIds(
                              new Set(filteredStudents.map((s) => s.id))
                            );
                          } else {
                            setSelectedIds(new Set());
                          }
                        }}
                        aria-label="تحديد الكل"
                        className="rounded border-slate-300 text-[#0F5132] cursor-pointer"
                      />
                    </th>
                    <th className="px-4 py-3 font-semibold">الصورة</th>
                    <th className="px-4 py-3 font-semibold">اللقب والاسم</th>
                    <th className="px-4 py-3 font-semibold">رقم التعريف</th>
                    <th className="px-4 py-3 font-semibold">القسم</th>
                    <th className="px-4 py-3 font-semibold">النظام</th>
                    <th className="px-4 py-3 font-semibold">الحالة</th>
                    <th className="px-4 py-3 font-semibold">رمز البطاقة</th>
                    <th className="px-4 py-3 font-semibold text-left">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((st) => {
                    const photoUrl = photos[st.id];
                    const isChecked = selectedIds.has(st.id);
                    const isBusy = busyStudentId === st.id;
                    return (
                      <tr
                        key={st.id}
                        className={`hover:bg-slate-50/70 ${!st.active ? 'bg-slate-50/80 opacity-75' : ''}`}
                      >
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(st.id);
                                else next.delete(st.id);
                                return next;
                              });
                            }}
                            aria-label={`تحديد ${st.lastName} ${st.firstName}`}
                            className="rounded border-slate-300 text-[#0F5132] cursor-pointer"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <label className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-slate-100 overflow-hidden cursor-pointer group">
                            {photoUrl ? (
                              <img
                                src={photoUrl}
                                alt={`${st.lastName} ${st.firstName}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <ImagePlus className="w-4 h-4 text-slate-400 group-hover:text-[#0F5132]" />
                            )}
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleSinglePhotoChange(st.id, e)}
                              className="hidden"
                            />
                          </label>
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">
                          {st.lastName} {st.firstName}
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-slate-600">
                          {st.matricule}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-700">
                          {st.className}
                        </td>
                        <td className="px-4 py-2.5 text-xs font-medium text-slate-700">
                          {REGIME_LABELS[st.regime]}
                        </td>
                        <td className="px-4 py-2.5 text-xs font-bold">
                          {st.active ? (
                            <span className="text-[#0F5132]">نشط</span>
                          ) : (
                            <span className="text-amber-700">مجمد</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-slate-500">
                          {st.cardCode}
                        </td>
                        <td className="px-4 py-2.5 text-left whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleReissueCard(st)}
                              title="إعادة إصدار بطاقة جديدة وإلغاء القديمة"
                              className="p-1.5 text-slate-500 hover:text-[#0F5132] disabled:opacity-40 transition-colors cursor-pointer"
                            >
                              <RefreshCw className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleActive(st)}
                              title={st.active ? 'تجميد الاستفادة مؤقتاً' : 'إعادة تفعيل الاستفادة'}
                              className={`p-1.5 disabled:opacity-40 transition-colors cursor-pointer ${
                                st.active
                                  ? 'text-slate-500 hover:text-amber-700'
                                  : 'text-amber-700 hover:text-[#0F5132]'
                              }`}
                            >
                              {st.active ? (
                                <PauseCircle className="w-4 h-4" />
                              ) : (
                                <PlayCircle className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onDeleteStudent(st.id)}
                              title="حذف التلميذ"
                              className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-40 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {deleteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-red-700">
              {deleteModal.title}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              هل أنت متأكد من حذف{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {deleteModal.ids.length}
              </strong>{' '}
              تلميذ؟ سيتم حذف بطاقاتهم وصورهم وسجلات حضورهم المرتبطة بشكل نهائي.
            </p>

            {deleteModal.isAll && (
              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearReportsOnDelete}
                  onChange={(e) => setClearReportsOnDelete(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-red-600"
                />
                <span>
                  مسح جميع سجلات الحضور والتقارير اليومية التجريبية أيضاً لتصفير البرنامج بالكامل قبل استيراد القوائم الحقيقية.
                </span>
              </label>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingBatch}
                onClick={() => setDeleteModal(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={deletingBatch}
                onClick={async () => {
                  setDeletingBatch(true);
                  try {
                    await onDeleteStudentsBatch(
                      deleteModal.ids,
                      clearReportsOnDelete
                    );
                    setSelectedIds(new Set());
                    setDeleteModal(null);
                  } finally {
                    setDeletingBatch(false);
                  }
                }}
                className="px-5 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                {deletingBatch ? 'جاري الحذف...' : 'تأكيد الحذف النهائي'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              إضافة تلميذ مستفيد يدوياً
            </h3>
            <form onSubmit={handleAddSingleStudent} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    اللقب *
                  </label>
                  <input
                    type="text"
                    required
                    value={newLastName}
                    onChange={(e) => setNewLastName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الاسم *
                  </label>
                  <input
                    type="text"
                    required
                    value={newFirstName}
                    onChange={(e) => setNewFirstName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    القسم *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="مثال: 2 ع ت 1"
                    value={newClassName}
                    onChange={(e) => setNewClassName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    النظام *
                  </label>
                  <select
                    value={newRegime}
                    onChange={(e) => setNewRegime(e.target.value as StudentRegime)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="half_board">نصف داخلي</option>
                    <option value="boarding">داخلي</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    رقم التعريف المدرسي
                  </label>
                  <input
                    type="text"
                    value={newMatricule}
                    onChange={(e) => setNewMatricule(e.target.value)}
                    placeholder="اختياري (يولد تلقائياً)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    تاريخ الميلاد
                  </label>
                  <input
                    type="text"
                    value={newBirthDate}
                    onChange={(e) => setNewBirthDate(e.target.value)}
                    placeholder="2009-05-10"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  هاتف الولي
                </label>
                <input
                  type="text"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={addingSingle}
                  className="px-5 py-2 rounded-lg bg-[#0F5132] text-white text-xs font-bold hover:bg-[#0c4128] cursor-pointer"
                >
                  {addingSingle ? 'جاري الإضافة...' : 'حفظ التلميذ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
