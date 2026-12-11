export type RegimeMode = 'half_board' | 'boarding' | 'both';
export type StudentRegime = 'half_board' | 'boarding';
export type RawStudentRegime = StudentRegime | 'external';
export type MealType = 'breakfast' | 'lunch' | 'dinner';
export type AttendanceStatus = 'present' | 'absent_unjustified' | 'absent_justified';
export type ScanMethod = 'qr' | 'barcode' | 'manual' | 'auto_absent';
export type GenderCode = 'M' | 'F' | 'U';

export const SCHEMA_LIMITS = {
  schoolName: 150,
  wilaya: 100,
  academicYear: 30,
  supervisorName: 100,
  advisorName: 100,
  bursarName: 100,
  matricule: 64,
  lastName: 80,
  firstName: 80,
  birthDate: 30,
  className: 80,
  level: 40,
  cardCode: 64,
  guardianPhone: 30,
  note: 200,
  supervisorNotes: 1500,
  canteenCondition: 300,
} as const;

export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'فطور الصباح',
  lunch: 'وجبة الغداء',
  dinner: 'وجبة العشاء',
};

export const REGIME_LABELS: Record<StudentRegime, string> = {
  half_board: 'نصف داخلي',
  boarding: 'داخلي',
};

export const REGIME_MODE_LABELS: Record<RegimeMode, string> = {
  half_board: 'نصف داخلي فقط',
  boarding: 'داخلي فقط',
  both: 'النظامين (نصف داخلي + داخلي)',
};

export type SchoolLogoMode =
  | 'default'
  | 'emblem_book'
  | 'emblem_crescent'
  | 'custom'
  | 'none';

export interface SchoolSettings {
  ownerId: string;
  schoolName: string;
  wilaya: string;
  academicYear: string;
  supervisorName: string;
  advisorName: string;
  bursarName: string;
  regimeMode: RegimeMode;
  enabledMeals: MealType[];
  absenceAlertThreshold: number;
  logoMode?: SchoolLogoMode;
  pinHash?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentRecord {
  id: string;
  ownerId: string;
  matricule: string;
  lastName: string;
  firstName: string;
  birthDate: string;
  gender: GenderCode;
  className: string;
  level: string;
  regime: StudentRegime;
  cardCode: string;
  hasPhoto: boolean;
  guardianPhone: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  ownerId: string;
  studentId: string;
  date: string;
  mealType: MealType;
  status: AttendanceStatus;
  scanMethod: ScanMethod;
  note: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DailyReport {
  id: string;
  ownerId: string;
  date: string;
  mealType: MealType | 'all';
  totalEligible: number;
  presentCount: number;
  absentCount: number;
  justifiedCount: number;
  staffMeals?: number;
  supervisorNotes: string;
  canteenCondition: string;
  bursarNotified: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ParsedImportRow {
  tempId: string;
  matricule: string;
  lastName: string;
  firstName: string;
  birthDate: string;
  gender: GenderCode;
  className: string;
  level: string;
  rawRegime: RawStudentRegime;
  guardianPhone: string;
}

export type AppSection =
  | 'home'
  | 'overview'
  | 'import'
  | 'cards'
  | 'scanner'
  | 'alerts'
  | 'reports'
  | 'settings';
