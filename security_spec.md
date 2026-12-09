# TaskFlow RBAC & Visibility Security Specification (Phase 0)

## 1. Data Invariants
1. **Verified Admin Bootstrapping**: Only the runtime bootstrapped email (`qwertyuiop88vm@gmail.com` with `email_verified == true`) or an existing admin in `/admins/{uid}` holds admin privileges (`isAdmin()`). Self-promotion is strictly blocked.
2. **Admin-Controlled User Directory & Departments**: Only admins may create/update/delete `/departments/{id}`, `/userInvites/{id}`, and grant/revoke roles, `departmentIds`, or `permissions` in `/managedUsers/{uid}`. Users claiming an invite must have `email_verified == true` and matching `role`, `departmentIds`, and `permissions` verified via `get()` on `/userInvites/{inviteId}`.
3. **Zero-Trust Card & Board Visibility**: Regular users (`isActiveWorkspaceUser()`) can only read or list `/boards/{boardId}` and `/boards/{boardId}/cards/{cardId}` if their `request.auth.uid` is in `visibleTo` and NOT in `deniedUserIds`. Only admins can modify visibility arrays (`visibilityMode`, `allowedDepartmentIds`, `deniedDepartmentIds`, `allowedUserIds`, `deniedUserIds`, `visibleTo`).
4. **Permission-Gated Mutations**: Non-admin card creates, content edits, moves, and deletes strictly require the corresponding boolean flag in `/managedUsers/{uid}.permissions`. Non-admins cannot create, rename, or delete boards or columns.
5. **PII & Notification Isolation**: Only the recipient (`recipientId == request.auth.uid`) or admin can read/delete notifications, and recipients can only update `['read', 'updatedAt']`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: Anonymous client listing `/boards` or `/managedUsers`.
2. **Self-Promotion to Admin**: Regular user creating `/admins/{ownUid}`.
3. **Email Spoof Attack**: Unverified email token (`email_verified: false`, `email: "qwertyuiop88vm@gmail.com"`) attempting admin create/write.
4. **Self-Escalation on Profile**: Regular user updating `/managedUsers/{ownUid}` to set `role: "admin"` or `permissions.canDeleteCards: true`.
5. **Invite Tampering**: Verified user claiming `/userInvites/{id}` while injecting a different `role` or `departmentIds`.
6. **Unauthorized Department Creation**: Non-admin creating `/departments/dept-1`.
7. **Unauthorized Board/Column Modification**: Non-admin creating or renaming `/boards/{boardId}`.
8. **Hidden Card Leak (List/Get)**: Regular user reading `/boards/{boardId}/cards/{cardId}` when `uid` is not in `visibleTo` or is in `deniedUserIds`.
9. **Visibility Bypass on Card Update**: Non-admin with `canEditCards: true` attempting to edit `visibleTo` or `deniedUserIds` on a card.
10. **Unauthorized Card Delete**: Regular user with `canDeleteCards: false` deleting a card.
11. **Notification Snooping / Forgery**: Regular user reading another user's `/notifications/{id}` or creating a fake notification.
12. **Shadow Field / Base64 Image Injection**: Any user creating a card with `isAdmin: true` or `imageUrl: "data:image/png;base64,..."`.
