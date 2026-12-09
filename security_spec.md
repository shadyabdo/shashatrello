# TaskFlow Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: A user's private profile (`/users/{userId}/private/profile`) can only be read or written by that verified user (`request.auth.uid == userId`).
2. **Board Ownership**: Every board (`/boards/{boardId}`) must have `ownerId == request.auth.uid`, which is immutable after creation. List queries are strictly restricted by `resource.data.ownerId == request.auth.uid`.
3. **Master Gate for Cards**: No card (`/boards/{boardId}/cards/{cardId}`) can exist or be accessed without an existing parent board `/boards/{boardId}` whose `ownerId` matches `request.auth.uid`.
4. **Temporal & Structural Integrity**: All `createdAt` and `updatedAt` fields must equal `request.time` on creation, `createdAt` is immutable on update, `updatedAt` must equal `request.time` on update, and all updates are partitioned into strict `affectedKeys().hasOnly(...)` action branches.
5. **Bounded Payloads & IDs**: Document and foreign-key IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), all strings and arrays enforce strict size bounds, and `imageUrl` only allows `https?://` URLs (`<= 2048` chars) to prevent base64 bloat.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Identity Spoofing on Board Create**: `{ "ownerId": "victim_uid", "title": "Hack", "columns": [], "createdAt": "<request.time>", "updatedAt": "<request.time>" }`
2. **Unverified Email Write**: Authenticated token with `email_verified: false` creating a board.
3. **Shadow / Ghost Field Injection**: `{ "ownerId": "<uid>", "title": "Board", "columns": [], "isAdmin": true, "createdAt": "<request.time>", "updatedAt": "<request.time>" }`
4. **Client Timestamp Forgery**: `{ "ownerId": "<uid>", "title": "Board", "columns": [], "createdAt": "2020-01-01T00:00:00Z", "updatedAt": "2020-01-01T00:00:00Z" }`
5. **Owner Mutation on Update**: Updating `/boards/{boardId}` with `ownerId: "other_uid"`.
6. **Immutable `createdAt` Tampering**: Updating `/boards/{boardId}` with modified `createdAt`.
7. **ID Poisoning**: Creating `/boards/<150-char-invalid$id>` or `columnId: "bad/id"`.
8. **Orphaned Card Write**: Creating `/boards/non_existent_board/cards/c1` where parent board does not exist.
9. **Cross-Tenant Card Hijack**: User B attempting to create/read/update/delete `/boards/{userABoardId}/cards/{cardId}`.
10. **PII Leak Attempt**: User B attempting `get` on `/users/{userAId}/private/profile`.
11. **Unscoped List Query**: User A running `getDocs(collection(db, 'boards'))` without `where('ownerId', '==', uid)`.
12. **Oversized String / Base64 Image Injection**: Creating a card with `imageUrl: "data:image/png;base64,AAAA..."` or `title` > 300 chars.
