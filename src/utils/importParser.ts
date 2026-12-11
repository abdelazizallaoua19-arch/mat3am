import * as XLSX from 'xlsx';
import {
  GenderCode,
  ParsedImportRow,
  RawStudentRegime,
  StudentRecord,
} from '../types';

function normalizeArabicText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

export function detectRegimeFromText(raw: string): RawStudentRegime {
  const norm = normalizeArabicText(raw);
  if (
    norm.includes('نصف') ||
    norm.includes('ن د') ||
    norm.includes('ن.د') ||
    norm.includes('demi') ||
    norm === 'dp' ||
    norm === '2'
  ) {
    return 'half_board';
  }
  if (
    norm.includes('داخلي') ||
    norm.includes('interne') ||
    norm === 'int' ||
    norm === '3'
  ) {
    return 'boarding';
  }
  if (
    norm.includes('خارجي') ||
    norm.includes('externe') ||
    norm === 'ext' ||
    norm === '1'
  ) {
    return 'external';
  }
  return 'half_board';
}

export function detectGenderFromText(raw: string): GenderCode {
  const norm = normalizeArabicText(raw);
  if (norm.includes('ذكر') || norm === 'm' || norm === 'garcon' || norm === 'h') {
    return 'M';
  }
  if (norm.includes('انث') || norm === 'f' || norm === 'fille') {
    return 'F';
  }
  return 'U';
}

export function extractLevelFromClass(className: string): string {
  const norm = normalizeArabicText(className);
  if (norm.startsWith('1') || norm.includes('اولي') || norm.includes('1as')) return 'الأولى ثانوي';
  if (norm.startsWith('2') || norm.includes('ثاني') || norm.includes('2as')) return 'الثانية ثانوي';
  if (norm.startsWith('3') || norm.includes('ثالث') || norm.includes('3as')) return 'الثالثة ثانوي';
  return 'ثانوي';
}

export interface DetectedColumns {
  headers: string[];
  rows: string[][];
  mapping: {
    matricule: number;
    fullName: number;
    lastName: number;
    firstName: number;
    birthDate: number;
    gender: number;
    className: number;
    regime: number;
    guardianPhone: number;
  };
}

function findColumnIndex(headers: string[], keywords: string[]): number {
  const normalized = headers.map((h) => normalizeArabicText(h));
  for (const kw of keywords) {
    const idx = normalized.findIndex((h) => h.includes(normalizeArabicText(kw)));
    if (idx !== -1) return idx;
  }
  return -1;
}

export function analyzeMatrix(matrix: string[][]): DetectedColumns {
  const cleanRows = matrix
    .map((row) => row.map((cell) => String(cell ?? '').trim()))
    .filter((row) => row.some((c) => c.length > 0));

  if (cleanRows.length === 0) {
    return {
      headers: [],
      rows: [],
      mapping: {
        matricule: -1,
        fullName: -1,
        lastName: -1,
        firstName: -1,
        birthDate: -1,
        gender: -1,
        className: -1,
        regime: -1,
        guardianPhone: -1,
      },
    };
  }

  let headerIdx = 0;
  for (let i = 0; i < Math.min(8, cleanRows.length); i++) {
    const joined = normalizeArabicText(cleanRows[i].join(' '));
    if (
      joined.includes('اللقب') ||
      joined.includes('الاسم') ||
      joined.includes('القسم') ||
      joined.includes('الصفه') ||
      joined.includes('nom')
    ) {
      headerIdx = i;
      break;
    }
  }

  const headers = cleanRows[headerIdx];
  const dataRows = cleanRows.slice(headerIdx + 1);

  const lastName = findColumnIndex(headers, ['اللقب', 'nom']);
  const firstName = findColumnIndex(headers, ['الاسم', 'prenom', 'prénom']);
  const fullName =
    lastName === -1 || firstName === -1
      ? findColumnIndex(headers, ['الاسم واللقب', 'اللقب والاسم', 'التلميذ', 'nom et prenom'])
      : -1;

  return {
    headers,
    rows: dataRows,
    mapping: {
      matricule: findColumnIndex(headers, [
        'رقم التعريف المدرسي',
        'رقم التعريف',
        'التعريف المدرسي',
        'التعريف',
        'المعرف',
        'matricule',
        'الرقم',
        'id',
      ]),
      fullName,
      lastName,
      firstName,
      birthDate: findColumnIndex(headers, [
        'تاريخ الميلاد',
        'تاريخ الازدياد',
        'الميلاد',
        'الازدياد',
        'naissance',
      ]),
      gender: findColumnIndex(headers, ['الجنس', 'sexe', 'genre']),
      className: findColumnIndex(headers, [
        'القسم',
        'الفوج التربوي',
        'الفوج',
        'classe',
        'section',
      ]),
      regime: findColumnIndex(headers, [
        'الصفه',
        'النظام',
        'نظام التمدرس',
        'النظام الدراسي',
        'الاقامه',
        'regime',
        'régime',
        'statut',
      ]),
      guardianPhone: findColumnIndex(headers, [
        'هاتف الولي',
        'رقم الولي',
        'الهاتف',
        'تلفون',
        'tel',
        'phone',
      ]),
    },
  };
}

