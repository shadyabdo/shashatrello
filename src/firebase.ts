import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  collection,
  getDoc,
  getDocs,
  getDocFromServer,
  getCountFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  writeBatch,
  query,
  where,
  limit,
  onSnapshot,
  serverTimestamp,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// ---- Firebase Initialization ----
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

// ---- Connection Validation on Startup ----
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

// ---- Structured Firestore Error Handling ----
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// ---- Blueprint-Synchronized Constants & Validators ----
export const BLUEPRINT_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  BOARD_TITLE_MAX: 120,
  COLUMNS_MAX: 30,
  CARD_TITLE_MAX: 300,
  CARD_DESCRIPTION_MAX: 10000,
  IMAGE_URL_MAX: 2048,
  IMAGE_URL_PATTERN: /^https?:\/\/.*/,
  DUE_DATE_MAX: 64,
  CHECKLIST_MAX: 100,
  SUBCARDS_MAX: 50,
  ORDER_MAX: 1000000,
} as const;

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface CardModel {
  id: string;
  title: string;
  description?: string;
  imageUrl?: string;
  dueDate?: string;
  priority?: 'low' | 'medium' | 'high';
  checklist?: ChecklistItem[];
  subCards?: CardModel[];
  completed?: boolean;
  createdAt: string;
}

export interface ColumnMeta {
  id: string;
  title: string;
}

export interface ColumnModel extends ColumnMeta {
  cards: CardModel[];
}

export interface BoardModel {
  id: string;
  title: string;
  columns: ColumnModel[];
  createdAt: string;
}

function clampString(val: string, maxLen: number): string {
  const trimmed = val.trim();
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function sanitizeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, BLUEPRINT_LIMITS.ID_MAX);
  return cleaned || 'id-' + Date.now();
}

function isSafeHttpUrl(url?: string): boolean {
  return (
    typeof url === 'string' &&
    url.length > 0 &&
    url.length <= BLUEPRINT_LIMITS.IMAGE_URL_MAX &&
    BLUEPRINT_LIMITS.IMAGE_URL_PATTERN.test(url)
  );
}

// Local fallback cache for base64 Data URL covers so Firestore stays compact & compliant
const LOCAL_COVERS_CACHE_KEY = 'taskflow-local-card-covers';

export function getLocalCardCover(cardId: string): string | undefined {
  try {
    const raw = localStorage.getItem(LOCAL_COVERS_CACHE_KEY);
    if (!raw) return undefined;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[cardId];
  } catch {
    return undefined;
  }
}

