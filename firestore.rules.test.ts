/**
 * Security rules verification specification for School Canteen System.
 * Verifies that all 12 adversarial payloads ("Dirty Dozen") fail with PERMISSION_DENIED.
 */

export const DIRTY_DOZEN_ASSERTIONS = [
  { id: 1, name: 'Unauthenticated Read', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Cross-Tenant Read/List', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Identity Spoofing (ownerId mismatch)', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow Field Injection', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Oversized Document ID Poisoning', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Oversized String Payload', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Invalid Regime Enum', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Unverified Email Bypass', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Immutable createdAt / ownerId Mutation', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Client-Forged Timestamp', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Unbounded Array Attack on enabledMeals', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Orphaned Attendance Write (missing student)', expected: 'PERMISSION_DENIED' },
] as const;