export async function parseExcelOrCsvFile(file: File): Promise<DetectedColumns> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });
  return analyzeMatrix(matrix);
}

export function parsePastedRaqmanaText(text: string): DetectedColumns {
  const trimmed = text.trim();
  if (!trimmed) return analyzeMatrix([]);

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : parsed.students || [];
      if (Array.isArray(arr) && arr.length > 0 && typeof arr[0] === 'object') {
        const keys = Object.keys(arr[0]);
        const matrix = [
          keys,
          ...arr.map((obj) => keys.map((k) => String(obj[k] ?? ''))),
        ];
        return analyzeMatrix(matrix);
      }
    } catch {
      // Fallback to tabular delimiter parsing
    }
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const firstLine = lines[0] || '';
  const delimiter = firstLine.includes('\t')
    ? '\t'
    : firstLine.includes(';')
      ? ';'
      : ',';
  const matrix = lines.map((line) =>
    line.split(delimiter).map((cell) => cell.replace(/^"|"$/g, '').trim())
  );
  return analyzeMatrix(matrix);
}

export function mapRowsToStudents(detected: DetectedColumns): ParsedImportRow[] {
  const { rows, mapping } = detected;
  const output: ParsedImportRow[] = [];

  rows.forEach((row, index) => {
    let lastName = mapping.lastName >= 0 ? row[mapping.lastName] || '' : '';
    let firstName = mapping.firstName >= 0 ? row[mapping.firstName] || '' : '';

    if ((!lastName || !firstName) && mapping.fullName >= 0) {
      const full = (row[mapping.fullName] || '').trim();
      const parts = full.split(/\s+/);
      if (parts.length >= 2) {
        lastName = lastName || parts[0];
        firstName = firstName || parts.slice(1).join(' ');
      } else {
        lastName = lastName || full;
        firstName = firstName || '-';
      }
    }

    if (!lastName && !firstName) return;

    const rawMat =
      mapping.matricule >= 0 && row[mapping.matricule]
        ? row[mapping.matricule]
        : `STD_${index + 1001}`;
    const className =
      mapping.className >= 0 && row[mapping.className]
        ? row[mapping.className]
        : 'غير مصنف';
    const rawRegimeText =
      mapping.regime >= 0 && row[mapping.regime] ? row[mapping.regime] : 'نصف داخلي';

    output.push({
      tempId: `${rawMat}_${index}`,
      matricule: rawMat,
      lastName: lastName || '-',
      firstName: firstName || '-',
      birthDate: mapping.birthDate >= 0 ? row[mapping.birthDate] || '' : '',
      gender: mapping.gender >= 0 ? detectGenderFromText(row[mapping.gender] || '') : 'U',
      className,
      level: extractLevelFromClass(className),
      rawRegime: detectRegimeFromText(rawRegimeText),
      guardianPhone: mapping.guardianPhone >= 0 ? row[mapping.guardianPhone] || '' : '',
    });
  });

  return output;
}