export function setLocalCardCover(cardId: string, dataUrl?: string): void {
  try {
    const raw = localStorage.getItem(LOCAL_COVERS_CACHE_KEY);
    const map: Record<string, string> = raw ? JSON.parse(raw) : {};
    if (dataUrl) {
      map[cardId] = dataUrl;
    } else {
      delete map[cardId];
    }
    localStorage.setItem(LOCAL_COVERS_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function sanitizeSubCards(subCards?: CardModel[], depth = 0): CardModel[] {
  if (!Array.isArray(subCards) || depth > 5) return [];
  return subCards.slice(0, BLUEPRINT_LIMITS.SUBCARDS_MAX).map((sub) => {
    const clean: CardModel = {
      id: sanitizeId(sub.id),
      title: clampString(sub.title || 'مهمة فرعية', BLUEPRINT_LIMITS.CARD_TITLE_MAX) || 'مهمة فرعية',
      completed: Boolean(sub.completed),
      createdAt: (sub.createdAt || new Date().toISOString()).slice(0, BLUEPRINT_LIMITS.DUE_DATE_MAX),
      checklist: Array.isArray(sub.checklist)
        ? sub.checklist.slice(0, BLUEPRINT_LIMITS.CHECKLIST_MAX).map((item) => ({
            id: sanitizeId(item.id),
            text: clampString(item.text || '', 300),
            done: Boolean(item.done),
          }))
        : [],
      subCards: sanitizeSubCards(sub.subCards, depth + 1),
    };
    if (sub.priority && ['low', 'medium', 'high'].includes(sub.priority)) {
      clean.priority = sub.priority;
    }
    if (sub.dueDate) {
      clean.dueDate = sub.dueDate.slice(0, BLUEPRINT_LIMITS.DUE_DATE_MAX);
    }
    if (sub.description) {
      clean.description = clampString(sub.description, BLUEPRINT_LIMITS.CARD_DESCRIPTION_MAX);
    }
    if (isSafeHttpUrl(sub.imageUrl)) {
      clean.imageUrl = sub.imageUrl;
    }
    return clean;
  });
}

function sanitizeChecklist(checklist?: ChecklistItem[]): ChecklistItem[] {
  if (!Array.isArray(checklist)) return [];
  return checklist.slice(0, BLUEPRINT_LIMITS.CHECKLIST_MAX).map((item) => ({
    id: sanitizeId(item.id),
    text: clampString(item.text || '', 300),
    done: Boolean(item.done),
  }));
}

function timestampToIso(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  if (typeof ts === 'string') return ts;
  return new Date().toISOString();
}

// ---- Auth Helpers ----
export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  await upsertPrivateUserProfile(result.user);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

export async function upsertPrivateUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}/private/profile`;
  const profileRef = doc(db, 'users', user.uid, 'private', 'profile');
  const displayName = clampString(user.displayName || user.email?.split('@')[0] || 'مستخدم TaskFlow', 120) || 'مستخدم TaskFlow';
  const email = (user.email || '').slice(0, 254);

  try {
    const snap = await getDoc(profileRef);
    const payload: Record<string, unknown> = {
      uid: user.uid,
      displayName,
      email,
      updatedAt: serverTimestamp(),
    };
    if (isSafeHttpUrl(user.photoURL || undefined)) {
      payload.photoURL = user.photoURL;
    }

    if (!snap.exists()) {
      await setDoc(profileRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      const updatePayload: Record<string, unknown> = {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      };
      if (isSafeHttpUrl(user.photoURL || undefined)) {
        updatePayload.photoURL = user.photoURL;
      } else if (snap.data()?.photoURL) {
        updatePayload.photoURL = deleteField();
      }
      await updateDoc(profileRef, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---- Firestore Board & Card Subscriptions ----
export interface FirestoreBoardRecord {
  id: string;
  ownerId: string;
  title: string;
  columns: ColumnMeta[];
  createdAt: string;
}

export interface FirestoreCardRecord {
  id: string;
  boardId: string;
  columnId: string;
  order: number;
  card: CardModel;
}

export function subscribeUserBoards(
  uid: string,
  onData: (boards: FirestoreBoardRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'boards';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const boards: FirestoreBoardRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          title: String(data.title || 'لوحة عمل'),
          columns: Array.isArray(data.columns)
            ? data.columns.map((c: { id?: string; title?: string }) => ({
                id: String(c?.id || ''),
                title: String(c?.title || 'قائمة'),
              }))
            : [],
          createdAt: timestampToIso(data.createdAt),
        };
      });
      boards.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onData(boards);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        } else {
          throw wrapped;
        }
      }
    }
  );
}

export function subscribeBoardCards(
  uid: string,
  boardId: string,
  onData: (cards: FirestoreCardRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `boards/${boardId}/cards`;
  const q = query(collection(db, 'boards', boardId, 'cards'), where('ownerId', '==', uid), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const records: FirestoreCardRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const remoteImg = typeof data.imageUrl === 'string' ? data.imageUrl : undefined;
        const localImg = !remoteImg ? getLocalCardCover(d.id) : undefined;

        const card: CardModel = {
          id: d.id,
          title: String(data.title || 'مهمة'),
          description: typeof data.description === 'string' ? data.description : undefined,
          imageUrl: remoteImg || localImg,
          dueDate: typeof data.dueDate === 'string' ? data.dueDate : undefined,
          priority:
            data.priority === 'low' || data.priority === 'medium' || data.priority === 'high'
              ? data.priority
              : undefined,
          checklist: Array.isArray(data.checklist) ? data.checklist : [],
          subCards: Array.isArray(data.subCards) ? data.subCards : [],
          completed: Boolean(data.completed),
          createdAt: timestampToIso(data.createdAt),
        };
        return {
          id: d.id,
          boardId: String(data.boardId || boardId),
          columnId: String(data.columnId || ''),
          order: typeof data.order === 'number' ? data.order : 0,
          card,
        };
      });
      records.sort((a, b) => a.order - b.order);
      onData(records);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        } else {
          throw wrapped;
        }
      }
    }
  );
}

// ---- Board Mutations ----
export async function createBoardInFirestore(
  uid: string,
  boardId: string,
  title: string,
  columns: ColumnMeta[]
): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const path = `boards/${cleanBoardId}`;
  const cleanColumns = columns.slice(0, BLUEPRINT_LIMITS.COLUMNS_MAX).map((c) => ({
    id: sanitizeId(c.id),
    title: clampString(c.title || 'قائمة', BLUEPRINT_LIMITS.BOARD_TITLE_MAX) || 'قائمة',
  }));
  try {
    await setDoc(doc(db, 'boards', cleanBoardId), {
      ownerId: uid,
      title: clampString(title || 'لوحة جديدة', BLUEPRINT_LIMITS.BOARD_TITLE_MAX) || 'لوحة جديدة',
      columns: cleanColumns,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBoardMetaInFirestore(
  boardId: string,
  updates: { title?: string; columns?: ColumnMeta[] }
): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const path = `boards/${cleanBoardId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.title !== undefined) {
    payload.title = clampString(updates.title || 'لوحة عمل', BLUEPRINT_LIMITS.BOARD_TITLE_MAX) || 'لوحة عمل';
  }
  if (updates.columns !== undefined) {
    payload.columns = updates.columns.slice(0, BLUEPRINT_LIMITS.COLUMNS_MAX).map((c) => ({
      id: sanitizeId(c.id),
      title: clampString(c.title || 'قائمة', BLUEPRINT_LIMITS.BOARD_TITLE_MAX) || 'قائمة',
    }));
  }
  try {
    await updateDoc(doc(db, 'boards', cleanBoardId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBoardFromFirestore(uid: string, boardId: string): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const path = `boards/${cleanBoardId}`;
  try {
    const cardsSnap = await getDocs(
      query(collection(db, 'boards', cleanBoardId, 'cards'), where('ownerId', '==', uid), limit(200))
    );
    const batch = writeBatch(db);
    cardsSnap.docs.forEach((d) => {
      setLocalCardCover(d.id, undefined);
      batch.delete(d.ref);
    });
    batch.delete(doc(db, 'boards', cleanBoardId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---- Card Mutations ----
function buildCardCreatePayload(
  uid: string,
  boardId: string,
  columnId: string,
  order: number,
  card: CardModel
): Record<string, unknown> {
  const cleanCardId = sanitizeId(card.id);
  const payload: Record<string, unknown> = {
    ownerId: uid,
    boardId: sanitizeId(boardId),
    columnId: sanitizeId(columnId),
    order: Math.max(0, Math.min(BLUEPRINT_LIMITS.ORDER_MAX, Math.round(order))),
    title: clampString(card.title || 'مهمة', BLUEPRINT_LIMITS.CARD_TITLE_MAX) || 'مهمة',
    checklist: sanitizeChecklist(card.checklist),
    subCards: sanitizeSubCards(card.subCards),
    completed: Boolean(card.completed),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (card.description && card.description.trim()) {
    payload.description = clampString(card.description, BLUEPRINT_LIMITS.CARD_DESCRIPTION_MAX);
  }
  if (card.imageUrl) {
    if (isSafeHttpUrl(card.imageUrl)) {
      payload.imageUrl = card.imageUrl;
      setLocalCardCover(cleanCardId, undefined);
    } else if (card.imageUrl.startsWith('data:image/')) {
      setLocalCardCover(cleanCardId, card.imageUrl);
    }
  }
  if (card.dueDate) {
    payload.dueDate = card.dueDate.slice(0, BLUEPRINT_LIMITS.DUE_DATE_MAX);
  }
  if (card.priority && ['low', 'medium', 'high'].includes(card.priority)) {
    payload.priority = card.priority;
  }
  return payload;
}

export async function createCardInFirestore(
  uid: string,
  boardId: string,
  columnId: string,
  order: number,
  card: CardModel
): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const cleanCardId = sanitizeId(card.id);
  const path = `boards/${cleanBoardId}/cards/${cleanCardId}`;
  try {
    await setDoc(
      doc(db, 'boards', cleanBoardId, 'cards', cleanCardId),
      buildCardCreatePayload(uid, cleanBoardId, columnId, order, card)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCardInFirestore(
  boardId: string,
  cardId: string,
  updates: Partial<CardModel>
): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const cleanCardId = sanitizeId(cardId);
  const path = `boards/${cleanBoardId}/cards/${cleanCardId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if ('title' in updates && updates.title !== undefined) {
    payload.title = clampString(updates.title || 'مهمة', BLUEPRINT_LIMITS.CARD_TITLE_MAX) || 'مهمة';
  }
  if ('description' in updates) {
    payload.description =
      updates.description && updates.description.trim()
        ? clampString(updates.description, BLUEPRINT_LIMITS.CARD_DESCRIPTION_MAX)
        : deleteField();
  }
  if ('imageUrl' in updates) {
    if (!updates.imageUrl) {
      setLocalCardCover(cleanCardId, undefined);
      payload.imageUrl = deleteField();
    } else if (isSafeHttpUrl(updates.imageUrl)) {
      setLocalCardCover(cleanCardId, undefined);
      payload.imageUrl = updates.imageUrl;
    } else if (updates.imageUrl.startsWith('data:image/')) {
      setLocalCardCover(cleanCardId, updates.imageUrl);
      payload.imageUrl = deleteField();
    }
  }
  if ('dueDate' in updates) {
    payload.dueDate = updates.dueDate
      ? updates.dueDate.slice(0, BLUEPRINT_LIMITS.DUE_DATE_MAX)
      : deleteField();
  }
  if ('priority' in updates) {
    payload.priority =
      updates.priority && ['low', 'medium', 'high'].includes(updates.priority)
        ? updates.priority
        : deleteField();
  }
  if ('checklist' in updates) {
    payload.checklist = sanitizeChecklist(updates.checklist);
  }
  if ('subCards' in updates) {
    payload.subCards = sanitizeSubCards(updates.subCards);
  }
  if ('completed' in updates) {
    payload.completed = Boolean(updates.completed);
  }

  try {
    await updateDoc(doc(db, 'boards', cleanBoardId, 'cards', cleanCardId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCardsOrderInFirestore(
  boardId: string,
  items: { cardId: string; columnId: string; order: number }[]
): Promise<void> {
  if (items.length === 0) return;
  const cleanBoardId = sanitizeId(boardId);
  const path = `boards/${cleanBoardId}/cards`;
  try {
    const batch = writeBatch(db);
    items.forEach((item) => {
      const cleanCardId = sanitizeId(item.cardId);
      batch.update(doc(db, 'boards', cleanBoardId, 'cards', cleanCardId), {
        columnId: sanitizeId(item.columnId),
        order: Math.max(0, Math.min(BLUEPRINT_LIMITS.ORDER_MAX, Math.round(item.order))),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCardFromFirestore(boardId: string, cardId: string): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const cleanCardId = sanitizeId(cardId);
  const path = `boards/${cleanBoardId}/cards/${cleanCardId}`;
  try {
    setLocalCardCover(cleanCardId, undefined);
    await deleteDoc(doc(db, 'boards', cleanBoardId, 'cards', cleanCardId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function moveCardAcrossBoardsInFirestore(
  uid: string,
  sourceBoardId: string,
  targetBoardId: string,
  targetColumnId: string,
  targetOrder: number,
  card: CardModel
): Promise<void> {
  const cleanSourceBoardId = sanitizeId(sourceBoardId);
  const cleanTargetBoardId = sanitizeId(targetBoardId);
  const cleanCardId = sanitizeId(card.id);
  const path = `boards/${cleanTargetBoardId}/cards/${cleanCardId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'boards', cleanSourceBoardId, 'cards', cleanCardId));
    batch.set(
      doc(db, 'boards', cleanTargetBoardId, 'cards', cleanCardId),
      buildCardCreatePayload(uid, cleanTargetBoardId, targetColumnId, targetOrder, card)
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getBoardCardsCount(uid: string, boardId: string): Promise<number> {
  const cleanBoardId = sanitizeId(boardId);
  const path = `boards/${cleanBoardId}/cards`;
  try {
    const q = query(collection(db, 'boards', cleanBoardId, 'cards'), where('ownerId', '==', uid));
    const snap = await getCountFromServer(q);
    return snap.data().count;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function importLocalBoardsToFirestore(uid: string, boards: BoardModel[]): Promise<void> {
  const path = 'boards';
  const targetBoards = boards.slice(0, 10);
  try {
    const boardBatch = writeBatch(db);
    targetBoards.forEach((board) => {
      const cleanBoardId = sanitizeId(board.id);
      const cleanColumns = board.columns.slice(0, BLUEPRINT_LIMITS.COLUMNS_MAX).map((c) => ({
        id: sanitizeId(c.id),
        title: clampString(c.title || 'قائمة', BLUEPRINT_LIMITS.BOARD_TITLE_MAX) || 'قائمة',
      }));
      boardBatch.set(doc(db, 'boards', cleanBoardId), {
        ownerId: uid,
        title: clampString(board.title || 'لوحة عمل', BLUEPRINT_LIMITS.BOARD_TITLE_MAX) || 'لوحة عمل',
        columns: cleanColumns,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await boardBatch.commit();

    const cardsBatch = writeBatch(db);
    let hasCards = false;
    targetBoards.forEach((board) => {
      const cleanBoardId = sanitizeId(board.id);
      board.columns.forEach((col) => {
        const cleanColId = sanitizeId(col.id);
        col.cards.slice(0, 50).forEach((card, idx) => {
          hasCards = true;
          const cleanCardId = sanitizeId(card.id);
          cardsBatch.set(
            doc(db, 'boards', cleanBoardId, 'cards', cleanCardId),
            buildCardCreatePayload(uid, cleanBoardId, cleanColId, idx, card)
          );
        });
      });
    });
    if (hasCards) {
      await cardsBatch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
