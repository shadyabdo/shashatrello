# TaskFlow Firestore Security Specification (Phase 0 - No-Auth Workspace)

## 1. Data Invariants
1. **Default Deny & Zero PII**: Unlisted collections (such as `/users/...` or `/admins/...`) are strictly denied by default. No PII or auth-profile collection exists.
2. **Board Structural Integrity**: Every board (`/boards/{boardId}`) must enforce valid ID syntax (`^[a-zA-Z0-9_\-]+$`, `<= 128`), bounded `title` (`1..120`), bounded `columns` (`<= 30`), and strict key allowlisting.
3. **Master Gate for Cards**: No card (`/boards/{boardId}/cards/{cardId}`) can exist or be accessed without an existing parent board `/boards/{boardId}`, and `card.boardId` must match `{boardId}` and remain immutable.
4. **Temporal & Action Integrity**: All `createdAt` and `updatedAt` fields must equal `request.time` on creation, `createdAt` is immutable on update, `updatedAt` must equal `request.time` on update, and all updates are partitioned into strict `affectedKeys().hasOnly(...)` action branches.
5. **Bounded Payloads & Media Guards**: All strings and arrays enforce strict size bounds, and `imageUrl` only allows `https?://` URLs (`<= 2048` chars) to block base64 blobs.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unlisted Collection Access**: Attempting `read` or `write` on `/users/userA/private/profile`.
2. **Shadow / Ghost Field Injection**: Creating `/boards/board-1` with `{ "title": "Board", "columns": [], "isAdmin": true, ... }`.
3. **Client Timestamp Forgery**: Creating `/boards/board-2` with `{ "title": "Board", "columns": [], "createdAt": "2020-01-01T00:00:00Z", "updatedAt": "2020-01-01T00:00:00Z" }`.
4. **Immutable `createdAt` Tampering**: Updating `/boards/board-1` with a modified `createdAt`.
5. **ID Poisoning**: Creating `/boards/<invalid$id>` or `columnId: "bad/id"`.
6. **Orphaned Card Write**: Creating `/boards/non_existent_board/cards/c1` where parent board does not exist.
7. **Board ID Mismatch**: Creating `/boards/board-1/cards/c1` with `boardId: "board-2"`.
8. **Immutable `boardId` Mutation on Update**: Updating `/boards/board-1/cards/c1` to change `boardId`.
9. **Mixed-Action Update Bypass**: Updating both `columnId` and `title` together outside allowed action scopes.
10. **Base64 Image Injection**: Creating a card with `imageUrl: "data:image/png;base64,AAAA..."`.
11. **Oversized Array / String Poisoning**: Creating a board with `> 30` columns or card `title` > 300 chars.
12. **Out-of-Range Order Injection**: Creating a card with `order: -5` or `order: 99999999`.