export function downloadSampleRaqmanaExcel(): void {
  const sampleData = [
    ['رقم التعريف', 'اللقب', 'الاسم', 'تاريخ الميلاد', 'الجنس', 'القسم', 'الصفة', 'هاتف الولي'],
    ['20261001', 'بن علي', 'محمد أمين', '2009-04-12', 'ذكر', '1 ج م ع ت 1', 'نصف داخلي', '0550112233'],
    ['20261002', 'بوزيدي', 'سارة', '2009-09-21', 'أنثى', '1 ج م ع ت 1', 'نصف داخلي', '0661223344'],
    ['20261003', 'مرابط', 'ياسين', '2008-01-15', 'ذكر', '2 ع ت 1', 'داخلي', '0770334455'],
    ['20261004', 'قاسمي', 'خديجة', '2008-07-03', 'أنثى', '2 ع ت 1', 'نصف داخلي', '0554445566'],
    ['20261005', 'زروقي', 'عمر', '2007-11-19', 'ذكر', '3 ع ت 2', 'خارجي', '0662556677'],
    ['20261006', 'منصوري', 'إيناس', '2007-03-28', 'أنثى', '3 ت ر 1', 'داخلي', '0771667788'],
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(sampleData);
  XLSX.utils.book_append_sheet(wb, ws, 'قائمة التلاميذ');
  XLSX.writeFile(wb, 'نموذج_الرقمنة_الاطعام.xlsx');
}

export function exportStudentsToExcel(students: StudentRecord[], fileName = 'قائمة_المستفيدين_المطعم.xlsx'): void {
  const rows = [
    ['رقم التعريف', 'اللقب', 'الاسم', 'تاريخ الميلاد', 'القسم', 'النظام', 'رمز البطاقة', 'هاتف الولي'],
    ...students.map((s) => [
      s.matricule,
      s.lastName,
      s.firstName,
      s.birthDate,
      s.className,
      s.regime === 'boarding' ? 'داخلي' : 'نصف داخلي',
      s.cardCode,
      s.guardianPhone,
    ]),
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'المستفيدون');
  XLSX.writeFile(wb, fileName);
}

export interface MonthlyReportExportRow {
  date: string;
  halfBoardEligible: number;
  halfBoardPresent: number;
  boardingEligible: number;
  boardingPresent: number;
  staffMeals: number;
  totalMealsServed: number;
  absentStudents: number;
}

export function exportMonthlyReportToExcel(params: {
  schoolName: string;
  academicYear: string;
  startDate: string;
  endDate: string;
  rows: MonthlyReportExportRow[];
}): void {
  const totals = params.rows.reduce(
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

  const sheetRows: (string | number)[][] = [
    [`كشف الإطعام المدرسي — ${params.schoolName} (${params.academicYear})`],
    [`الفترة: من ${params.startDate} إلى ${params.endDate}`],
    [],
    [
      'التاريخ',
      'نصف داخلي (مسجل)',
      'نصف داخلي (حاضر)',
      'داخلي (مسجل)',
      'داخلي (حاضر)',
      'الأساتذة والضيوف',
      'إجمالي الوجبات المقدمة',
      'تلاميذ غائبون',
    ],
    ...params.rows.map((r) => [
      r.date,
      r.halfBoardEligible,
      r.halfBoardPresent,
      r.boardingEligible,
      r.boardingPresent,
      r.staffMeals,
      r.totalMealsServed,
      r.absentStudents,
    ]),
    [
      'الإجمالي للفترة',
      '-',
      totals.halfBoardPresent,
      '-',
      totals.boardingPresent,
      totals.staffMeals,
      totals.totalMealsServed,
      totals.absentStudents,
    ],
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  XLSX.utils.book_append_sheet(wb, ws, 'كشف المقتصدية');
  XLSX.writeFile(
    wb,
    `كشف_المقتصدية_${params.startDate}_الى_${params.endDate}.xlsx`
  );
}

