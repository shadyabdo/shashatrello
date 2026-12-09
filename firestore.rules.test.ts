/**
 * Phase 0 Security Rules Test Suite Specification for TaskFlow (Login-Free Workspace).
 * Verifies that all "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.
 */

export const DIRTY_DOZEN_CASES = [
  {
    name: '1. Unlisted Collection Access',
    path: '/users/userA/private/profile',
    operation: 'get',
    payload: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Shadow / Ghost Field Injection',
    path: '/boards/board-1',
    operation: 'create',
    payload: { title: 'Board', columns: [], isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Client Timestamp Forgery',
    path: '/boards/board-2',
    operation: 'create',
    payload: { title: 'Board', columns: [], createdAt: '2020-01-01T00:00:00Z', updatedAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Immutable createdAt Tampering',
    path: '/boards/board-1',
    operation: 'update',
    payload: { createdAt: '2021-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. ID Poisoning (Invalid Characters)',
    path: '/boards/bad$id..injection',
    operation: 'create',
    payload: { title: 'Board', columns: [] },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Orphaned Card Write (Missing Parent Board)',
    path: '/boards/missing-board/cards/card-1',
    operation: 'create',
    payload: { boardId: 'missing-board', columnId: 'col-1', order: 0, title: 'Orphan', checklist: [], subCards: [], completed: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Card Parent Board Mismatch',
    path: '/boards/board-1/cards/card-2',
    operation: 'create',
    payload: { boardId: 'board-2', columnId: 'col-1', order: 0, title: 'Mismatch', checklist: [], subCards: [], completed: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Immutable boardId Mutation on Update',
    path: '/boards/board-1/cards/card-1',
    operation: 'update',
    payload: { boardId: 'board-2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Disallowed Mixed-Action Update',
    path: '/boards/board-1/cards/card-1',
    operation: 'update',
    payload: { columnId: 'col-2', title: 'Changed together' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Base64 Image Injection on Card',
    path: '/boards/board-1/cards/card-10',
    operation: 'create',
    payload: { boardId: 'board-1', columnId: 'col-1', order: 0, title: 'Img', imageUrl: 'data:image/png;base64,AAAA', checklist: [], subCards: [], completed: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Oversized Title Injection',
    path: '/boards/board-1/cards/card-11',
    operation: 'create',
    payload: { boardId: 'board-1', columnId: 'col-1', order: 0, title: 'A'.repeat(350), checklist: [], subCards: [], completed: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Out-of-Range Order Injection',
    path: '/boards/board-1/cards/card-12',
    operation: 'create',
    payload: { boardId: 'board-1', columnId: 'col-1', order: -10, title: 'Bad Order', checklist: [], subCards: [], completed: false },
    expected: 'PERMISSION_DENIED',
  },
];
