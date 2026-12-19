# BriefReady Firestore Security Specification

## 1. Data Invariants
1. Every analysis record lives strictly under `/users/{userId}/analyses/{analysisId}`.
2. Only an authenticated user with a verified email (`request.auth.token.email_verified == true`) whose `request.auth.uid == userId` can read, list, create, update, or delete records in their collection.
3. On create and update, `ownerId` MUST equal `request.auth.uid`, and `id` MUST equal the path variable `analysisId`.
4. Path variables `userId` and `analysisId` MUST satisfy `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) on single-document operations (`get`, `create`, `update`, `delete`).
5. No shadow/ghost fields are allowed on create (`keys().hasAll(...) && keys().hasOnly(...)`) or update (`diff(existing()).affectedKeys().hasOnly(...)`).
6. `id`, `ownerId`, `originalInput`, and `createdAt` are immutable after creation.
7. `createdAt` on create and `updatedAt` on create/update MUST equal `request.time`.
8. Every string and list has explicit upper bounds (`originalInput <= 6000`, `generatedBrief <= 20000`, `issuesSummary.size() <= 40`, `overrides.size() <= 40`, `changeHistory.size() <= 100`).
9. `allow list` explicitly checks `resource.data.ownerId == request.auth.uid` and `request.auth.uid == userId`—no blanket reads or client-only filtering.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: No `request.auth` on `/users/alice/analyses/rec-1`.
2. **Unverified email spoofing**: `request.auth = { uid: 'alice', token: { email_verified: false } }` creating/reading `/users/alice/analyses/rec-1`.
3. **Cross-user get**: `alice` attempting `get` on `/users/bob/analyses/rec-1`.
4. **Cross-user list**: `alice` attempting `list` on `/users/bob/analyses`.
5. **Owner ID spoofing on create**: `alice` creating `/users/alice/analyses/rec-1` with `ownerId: 'bob'`.
6. **Shadow/ghost field injection on create**: `alice` including `isAdmin: true` in the create payload.
7. **Shadow/ghost field injection on update**: `alice` updating `generatedBrief` plus `role: 'admin'`.
8. **Immortal field tamper on update**: `alice` changing `ownerId` or `createdAt` or `originalInput`.
9. **Client timestamp forgery**: `alice` sending a custom past/future Date for `createdAt` or `updatedAt` instead of `request.time`.
10. **ID poisoning attack**: `analysisId` containing 500 characters or special characters like `rec$1!`.
11. **Value poisoning / oversized string**: `originalInput` > 6,000 chars or `generatedBrief` > 20,000 chars or `gateState: 'approved'`.
12. **Array flooding**: `issuesSummary` with 500 items or `issuesSummary[0]` set to a non-string number `12345`.
