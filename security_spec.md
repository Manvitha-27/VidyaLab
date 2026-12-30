# VidyaLab Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership**: A user may only create, update, or delete `/leaderboard/{studentId}` where `studentId == request.auth.uid` and `incoming().uid == request.auth.uid`.
2. **Email Verification**: All writes (`create`, `update`, `delete`) require `request.auth != null && request.auth.token.email_verified == true`.
3. **No PII Storage**: `/leaderboard/{studentId}` contains strictly non-PII fields (`uid`, `name`, `class`, `grade`, `points`, `streak`, `badge`, `lastLoginDate`, `createdAt`, `updatedAt`). No `email`, `phone`, or `address` fields are permitted.
4. **Class-Only Visibility**: `get` (for non-owner docs) and `list` queries are strictly constrained to documents whose `class` matches the authenticated requester's own `/leaderboard/{request.auth.uid}.class`.
5. **Exact Schema & Bounds**: Unknown shadow fields are rejected via `hasAll` / `hasOnly` on create and `affectedKeys().hasOnly(...)` on update. Every string enforces `.size()` and regex bounds matching `firebase-blueprint.json`.
6. **Class-Grade Consistency**: `data.class == 'Class ' + string(data.grade)` for `grade` in `1..12`.
7. **Temporal Integrity & Immutability**: `createdAt == request.time` on create and remains immutable on update; `updatedAt == request.time` on create and update; `uid` is immutable after creation.
8. **ID Poisoning Guard**: Path parameter `studentId` must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Write**: Create `/leaderboard/user1` with `auth = null`.
2. **Unverified Email Write**: Create `/leaderboard/user1` with `email_verified = false`.
3. **Identity Spoofing**: User `alice` tries to create `/leaderboard/bob` with `uid: "bob"`.
4. **Mismatched UID Field**: User `alice` writes `/leaderboard/alice` with `uid: "bob"`.
5. **Shadow / Ghost Field**: User `alice` includes `isAdmin: true` or `email: "a@b.com"` in payload.
6. **ID Poisoning**: Write to `/leaderboard/<150-char-invalid-id!@#>` containing invalid chars or >128 bytes.
7. **Class-Grade Mismatch**: Set `grade: 5` and `class: "Class 12"`.
8. **Out-of-Bounds Grade / Points**: Set `grade: 99`, `points: -50`, or `points: 99999999`.
9. **Bad Date Format**: Set `lastLoginDate: "today"` instead of `YYYY-MM-DD`.
10. **Client-Spoofed Timestamp**: Set `createdAt` or `updatedAt` to a hardcoded past client timestamp instead of `request.time`.
11. **Immutable Field Tampering**: Update `/leaderboard/alice` changing `uid` or `createdAt`.
12. **Cross-Class List Scraping**: Class 5 student queries `where("class", "==", "Class 6")` or omits class filter.
