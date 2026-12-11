# Security Specification — School Canteen Management System

## 1. Data Invariants
1. A school settings document at `/schools/{schoolId}` can only be created, read, or modified by the verified authenticated supervisor whose `request.auth.uid == schoolId` and `ownerId == request.auth.uid`.
2. Subcollection documents (`students`, `attendance`, `reports`) under `/schools/{schoolId}/...` cannot exist without a valid parent school document owned by `request.auth.uid`.
3. Every `ownerId`, `createdAt`, and `updatedAt` field is enforced: `ownerId` must match `request.auth.uid` and is immutable; `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time`.
4. All document IDs (`schoolId`, `studentId`, `recordId`, `reportId`) must satisfy `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
5. All string lengths, enums (`regimeMode`, `regime`, `mealType`, `status`, `scanMethod`), numeric bounds, and array sizes (`enabledMeals.size() <= 3`) are strictly validated.
6. Every `allow list` rule validates `resource.data.ownerId == request.auth.uid` and `schoolId == request.auth.uid` so no cross-tenant scraping is possible.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read**: Read `/schools/userA/students` with `auth = null`.
2. **Cross-Tenant Read**: `userB` attempts `get` or `list` on `/schools/userA/students`.
3. **Identity Spoofing on Create**: `userA` creates `/schools/userA/students/s1` with `ownerId: "userB"`.
4. **Shadow Field Injection**: `userA` creates `/schools/userA/students/s1` with an extra field `isAdmin: true`.
5. **Oversized ID Poisoning**: `userA` creates `/schools/userA/students/${"a".repeat(200)}`.
6. **Oversized String Payload**: `userA` creates student with `lastName` of 500 characters (`> 80`).
7. **Invalid Enum Value**: `userA` creates student with `regime: "external"` (not in `['half_board', 'boarding']`).
8. **Unverified Email Bypass**: `userA` with `email_verified: false` attempts to write a student document.
9. **Immutable Field Mutation**: `userA` updates `/schools/userA/students/s1` changing `createdAt` or `ownerId`.
10. **Client-Forged Timestamp**: `userA` creates attendance record with a backdated `createdAt` not equal to `request.time`.
11. **Unbounded Array Attack**: `userA` creates school settings with `enabledMeals` of 10 items (`> 3`).
12. **Orphaned Subcollection Write**: `userA` creates `/schools/userA/attendance/a1` referencing a non-existent `studentId`.
