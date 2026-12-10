import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  updateProfile,
  signOut as firebaseSignOut,
  type Auth,
  type PopupRedirectResolver,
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
import { v4 as uuidv4 } from 'uuid';
import firebaseConfig from '../firebase-applet-config.json';

// ---- Safe PopupRedirectResolver (guards [USER_0]/auth 13.4.0 _PopupOperation race) ----
interface PopupConsumerLike {
  pendingPromise: { resolve: (v: unknown) => void; reject: (e: unknown) => void } | null;
  resolve: (cred: unknown) => void;
  reject: (err: unknown) => void;
  onAuthEvent: (event: unknown) => Promise<void> | void;
  __taskflowPatched?: boolean;
}

interface AuthEventManagerLike {
  registerConsumer: (consumer: PopupConsumerLike) => void;
  __taskflowWrapped?: boolean;
}

interface BrowserResolverInstance {
  _initialize(authInstance: Auth): Promise<AuthEventManagerLike>;
}

type BrowserResolverConstructor = new () => BrowserResolverInstance;

function createSafePopupRedirectResolver(BaseResolver: BrowserResolverConstructor): PopupRedirectResolver {
  class SafeBrowserPopupRedirectResolver extends BaseResolver {
    get _shouldInitProactively(): boolean {
      return true;
    }

    override async _initialize(authInstance: Auth): Promise<AuthEventManagerLike> {
      const manager = await super._initialize(authInstance);
      if (manager && typeof manager.registerConsumer === 'function' && !manager.__taskflowWrapped) {
        manager.__taskflowWrapped = true;
        const origRegister = manager.registerConsumer.bind(manager);
        manager.registerConsumer = (consumer: PopupConsumerLike) => {
          if (consumer && !consumer.__taskflowPatched) {
            consumer.__taskflowPatched = true;
            const origResolve = consumer.resolve.bind(consumer);
            const origReject = consumer.reject.bind(consumer);
            const origOnAuthEvent = consumer.onAuthEvent.bind(consumer);
            let handlingAuthEvent = false;

            consumer.resolve = (cred: unknown) => {
              if (!consumer.pendingPromise) return;
              origResolve(cred);
            };

            consumer.reject = (err: unknown) => {
              if (!consumer.pendingPromise) return;
              const code = (err as { code?: string })?.code;
              if (handlingAuthEvent && code === 'auth/popup-closed-by-user') {
                return;
              }
              origReject(err);
            };

            consumer.onAuthEvent = async (event: unknown) => {
              if (!consumer.pendingPromise || handlingAuthEvent) return;
              handlingAuthEvent = true;
              try {
                await origOnAuthEvent(event);
              } catch (err) {
                if (consumer.pendingPromise) {
                  origReject(err);
                }
              }
            };
          }
          origRegister(consumer);
        };
      }
      return manager;
    }
  }
  return SafeBrowserPopupRedirectResolver as unknown as PopupRedirectResolver;
}

const safePopupRedirectResolver: PopupRedirectResolver =
  typeof browserPopupRedirectResolver === 'function'
    ? createSafePopupRedirectResolver(browserPopupRedirectResolver as unknown as BrowserResolverConstructor)
    : browserPopupRedirectResolver;

// ---- Firebase Initialization ----
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

let authInstance: Auth;
try {
  authInstance = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
    popupRedirectResolver: safePopupRedirectResolver,
  });
} catch {
  authInstance = getAuth(app);
}
export const auth = authInstance;

export const BOOTSTRAP_ADMIN_EMAIL = 'shadyfirebase@mail.com';
export const BOOTSTRAP_ADMIN_EMAILS = [
  'shadyfirebase@mail.com',
  'shadyfirebase@gmail.com',
  'yasreb2465@gmail.com',
  'qwertyuiop88vm@gmail.com',
  'odinwalvaradok@gmail.com',
] as const;

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return (BOOTSTRAP_ADMIN_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

let secondaryCreatorApp: FirebaseApp | null = null;
function getSecondaryAuth() {
  if (!secondaryCreatorApp) {
    secondaryCreatorApp = initializeApp(firebaseConfig, 'taskflow-admin-user-creator');
  }
  return getAuth(secondaryCreatorApp);
}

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

// ---- Blueprint-Synchronized Constants & Types ----
export const FIXED_CLIENTS_BOARD_ID = 'board-clients-fixed';
export const DELETED_BOARD_TOMBSTONE_TITLE = '__DELETED_BOARD__';
export const LEGACY_SEEDED_BOARD_IDS = [
  'board-starter-project',
  'board-dept-dev',
  'board-dept-design',
  'board-dept-ops',
] as const;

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
  CLIENT_CODE_MAX: 32,
  CLIENT_CODE_PATTERN: /^[A-Z0-9-]+$/,
  CLIENT_PHONE_MAX: 32,
  CHECKLIST_MAX: 100,
  SUBCARDS_MAX: 50,
  ORDER_MAX: 1000000,
} as const;

export type BoardKind = 'standard' | 'clients';
export type UserRole = 'admin' | 'manager' | 'member' | 'viewer';
export type VisibilityMode = 'system' | 'restricted';

export interface UserPermissions {
  canCreateCards: boolean;
  canEditCards: boolean;
  canMoveCards: boolean;
  canDeleteCards: boolean;
}

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, UserPermissions> = {
  admin: { canCreateCards: true, canEditCards: true, canMoveCards: true, canDeleteCards: true },
  manager: { canCreateCards: true, canEditCards: true, canMoveCards: true, canDeleteCards: true },
  member: { canCreateCards: true, canEditCards: true, canMoveCards: true, canDeleteCards: false },
  viewer: { canCreateCards: false, canEditCards: false, canMoveCards: false, canDeleteCards: false },
};

export interface DepartmentRecord {
  id: string;
  name: string;
  color: string;
  description?: string;
  createdBy: string;
  createdAt: string;
}

// صلاحية المستخدم داخل كل بورد على حدة: 'edit' (تعديل) أو 'view' (مشاهدة فقط)
export type BoardAccessType = 'edit' | 'view';

export interface ManagedUserRecord {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  departmentIds: string[];
  permissions: UserPermissions;
  // خريطة البوردات المصرح للمستخدم بالدخول إليها (مفتاح = boardId، قيمة = نوع الوصول)
  boardAccess?: Record<string, BoardAccessType>;
  active: boolean;
  createdAt: string;
}

export interface UserInviteRecord {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  departmentIds: string[];
  permissions: UserPermissions;
  boardAccess?: Record<string, BoardAccessType>;
  active: boolean;
  createdBy: string;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  recipientId: string;
  title: string;
  message: string;
  type: 'info' | 'permission' | 'department' | 'card' | 'alert';
  read: boolean;
  relatedBoardId?: string;
  relatedCardId?: string;
  createdAt: string;
}

export interface VisibilityConfig {
  visibilityMode: VisibilityMode;
  allowedDepartmentIds: string[];
  deniedDepartmentIds: string[];
  allowedUserIds: string[];
  deniedUserIds: string[];
  visibleTo?: string[];
}

export const EMPTY_VISIBILITY: VisibilityConfig = {
  visibilityMode: 'system',
  allowedDepartmentIds: [],
  deniedDepartmentIds: [],
  allowedUserIds: [],
  deniedUserIds: [],
};

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface CardModel extends Partial<VisibilityConfig> {
  id: string;
  title: string;
  syncId?: string;
  clientCode?: string;
  clientPhone?: string;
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
  departmentId?: string;
  visibilityMode?: VisibilityMode;
  allowedDepartmentIds?: string[];
  deniedDepartmentIds?: string[];
  allowedUserIds?: string[];
  deniedUserIds?: string[];
}

export interface ColumnModel extends ColumnMeta {
  cards: CardModel[];
}

export interface BoardModel extends Partial<VisibilityConfig> {
  id: string;
  title: string;
  boardKind?: BoardKind;
  isFixed?: boolean;
  columns: ColumnModel[];
  createdAt: string;
}

export function isClientsBoard(board?: { id?: string; boardKind?: BoardKind } | null): boolean {
  return Boolean(board && (board.id === FIXED_CLIENTS_BOARD_ID || board.boardKind === 'clients'));
}

export function sanitizeClientCode(code?: string): string | undefined {
  if (!code) return undefined;
  const upper = code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!upper) return undefined;
  return upper.slice(0, BLUEPRINT_LIMITS.CLIENT_CODE_MAX);
}

export function generateNextClientCode(existingCards: CardModel[]): string {
  let maxNum = 1000;
  for (const card of existingCards) {
    const code = (card.clientCode || '').trim().toUpperCase();
    const match = /^CL-(\d+)$/.exec(code);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (!Number.isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `CL-${maxNum + 1}`;
}

function clampString(val: string, maxLen: number): string {
  const trimmed = val.trim();
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function sanitizeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, BLUEPRINT_LIMITS.ID_MAX);
  return cleaned || 'id-' + Date.now();
}

function sanitizeIdList(list: unknown, max: number): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item === 'string' && item.trim()) {
      const clean = sanitizeId(item.trim());
      if (!seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
        if (out.length >= max) break;
      }
    }
  }
  return out;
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
      visibilityMode: sub.visibilityMode === 'restricted' ? 'restricted' : 'system',
      allowedDepartmentIds: sanitizeIdList(sub.allowedDepartmentIds, 30),
      deniedDepartmentIds: sanitizeIdList(sub.deniedDepartmentIds, 30),
      allowedUserIds: sanitizeIdList(sub.allowedUserIds, 200),
      deniedUserIds: sanitizeIdList(sub.deniedUserIds, 200),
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

function sanitizeColumnMeta(c: ColumnMeta): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: sanitizeId(c.id),
    title: clampString(c.title || 'قائمة', BLUEPRINT_LIMITS.BOARD_TITLE_MAX) || 'قائمة',
    visibilityMode: c.visibilityMode === 'restricted' ? 'restricted' : 'system',
    allowedDepartmentIds: sanitizeIdList(c.allowedDepartmentIds, 30),
    deniedDepartmentIds: sanitizeIdList(c.deniedDepartmentIds, 30),
    allowedUserIds: sanitizeIdList(c.allowedUserIds, 200),
    deniedUserIds: sanitizeIdList(c.deniedUserIds, 200),
  };
  if (c.departmentId && c.departmentId.trim()) {
    out.departmentId = sanitizeId(c.departmentId);
  }
  return out;
}

function parseColumnMeta(raw: Record<string, unknown>): ColumnMeta {
  return {
    id: String(raw?.id || ''),
    title: String(raw?.title || 'قائمة'),
    departmentId: typeof raw?.departmentId === 'string' && raw.departmentId ? raw.departmentId : undefined,
    visibilityMode: raw?.visibilityMode === 'restricted' ? 'restricted' : 'system',
    allowedDepartmentIds: sanitizeIdList(raw?.allowedDepartmentIds, 30),
    deniedDepartmentIds: sanitizeIdList(raw?.deniedDepartmentIds, 30),
    allowedUserIds: sanitizeIdList(raw?.allowedUserIds, 200),
    deniedUserIds: sanitizeIdList(raw?.deniedUserIds, 200),
  };
}

function parseVisibility(data: Record<string, unknown>): VisibilityConfig {
  return {
    visibilityMode: data.visibilityMode === 'restricted' ? 'restricted' : 'system',
    allowedDepartmentIds: sanitizeIdList(data.allowedDepartmentIds, 30),
    deniedDepartmentIds: sanitizeIdList(data.deniedDepartmentIds, 30),
    allowedUserIds: sanitizeIdList(data.allowedUserIds, 200),
    deniedUserIds: sanitizeIdList(data.deniedUserIds, 200),
    visibleTo: sanitizeIdList(data.visibleTo, 200),
  };
}

function timestampToIso(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  if (typeof ts === 'string') return ts;
  return new Date().toISOString();
}

function parsePermissions(raw: unknown): UserPermissions {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    canCreateCards: Boolean(obj.canCreateCards),
    canEditCards: Boolean(obj.canEditCards),
    canMoveCards: Boolean(obj.canMoveCards),
    canDeleteCards: Boolean(obj.canDeleteCards),
  };
}

const BOARD_ACCESS_EDIT_PREFIX = 'ba_edit_';
const BOARD_ACCESS_VIEW_PREFIX = 'ba_view_';

export function extractCleanDepartmentIds(rawDepartmentIds: unknown): string[] {
  const all = sanitizeIdList(rawDepartmentIds, 30);
  return all.filter(
    (id) => !id.startsWith(BOARD_ACCESS_EDIT_PREFIX) && !id.startsWith(BOARD_ACCESS_VIEW_PREFIX)
  );
}

export function parseBoardAccess(
  raw: unknown,
  rawDepartmentIds?: unknown
): Record<string, BoardAccessType> {
  const out: Record<string, BoardAccessType> = {};
  if (Array.isArray(rawDepartmentIds)) {
    for (const item of rawDepartmentIds) {
      if (typeof item === 'string') {
        if (item.startsWith(BOARD_ACCESS_EDIT_PREFIX)) {
          const bId = item.slice(BOARD_ACCESS_EDIT_PREFIX.length).trim();
          if (bId) out[bId] = 'edit';
        } else if (item.startsWith(BOARD_ACCESS_VIEW_PREFIX)) {
          const bId = item.slice(BOARD_ACCESS_VIEW_PREFIX.length).trim();
          if (bId) out[bId] = 'view';
        }
      }
    }
  }
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof k === 'string' && k.trim()) {
        out[k.trim()] = v === 'view' ? 'view' : 'edit';
      }
    }
  }
  return out;
}

export function encodeBoardAccessInDepartments(
  departmentIds: string[],
  boardAccess?: Record<string, BoardAccessType>
): string[] {
  const cleanDepts = extractCleanDepartmentIds(departmentIds);
  const encodedAccess: string[] = [];
  if (boardAccess && typeof boardAccess === 'object') {
    for (const [bId, access] of Object.entries(boardAccess)) {
      const cleanBoardId = sanitizeId(bId);
      if (cleanBoardId) {
        const tag =
          (access === 'view' ? BOARD_ACCESS_VIEW_PREFIX : BOARD_ACCESS_EDIT_PREFIX) + cleanBoardId;
        encodedAccess.push(sanitizeId(tag));
      }
    }
  }
  return sanitizeIdList([...cleanDepts, ...encodedAccess], 30);
}

// ---- Visibility Computation Helpers (System / Department / Section / User) ----
export function canUserSeeBoard(
  user: ManagedUserRecord,
  boardVis: VisibilityConfig,
  boardId?: string
): boolean {
  if (!user.active) return false;
  if (user.role === 'admin') return true;

  if (boardVis.deniedUserIds.includes(user.uid)) return false;
  if (user.departmentIds.some((d) => boardVis.deniedDepartmentIds.includes(d))) return false;

  // Specific rule for Clients board: visible ONLY to Admin and Sales (dept-sales) or explicitly granted access
  if (boardId === FIXED_CLIENTS_BOARD_ID) {
    const isSales = user.departmentIds.some(
      (d) => d === 'dept-sales' || d.toLowerCase().includes('sale') || d.toLowerCase().includes('مبيع')
    );
    const explicitAccess = user.boardAccess?.[boardId];
    const allowedByUser = boardVis.allowedUserIds.includes(user.uid);
    const allowedByDept = user.departmentIds.some((d) => boardVis.allowedDepartmentIds.includes(d));
    return Boolean(isSales || explicitAccess || allowedByUser || allowedByDept);
  }

  // If user has explicit boardAccess mapping configured for standard boards:
  if (user.boardAccess && Object.keys(user.boardAccess).length > 0 && boardId) {
    return Boolean(user.boardAccess[boardId]);
  }

  if (boardVis.visibilityMode === 'restricted') {
    const allowedByUser = boardVis.allowedUserIds.includes(user.uid);
    const allowedByDept = user.departmentIds.some((d) => boardVis.allowedDepartmentIds.includes(d));
    return allowedByUser || allowedByDept;
  }
  return true;
}

export function getUserBoardPermission(
  user: ManagedUserRecord | null,
  boardId: string
): 'admin' | 'edit' | 'view' | 'none' {
  if (!user || !user.active) return 'none';
  if (user.role === 'admin') return 'admin';

  if (user.boardAccess && user.boardAccess[boardId]) {
    return user.boardAccess[boardId];
  }

  // Clients board fallback: Sales members get edit access; others get none unless explicitly granted above
  if (boardId === FIXED_CLIENTS_BOARD_ID) {
    const isSales = user.departmentIds.some(
      (d) => d === 'dept-sales' || d.toLowerCase().includes('sale') || d.toLowerCase().includes('مبيع')
    );
    return isSales ? 'edit' : 'none';
  }

  return user.role === 'viewer' ? 'view' : 'edit';
}

export function canUserSeeColumn(
  user: ManagedUserRecord,
  column?: ColumnMeta
): boolean {
  if (!user.active) return false;
  if (user.role === 'admin') return true;
  if (!column) return true;

  const deniedUsers = column.deniedUserIds || [];
  const deniedDepts = column.deniedDepartmentIds || [];
  if (deniedUsers.includes(user.uid)) return false;
  if (user.departmentIds.some((d) => deniedDepts.includes(d))) return false;

  const allowedUsers = column.allowedUserIds || [];
  const allowedDepts = column.allowedDepartmentIds || [];

  if (column.departmentId || column.visibilityMode === 'restricted') {
    const matchesLinkedDept = column.departmentId ? user.departmentIds.includes(column.departmentId) : false;
    const matchesAllowedDept = user.departmentIds.some((d) => allowedDepts.includes(d));
    const matchesAllowedUser = allowedUsers.includes(user.uid);
    return matchesLinkedDept || matchesAllowedDept || matchesAllowedUser;
  }

  return true;
}

export function canUserSeeCard(
  user: ManagedUserRecord,
  boardVis: VisibilityConfig,
  column: ColumnMeta | undefined,
  cardVis: VisibilityConfig,
  boardId?: string
): boolean {
  if (!user.active) return false;
  if (user.role === 'admin') return true;

  if (!canUserSeeBoard(user, boardVis, boardId)) return false;
  if (!canUserSeeColumn(user, column)) return false;

  if (cardVis.deniedUserIds.includes(user.uid)) return false;
  if (user.departmentIds.some((d) => cardVis.deniedDepartmentIds.includes(d))) return false;

  if (cardVis.visibilityMode === 'restricted') {
    const allowedByUser = cardVis.allowedUserIds.includes(user.uid);
    const allowedByDept = user.departmentIds.some((d) => cardVis.allowedDepartmentIds.includes(d));
    return allowedByUser || allowedByDept;
  }
  return true;
}

export function computeBoardVisibleTo(
  boardVis: VisibilityConfig,
  allUsers: ManagedUserRecord[],
  fallbackUid?: string,
  boardId?: string
): string[] {
  const uids = allUsers.filter((u) => canUserSeeBoard(u, boardVis, boardId)).map((u) => u.uid);
  if (fallbackUid && !uids.includes(fallbackUid) && !boardVis.deniedUserIds.includes(fallbackUid)) {
    uids.push(fallbackUid);
  }
  return sanitizeIdList(uids, 200);
}

export function computeCardVisibleTo(
  boardVis: VisibilityConfig,
  column: ColumnMeta | undefined,
  cardVis: VisibilityConfig,
  allUsers: ManagedUserRecord[],
  fallbackUid?: string,
  boardId?: string
): string[] {
  const uids = allUsers
    .filter((u) => canUserSeeCard(u, boardVis, column, cardVis, boardId))
    .map((u) => u.uid);
  if (fallbackUid && !uids.includes(fallbackUid) && !cardVis.deniedUserIds.includes(fallbackUid)) {
    uids.push(fallbackUid);
  }
  return sanitizeIdList(uids, 200);
}

// ---- Authentication Helpers ----
export async function signInWithEmailPassword(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

let activeGooglePopupPromise: Promise<User> | null = null;

function runGooglePopupSignIn(): Promise<User> {
  if (activeGooglePopupPromise) {
    return activeGooglePopupPromise;
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  activeGooglePopupPromise = signInWithPopup(auth, provider, safePopupRedirectResolver)
    .then((result) => result.user)
    .finally(() => {
      activeGooglePopupPromise = null;
    });

  return activeGooglePopupPromise;
}

export async function signInWithGoogle(): Promise<User> {
  return runGooglePopupSignIn();
}

export async function autoSetupAdminWithGoogle(): Promise<User> {
  return runGooglePopupSignIn();
}

export async function autoSetupAdminWithEmailPassword(
  email: string,
  password: string,
  displayName?: string
): Promise<{ user: User }> {
  const cleanEmail = email.trim().toLowerCase();
  try {
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    return { user: cred.user };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
      if (!isBootstrappedAdminEmail(cleanEmail)) {
        throw err;
      }
      const created = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      if (displayName?.trim()) {
        try {
          await updateProfile(created.user, { displayName: clampString(displayName, 120) });
        } catch {
          // ignore
        }
      }
      return { user: created.user };
    }
    throw err;
  }
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

export interface WorkspaceSession {
  isAdmin: boolean;
  profile: ManagedUserRecord | null;
  needsEmailVerificationForAdmin?: boolean;
}

export async function resolveWorkspaceSession(user: User): Promise<WorkspaceSession> {
  const email = (user.email || '').trim().toLowerCase();
  const isBootstrapped = isBootstrappedAdminEmail(email);

  let hasAdminDoc = false;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    hasAdminDoc = adminSnap.exists();
  } catch {
    hasAdminDoc = false;
  }

  const isAdmin = isBootstrapped || hasAdminDoc;
  const displayName =
    clampString(user.displayName || email.split('@')[0] || 'مستخدم TaskFlow', 120) || 'مستخدم TaskFlow';

  // Auto-provision admin registry & starter departments on first admin login
  if (isBootstrapped && !hasAdminDoc) {
    try {
      await setDoc(doc(db, 'admins', user.uid), {
        uid: user.uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `admins/${user.uid}`);
    }
  }

  // Check managedUsers profile
  let profile: ManagedUserRecord | null = null;
  try {
    const userSnap = await getDoc(doc(db, 'managedUsers', user.uid));
    if (userSnap.exists()) {
      const data = userSnap.data();
      profile = {
        uid: userSnap.id,
        email: String(data.email || email),
        displayName: String(data.displayName || displayName),
        role: (['admin', 'manager', 'member', 'viewer'].includes(String(data.role))
          ? data.role
          : 'member') as UserRole,
        departmentIds: extractCleanDepartmentIds(data.departmentIds),
        permissions: parsePermissions(data.permissions),
        boardAccess: parseBoardAccess(data.boardAccess, data.departmentIds),
        active: Boolean(data.active),
        createdAt: timestampToIso(data.createdAt),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `managedUsers/${user.uid}`);
  }

  // If Admin lacks managedUsers entry, create it automatically
  if (isAdmin && !profile) {
    try {
      await setDoc(doc(db, 'managedUsers', user.uid), {
        uid: user.uid,
        email,
        displayName,
        role: 'admin',
        departmentIds: [],
        permissions: DEFAULT_ROLE_PERMISSIONS.admin,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      profile = {
        uid: user.uid,
        email,
        displayName,
        role: 'admin',
        departmentIds: [],
        permissions: DEFAULT_ROLE_PERMISSIONS.admin,
        active: true,
        createdAt: new Date().toISOString(),
      };

      // Seed starter departments & welcome notification on first admin initialization
      const deptSnap = await getDocs(query(collection(db, 'departments'), limit(1)));
      if (deptSnap.empty) {
        const batch = writeBatch(db);
        const starterDepts = [
          { id: 'dept-sales', name: 'المبيعات', color: 'amber', description: 'فريق المبيعات وإدارة العملاء' },
          { id: 'dept-dev', name: 'التطوير والبرمجة', color: 'blue', description: 'فريق تطوير الأنظمة والتطبيقات' },
          { id: 'dept-design', name: 'التصميم والواجهة', color: 'purple', description: 'تصميم تجربة وواجهة المستخدم' },
          { id: 'dept-ops', name: 'الإدارة والتشغيل', color: 'emerald', description: 'إدارة المشاريع والمتابعة' },
        ];
        starterDepts.forEach((d) => {
          batch.set(doc(db, 'departments', d.id), {
            name: d.name,
            color: d.color,
            description: d.description,
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        const notifId = sanitizeId(uuidv4());
        batch.set(doc(db, 'notifications', notifId), {
          recipientId: user.uid,
          title: 'مرحباً بك في حساب المدير التلقائي',
          message: 'تم تهيئة حساب المدير والأقسام الافتراضية. يمكنك الآن إضافة المستخدمين وتحديد صلاحيات رؤية الكروت والأقسام.',
          type: 'alert',
          read: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `managedUsers/${user.uid}`);
    }
  }

  // If regular user has signed in and has no managedUsers profile yet, claim invite if exists
  if (!profile && !isAdmin && email) {
    try {
      const inviteQ = query(
        collection(db, 'userInvites'),
        where('email', '==', email),
        limit(1)
      );
      const inviteSnap = await getDocs(inviteQ);
      if (!inviteSnap.empty) {
        const invDoc = inviteSnap.docs[0];
        const invData = invDoc.data();
        if (invData.active === true) {
          const claimedRole = (['manager', 'member', 'viewer'].includes(String(invData.role))
            ? invData.role
            : 'member') as UserRole;
          const rawInviteDepts = sanitizeIdList(invData.departmentIds, 30);
          const claimedDepts = extractCleanDepartmentIds(invData.departmentIds);
          const claimedPerms = parsePermissions(invData.permissions);
          const claimedBoardAccess = parseBoardAccess(invData.boardAccess, invData.departmentIds);

          await setDoc(doc(db, 'managedUsers', user.uid), {
            uid: user.uid,
            email,
            displayName: String(invData.displayName || displayName),
            role: claimedRole,
            departmentIds: rawInviteDepts,
            permissions: claimedPerms,
            active: true,
            inviteId: invDoc.id,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          try {
            await deleteDoc(invDoc.ref);
          } catch {
            // non-critical
          }

          profile = {
            uid: user.uid,
            email,
            displayName: String(invData.displayName || displayName),
            role: claimedRole,
            departmentIds: claimedDepts,
            permissions: claimedPerms,
            boardAccess: claimedBoardAccess,
            active: true,
            createdAt: new Date().toISOString(),
          };
        }
      } else {
        // No invite exists yet: register a pending inactive account so the admin sees this user in the accounts directory
        const pendingPerms: UserPermissions = {
          canCreateCards: false,
          canEditCards: false,
          canMoveCards: false,
          canDeleteCards: false,
        };
        try {
          await setDoc(doc(db, 'managedUsers', user.uid), {
            uid: user.uid,
            email,
            displayName,
            role: 'viewer',
            departmentIds: [],
            permissions: pendingPerms,
            active: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          profile = {
            uid: user.uid,
            email,
            displayName,
            role: 'viewer',
            departmentIds: [],
            permissions: pendingPerms,
            boardAccess: {},
            active: false,
            createdAt: new Date().toISOString(),
          };
        } catch {
          // Non-fatal: user remains on pending activation screen
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'userInvites');
    }
  }

  return {
    isAdmin: isAdmin || profile?.role === 'admin',
    profile,
  };
}

// ---- Subscriptions ----
export function subscribeDepartments(
  onData: (departments: DepartmentRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'departments';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: DepartmentRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || 'قسم'),
          color: String(data.color || 'blue'),
          description: typeof data.description === 'string' ? data.description : undefined,
          createdBy: String(data.createdBy || ''),
          createdAt: timestampToIso(data.createdAt),
        };
      });
      items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        else throw wrapped;
      }
    }
  );
}

export function subscribeManagedUsers(
  onData: (users: ManagedUserRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'managedUsers';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const users: ManagedUserRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          uid: d.id,
          email: String(data.email || ''),
          displayName: String(data.displayName || 'مستخدم'),
          role: (['admin', 'manager', 'member', 'viewer'].includes(String(data.role))
            ? data.role
            : 'member') as UserRole,
          departmentIds: extractCleanDepartmentIds(data.departmentIds),
          permissions: parsePermissions(data.permissions),
          boardAccess: parseBoardAccess(data.boardAccess, data.departmentIds),
          active: Boolean(data.active),
          createdAt: timestampToIso(data.createdAt),
        };
      });
      users.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onData(users);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        else throw wrapped;
      }
    }
  );
}

export function subscribeUserInvites(
  onData: (invites: UserInviteRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'userInvites';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const invites: UserInviteRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          email: String(data.email || ''),
          displayName: String(data.displayName || 'مستخدم مدعو'),
          role: (['admin', 'manager', 'member', 'viewer'].includes(String(data.role))
            ? data.role
            : 'member') as UserRole,
          departmentIds: extractCleanDepartmentIds(data.departmentIds),
          permissions: parsePermissions(data.permissions),
          boardAccess: parseBoardAccess(data.boardAccess, data.departmentIds),
          active: Boolean(data.active),
          createdBy: String(data.createdBy || ''),
          createdAt: timestampToIso(data.createdAt),
        };
      });
      invites.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onData(invites);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        else throw wrapped;
      }
    }
  );
}

export function subscribeUserNotifications(
  uid: string,
  onData: (notifications: NotificationRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'notifications';
  const q = query(collection(db, path), where('recipientId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: NotificationRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          recipientId: String(data.recipientId || uid),
          title: String(data.title || 'تنبيه'),
          message: String(data.message || ''),
          type: (['info', 'permission', 'department', 'card', 'alert'].includes(String(data.type))
            ? data.type
            : 'info') as NotificationRecord['type'],
          read: Boolean(data.read),
          relatedBoardId: typeof data.relatedBoardId === 'string' ? data.relatedBoardId : undefined,
          relatedCardId: typeof data.relatedCardId === 'string' ? data.relatedCardId : undefined,
          createdAt: timestampToIso(data.createdAt),
        };
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        else throw wrapped;
      }
    }
  );
}

export interface FirestoreBoardRecord extends VisibilityConfig {
  id: string;
  title: string;
  boardKind: BoardKind;
  isFixed: boolean;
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

export function subscribeBoards(
  uid: string,
  isAdmin: boolean,
  onData: (boards: FirestoreBoardRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'boards';
  const q = isAdmin
    ? query(collection(db, path), limit(50))
    : query(collection(db, path), where('visibleTo', 'array-contains', uid), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const boards: FirestoreBoardRecord[] = [];
      for (const d of snapshot.docs) {
        const data = d.data() as Record<string, unknown>;
        const rawTitle = String(data.title || '').trim();
        if (rawTitle === DELETED_BOARD_TOMBSTONE_TITLE) {
          continue;
        }
        const vis = parseVisibility(data);
        const boardKind: BoardKind =
          d.id === FIXED_CLIENTS_BOARD_ID || data.boardKind === 'clients' ? 'clients' : 'standard';
        const isFixed = d.id === FIXED_CLIENTS_BOARD_ID || boardKind === 'clients';
        boards.push({
          id: d.id,
          title: rawTitle || (boardKind === 'clients' ? 'العملاء' : 'لوحة عمل'),
          boardKind,
          isFixed,
          columns: Array.isArray(data.columns)
            ? data.columns.map((c) => parseColumnMeta((c || {}) as Record<string, unknown>))
            : [],
          ...vis,
          createdAt: timestampToIso(data.createdAt),
        });
      }
      boards.sort((a, b) => {
        const aClients = isClientsBoard(a) ? 0 : 1;
        const bClients = isClientsBoard(b) ? 0 : 1;
        if (aClients !== bClients) return aClients - bClients;
        return a.createdAt.localeCompare(b.createdAt);
      });
      onData(boards);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        else throw wrapped;
      }
    }
  );
}

export function subscribeBoardCards(
  uid: string,
  isAdmin: boolean,
  boardId: string,
  onData: (cards: FirestoreCardRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `boards/${boardId}/cards`;
  const q = isAdmin
    ? query(collection(db, 'boards', boardId, 'cards'), limit(200))
    : query(collection(db, 'boards', boardId, 'cards'), where('visibleTo', 'array-contains', uid), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const records: FirestoreCardRecord[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const remoteImg = typeof data.imageUrl === 'string' ? data.imageUrl : undefined;
        const localImg = !remoteImg ? getLocalCardCover(d.id) : undefined;
        const vis = parseVisibility(data);

        const card: CardModel = {
          id: d.id,
          title: String(data.title || 'مهمة'),
          syncId: typeof data.syncId === 'string' && data.syncId ? data.syncId : d.id,
          clientCode: typeof data.clientCode === 'string' && data.clientCode ? data.clientCode : undefined,
          clientPhone: typeof data.clientPhone === 'string' && data.clientPhone ? data.clientPhone : undefined,
          description: typeof data.description === 'string' ? data.description : undefined,
          imageUrl: remoteImg || localImg,
          dueDate: typeof data.dueDate === 'string' ? data.dueDate : undefined,
          priority:
            data.priority === 'low' || data.priority === 'medium' || data.priority === 'high'
              ? data.priority
              : undefined,
          checklist: Array.isArray(data.checklist) ? (data.checklist as ChecklistItem[]) : [],
          subCards: Array.isArray(data.subCards) ? (data.subCards as CardModel[]) : [],
          completed: Boolean(data.completed),
          ...vis,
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
        if (onError) onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        else throw wrapped;
      }
    }
  );
}

// ---- Admin Mutations: Departments ----
export async function createDepartmentInFirestore(
  adminUid: string,
  name: string,
  color: string,
  description?: string
): Promise<string> {
  const deptId = sanitizeId(`dept-${uuidv4().slice(0, 8)}`);
  const path = `departments/${deptId}`;
  const payload: Record<string, unknown> = {
    name: clampString(name || 'قسم جديد', 100) || 'قسم جديد',
    color: clampString(color || 'blue', 30) || 'blue',
    createdBy: adminUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (description?.trim()) {
    payload.description = clampString(description, 500);
  }
  try {
    await setDoc(doc(db, 'departments', deptId), payload);
    return deptId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDepartmentInFirestore(
  deptId: string,
  updates: { name?: string; color?: string; description?: string }
): Promise<void> {
  const cleanId = sanitizeId(deptId);
  const path = `departments/${cleanId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) {
    payload.name = clampString(updates.name || 'قسم', 100) || 'قسم';
  }
  if (updates.color !== undefined) {
    payload.color = clampString(updates.color || 'blue', 30) || 'blue';
  }
  if ('description' in updates) {
    payload.description = updates.description?.trim()
      ? clampString(updates.description, 500)
      : deleteField();
  }
  try {
    await updateDoc(doc(db, 'departments', cleanId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDepartmentFromFirestore(deptId: string): Promise<void> {
  const cleanId = sanitizeId(deptId);
  const path = `departments/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'departments', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---- Admin Mutations: Users & Invites ----
export interface AdminCreateUserResult {
  status: 'created' | 'invite_only_email_disabled' | 'already_exists_invited';
  uid?: string;
  inviteId?: string;
  message?: string;
}

export async function adminCreateUserInSystem(
  adminUid: string,
  input: {
    displayName: string;
    email: string;
    password: string;
    role: UserRole;
    departmentIds: string[];
    permissions: UserPermissions;
    boardAccess?: Record<string, BoardAccessType>;
  }
): Promise<AdminCreateUserResult> {
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanName = clampString(input.displayName || cleanEmail.split('@')[0] || 'مستخدم', 120) || 'مستخدم';
  const cleanDepts = extractCleanDepartmentIds(input.departmentIds);
  const cleanPerms = parsePermissions(input.permissions);
  const cleanBoardAccess = parseBoardAccess(input.boardAccess);
  const encodedDepts = encodeBoardAccessInDepartments(cleanDepts, cleanBoardAccess);

  try {
    const secondaryAuth = getSecondaryAuth();
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, input.password);
    try {
      await updateProfile(cred.user, { displayName: cleanName });
    } catch {
      // ignore display name update errors
    }
    const newUid = cred.user.uid;
    await firebaseSignOut(secondaryAuth);

    await setDoc(doc(db, 'managedUsers', newUid), {
      uid: newUid,
      email: cleanEmail,
      displayName: cleanName,
      role: input.role,
      departmentIds: encodedDepts,
      permissions: cleanPerms,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.role === 'admin') {
      await setDoc(doc(db, 'admins', newUid), {
        uid: newUid,
        email: cleanEmail,
        displayName: cleanName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await sendNotificationInFirestore(newUid, {
      title: 'تم إنشاء حسابك في TaskFlow',
      message: `أضافك المدير بصلاحية (${input.role === 'admin' ? 'مدير' : input.role === 'manager' ? 'مشرف' : input.role === 'member' ? 'عضو' : 'مشاهد'}).`,
      type: 'permission',
    });

    return { status: 'created', uid: newUid };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed' || code === 'auth/email-already-in-use') {
      const inviteId = sanitizeId(`inv-${cleanEmail.replace(/[^a-z0-9]/g, '-').slice(0, 60)}`);
      const inviteRole: UserRole = input.role === 'admin' ? 'manager' : input.role;
      await setDoc(doc(db, 'userInvites', inviteId), {
        email: cleanEmail,
        displayName: cleanName,
        role: inviteRole,
        departmentIds: encodedDepts,
        permissions: cleanPerms,
        active: true,
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        status: code === 'auth/operation-not-allowed' ? 'invite_only_email_disabled' : 'already_exists_invited',
        inviteId,
        message:
          code === 'auth/operation-not-allowed'
            ? 'تم حفظ صلاحيات المستخدم كدعوة جاهزة للدخول عبر Google، ولتفعيل إنشاء الحسابات بالباسوورد يرجى تفعيل Email/Password من إعدادات Firebase Authentication.'
            : 'هذا البريد مسجل مسبقاً في Firebase Auth؛ تم حفظ الصلاحيات والأقسام كدعوة تُطبّق فور تسجيل دخوله.',
      };
    }
    throw err;
  }
}

export async function adminUpdateManagedUser(
  uid: string,
  updates: {
    displayName?: string;
    role?: UserRole;
    departmentIds?: string[];
    permissions?: UserPermissions;
    boardAccess?: Record<string, BoardAccessType>;
    active?: boolean;
  },
  userEmail?: string
): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const path = `managedUsers/${cleanUid}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.displayName !== undefined) {
    payload.displayName = clampString(updates.displayName || 'مستخدم', 120) || 'مستخدم';
  }
  if (updates.role !== undefined) {
    payload.role = updates.role;
  }
  if (updates.departmentIds !== undefined || updates.boardAccess !== undefined) {
    let baseDepts = updates.departmentIds;
    let baseBoardAccess = updates.boardAccess;
    if (baseDepts === undefined || baseBoardAccess === undefined) {
      try {
        const snap = await getDoc(doc(db, 'managedUsers', cleanUid));
        if (snap.exists()) {
          const data = snap.data();
          if (baseDepts === undefined) {
            baseDepts = extractCleanDepartmentIds(data.departmentIds);
          }
          if (baseBoardAccess === undefined) {
            baseBoardAccess = parseBoardAccess(data.boardAccess, data.departmentIds);
          }
        }
      } catch {
        // use provided fields
      }
    }
    payload.departmentIds = encodeBoardAccessInDepartments(
      baseDepts || [],
      parseBoardAccess(baseBoardAccess)
    );
  }
  if (updates.permissions !== undefined) {
    payload.permissions = parsePermissions(updates.permissions);
  }
  if (updates.active !== undefined) {
    payload.active = Boolean(updates.active);
  }

  try {
    await updateDoc(doc(db, 'managedUsers', cleanUid), payload);
    if (updates.role !== undefined) {
      if (updates.role === 'admin') {
        const adminRef = doc(db, 'admins', cleanUid);
        const existingAdminSnap = await getDoc(adminRef);
        if (existingAdminSnap.exists()) {
          await updateDoc(adminRef, {
            email: (userEmail || existingAdminSnap.data()?.email || 'admin@taskflow.local').slice(0, 254),
            displayName: clampString(updates.displayName || existingAdminSnap.data()?.displayName || 'مدير', 120) || 'مدير',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(adminRef, {
            uid: cleanUid,
            email: (userEmail || 'admin@taskflow.local').slice(0, 254),
            displayName: clampString(updates.displayName || 'مدير', 120) || 'مدير',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        try {
          await deleteDoc(doc(db, 'admins', cleanUid));
        } catch {
          // ignore if not present
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteManagedUser(uid: string): Promise<void> {
  const cleanUid = sanitizeId(uid);
  try {
    await deleteDoc(doc(db, 'managedUsers', cleanUid));
    try {
      await deleteDoc(doc(db, 'admins', cleanUid));
    } catch {
      // ignore
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `managedUsers/${cleanUid}`);
  }
}

export async function adminDeleteInvite(inviteId: string): Promise<void> {
  const cleanId = sanitizeId(inviteId);
  try {
    await deleteDoc(doc(db, 'userInvites', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `userInvites/${cleanId}`);
  }
}

// ---- Notifications Mutations ----
export async function sendNotificationInFirestore(
  recipientId: string,
  input: {
    title: string;
    message: string;
    type?: NotificationRecord['type'];
    relatedBoardId?: string;
    relatedCardId?: string;
  }
): Promise<void> {
  const notifId = sanitizeId(uuidv4());
  const path = `notifications/${notifId}`;
  const payload: Record<string, unknown> = {
    recipientId: sanitizeId(recipientId),
    title: clampString(input.title || 'تنبيه جديد', 160) || 'تنبيه جديد',
    message: clampString(input.message || 'تحديث في مساحة العمل', 1000) || 'تحديث في مساحة العمل',
    type: input.type || 'info',
    read: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.relatedBoardId) payload.relatedBoardId = sanitizeId(input.relatedBoardId);
  if (input.relatedCardId) payload.relatedCardId = sanitizeId(input.relatedCardId);
  try {
    await setDoc(doc(db, 'notifications', notifId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function broadcastNotificationToUsers(
  recipientIds: string[],
  input: { title: string; message: string; type?: NotificationRecord['type'] }
): Promise<void> {
  const uniqueIds = sanitizeIdList(recipientIds, 100);
  if (uniqueIds.length === 0) return;
  const batch = writeBatch(db);
  uniqueIds.forEach((uid) => {
    const notifId = sanitizeId(uuidv4());
    batch.set(doc(db, 'notifications', notifId), {
      recipientId: uid,
      title: clampString(input.title || 'تنبيه من المدير', 160) || 'تنبيه من المدير',
      message: clampString(input.message || 'إشعار إداري', 1000) || 'إشعار إداري',
      type: input.type || 'alert',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'notifications');
  }
}

export async function markNotificationReadInFirestore(notificationId: string): Promise<void> {
  const cleanId = sanitizeId(notificationId);
  try {
    await updateDoc(doc(db, 'notifications', cleanId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${cleanId}`);
  }
}

export async function markAllNotificationsReadInFirestore(notificationIds: string[]): Promise<void> {
  if (notificationIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    notificationIds.slice(0, 100).forEach((id) => {
      batch.update(doc(db, 'notifications', sanitizeId(id)), {
        read: true,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

// ---- Visibility Sync Across Workspace ----
export async function syncWorkspaceVisibility(
  allUsers: ManagedUserRecord[],
  boards: FirestoreBoardRecord[]
): Promise<void> {
  try {
    for (const board of boards) {
      const boardVis: VisibilityConfig = {
        visibilityMode: board.visibilityMode,
        allowedDepartmentIds: board.allowedDepartmentIds,
        deniedDepartmentIds: board.deniedDepartmentIds,
        allowedUserIds: board.allowedUserIds,
        deniedUserIds: board.deniedUserIds,
      };
      const boardVisibleTo = computeBoardVisibleTo(boardVis, allUsers, undefined, board.id);
      await updateDoc(doc(db, 'boards', sanitizeId(board.id)), {
        visibilityMode: board.visibilityMode,
        allowedDepartmentIds: board.allowedDepartmentIds,
        deniedDepartmentIds: board.deniedDepartmentIds,
        allowedUserIds: board.allowedUserIds,
        deniedUserIds: board.deniedUserIds,
        visibleTo: boardVisibleTo,
        updatedAt: serverTimestamp(),
      });

      const cardsSnap = await getDocs(
        query(collection(db, 'boards', sanitizeId(board.id), 'cards'), limit(200))
      );
      if (!cardsSnap.empty) {
        const batch = writeBatch(db);
        cardsSnap.docs.forEach((d) => {
          const data = d.data() as Record<string, unknown>;
          const cardVis = parseVisibility(data);
          const col = board.columns.find((c) => c.id === String(data.columnId || ''));
          const visibleTo = computeCardVisibleTo(boardVis, col, cardVis, allUsers, undefined, board.id);
          batch.update(d.ref, {
            visibilityMode: cardVis.visibilityMode,
            allowedDepartmentIds: cardVis.allowedDepartmentIds,
            deniedDepartmentIds: cardVis.deniedDepartmentIds,
            allowedUserIds: cardVis.allowedUserIds,
            deniedUserIds: cardVis.deniedUserIds,
            visibleTo,
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'boards');
  }
}

// ---- Board Mutations ----
export async function ensureFixedClientsBoardInFirestore(
  allUsers: ManagedUserRecord[] = []
): Promise<void> {
  const path = `boards/${FIXED_CLIENTS_BOARD_ID}`;
  try {
    // 1. Ensure Sales department exists so sales members can be assigned
    const salesDeptRef = doc(db, 'departments', 'dept-sales');
    const salesSnap = await getDoc(salesDeptRef);
    if (!salesSnap.exists()) {
      await setDoc(salesDeptRef, {
        name: 'المبيعات',
        color: 'amber',
        description: 'فريق المبيعات وإدارة العملاء',
        createdBy: auth.currentUser?.uid || 'admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 2. Ensure Clients board exists and is restricted to Admin and Sales
    const boardRef = doc(db, 'boards', FIXED_CLIENTS_BOARD_ID);
    const snap = await getDoc(boardRef);
    const clientsVis: VisibilityConfig = {
      visibilityMode: 'restricted',
      allowedDepartmentIds: ['dept-sales'],
      deniedDepartmentIds: [],
      allowedUserIds: [],
      deniedUserIds: [],
    };
    const visibleTo = computeBoardVisibleTo(clientsVis, allUsers, auth.currentUser?.uid, FIXED_CLIENTS_BOARD_ID);

    if (!snap.exists()) {
      const defaultColumns: ColumnMeta[] = [
        { id: 'clients-col-new', title: 'عملاء جدد', ...clientsVis },
        { id: 'clients-col-followup', title: 'قيد المتابعة', ...clientsVis },
        { id: 'clients-col-approved', title: 'عملاء معتمدون', ...clientsVis },
      ].map((c) => parseColumnMeta(c as unknown as Record<string, unknown>));

      await setDoc(boardRef, {
        title: 'العملاء',
        boardKind: 'clients',
        isFixed: true,
        columns: defaultColumns.map(sanitizeColumnMeta),
        visibilityMode: 'restricted',
        allowedDepartmentIds: ['dept-sales'],
        deniedDepartmentIds: [],
        allowedUserIds: [],
        deniedUserIds: [],
        visibleTo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      // Keep it strictly restricted to Sales and Admin
      await updateDoc(boardRef, {
        visibilityMode: 'restricted',
        allowedDepartmentIds: ['dept-sales'],
        visibleTo,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function deleteAllBoardCardsInFirestore(boardId: string): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const cardsSnap = await getDocs(
    query(collection(db, 'boards', cleanBoardId, 'cards'), limit(200))
  );
  if (!cardsSnap.empty) {
    const cardsBatch = writeBatch(db);
    cardsSnap.docs.forEach((c) => {
      setLocalCardCover(c.id, undefined);
      cardsBatch.delete(c.ref);
    });
    await cardsBatch.commit();
  }
}

async function tombstoneBoardDocumentInFirestore(boardId: string): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const boardRef = doc(db, 'boards', cleanBoardId);
  const snap = await getDoc(boardRef);
  if (snap.exists()) {
    await updateDoc(boardRef, {
      title: DELETED_BOARD_TOMBSTONE_TITLE,
      columns: [],
      visibilityMode: 'restricted',
      allowedDepartmentIds: [],
      deniedDepartmentIds: [],
      allowedUserIds: [],
      deniedUserIds: [],
      visibleTo: [],
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(boardRef, {
      title: DELETED_BOARD_TOMBSTONE_TITLE,
      columns: [],
      visibilityMode: 'restricted',
      allowedDepartmentIds: [],
      deniedDepartmentIds: [],
      allowedUserIds: [],
      deniedUserIds: [],
      visibleTo: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

async function removeSingleBoardFromFirestore(boardId: string): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  await deleteAllBoardCardsInFirestore(cleanBoardId);

  const isLegacySeeded = (LEGACY_SEEDED_BOARD_IDS as readonly string[]).includes(cleanBoardId);
  if (isLegacySeeded) {
    await tombstoneBoardDocumentInFirestore(cleanBoardId);
    return;
  }

  try {
    await deleteDoc(doc(db, 'boards', cleanBoardId));
  } catch {
    await tombstoneBoardDocumentInFirestore(cleanBoardId);
  }
}

/**
 * Wipes all boards from Firestore except the Clients board (and deletes their cards).
 * The Clients board remains and is restricted to Admin and Sales.
 */
export async function purgeAllBoardsExceptClients(
  allUsers: ManagedUserRecord[] = []
): Promise<string[]> {
  const path = 'boards';
  try {
    const boardsSnap = await getDocs(collection(db, 'boards'));
    const deletedBoardIds: string[] = [];
    const seenLegacyIds = new Set<string>();

    for (const bDoc of boardsSnap.docs) {
      const data = bDoc.data();
      if ((LEGACY_SEEDED_BOARD_IDS as readonly string[]).includes(bDoc.id)) {
        seenLegacyIds.add(bDoc.id);
      }
      if (
        bDoc.id !== FIXED_CLIENTS_BOARD_ID &&
        data?.boardKind !== 'clients' &&
        String(data?.title || '').trim() !== DELETED_BOARD_TOMBSTONE_TITLE
      ) {
        try {
          await removeSingleBoardFromFirestore(bDoc.id);
          deletedBoardIds.push(bDoc.id);
        } catch (err) {
          console.error('Failed to remove board:', bDoc.id, err);
        }
      }
    }

    // Ensure all 4 legacy seeded board IDs exist as tombstones so background tabs never re-seed them
    for (const legacyId of LEGACY_SEEDED_BOARD_IDS) {
      if (!seenLegacyIds.has(legacyId)) {
        try {
          await tombstoneBoardDocumentInFirestore(legacyId);
        } catch {
          // ignore
        }
      }
    }

    // Ensure Clients board is configured cleanly
    await ensureFixedClientsBoardInFirestore(allUsers);
    return deletedBoardIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    return [];
  }
}

/**
 * Wipes ALL boards from Firestore completely (including the Clients board) and deletes all their cards.
 * Also clears any legacy local storage boards so the user starts with a completely clean slate.
 */
export async function purgeAllWorkspaceBoards(
  _allUsers: ManagedUserRecord[] = []
): Promise<string[]> {
  const path = 'boards';
  try {
    const boardsSnap = await getDocs(collection(db, 'boards'));
    const deletedBoardIds: string[] = [];

    for (const bDoc of boardsSnap.docs) {
      if (String(bDoc.data()?.title || '').trim() === DELETED_BOARD_TOMBSTONE_TITLE) {
        continue;
      }
      try {
        await removeSingleBoardFromFirestore(bDoc.id);
        deletedBoardIds.push(bDoc.id);
      } catch (err) {
        console.error('Failed to remove board:', bDoc.id, err);
      }
    }

    try {
      localStorage.removeItem('trello-boards');
      localStorage.setItem('taskflow-migrated-workspace', 'dismissed');
    } catch {
      // ignore
    }

    return deletedBoardIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    return [];
  }
}

export async function createBoardInFirestore(
  boardId: string,
  title: string,
  columns: ColumnMeta[],
  allUsers: ManagedUserRecord[] = [],
  visibility: VisibilityConfig = EMPTY_VISIBILITY
): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const path = `boards/${cleanBoardId}`;
  const cleanColumns = columns.slice(0, BLUEPRINT_LIMITS.COLUMNS_MAX).map(sanitizeColumnMeta);
  const visibleTo = computeBoardVisibleTo(visibility, allUsers, auth.currentUser?.uid, cleanBoardId);
  try {
    await setDoc(doc(db, 'boards', cleanBoardId), {
      title: clampString(title || 'لوحة جديدة', BLUEPRINT_LIMITS.BOARD_TITLE_MAX) || 'لوحة جديدة',
      columns: cleanColumns,
      visibilityMode: visibility.visibilityMode,
      allowedDepartmentIds: sanitizeIdList(visibility.allowedDepartmentIds, 30),
      deniedDepartmentIds: sanitizeIdList(visibility.deniedDepartmentIds, 30),
      allowedUserIds: sanitizeIdList(visibility.allowedUserIds, 200),
      deniedUserIds: sanitizeIdList(visibility.deniedUserIds, 200),
      visibleTo,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBoardMetaInFirestore(
  boardId: string,
  updates: {
    title?: string;
    columns?: ColumnMeta[];
    visibility?: VisibilityConfig;
  },
  allUsers?: ManagedUserRecord[],
  currentBoard?: FirestoreBoardRecord
): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const path = `boards/${cleanBoardId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.title !== undefined && cleanBoardId !== FIXED_CLIENTS_BOARD_ID) {
    payload.title = clampString(updates.title || 'لوحة عمل', BLUEPRINT_LIMITS.BOARD_TITLE_MAX) || 'لوحة عمل';
  }
  if (updates.columns !== undefined) {
    payload.columns = updates.columns.slice(0, BLUEPRINT_LIMITS.COLUMNS_MAX).map(sanitizeColumnMeta);
  }
  if (updates.visibility) {
    payload.visibilityMode = updates.visibility.visibilityMode;
    payload.allowedDepartmentIds = sanitizeIdList(updates.visibility.allowedDepartmentIds, 30);
    payload.deniedDepartmentIds = sanitizeIdList(updates.visibility.deniedDepartmentIds, 30);
    payload.allowedUserIds = sanitizeIdList(updates.visibility.allowedUserIds, 200);
    payload.deniedUserIds = sanitizeIdList(updates.visibility.deniedUserIds, 200);
    if (allUsers) {
      payload.visibleTo = computeBoardVisibleTo(updates.visibility, allUsers, auth.currentUser?.uid, cleanBoardId);
    }
  }
  try {
    await updateDoc(doc(db, 'boards', cleanBoardId), payload);

    // If columns or board visibility changed, refresh cards' visibleTo on this board
    if (allUsers && currentBoard && (updates.visibility || updates.columns)) {
      const mergedBoard: FirestoreBoardRecord = {
        ...currentBoard,
        columns: updates.columns ?? currentBoard.columns,
        ...(updates.visibility ?? {}),
      };
      await syncWorkspaceVisibility(allUsers, [mergedBoard]);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBoardFromFirestore(boardId: string): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const path = `boards/${cleanBoardId}`;
  try {
    await removeSingleBoardFromFirestore(cleanBoardId);
    for (const legacyId of LEGACY_SEEDED_BOARD_IDS) {
      if (legacyId === cleanBoardId) continue;
      try {
        const snap = await getDoc(doc(db, 'boards', legacyId));
        if (!snap.exists()) {
          await tombstoneBoardDocumentInFirestore(legacyId);
        }
      } catch {
        // non-critical
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---- Card Mutations ----
function buildCardCreatePayload(
  boardId: string,
  columnId: string,
  order: number,
  card: CardModel,
  visibleTo: string[]
): Record<string, unknown> {
  const cleanCardId = sanitizeId(card.id);
  const payload: Record<string, unknown> = {
    boardId: sanitizeId(boardId),
    columnId: sanitizeId(columnId),
    order: Math.max(0, Math.min(BLUEPRINT_LIMITS.ORDER_MAX, Math.round(order))),
    title: clampString(card.title || 'مهمة', BLUEPRINT_LIMITS.CARD_TITLE_MAX) || 'مهمة',
    checklist: sanitizeChecklist(card.checklist),
    subCards: sanitizeSubCards(card.subCards),
    completed: Boolean(card.completed),
    visibilityMode: card.visibilityMode === 'restricted' ? 'restricted' : 'system',
    allowedDepartmentIds: sanitizeIdList(card.allowedDepartmentIds, 30),
    deniedDepartmentIds: sanitizeIdList(card.deniedDepartmentIds, 30),
    allowedUserIds: sanitizeIdList(card.allowedUserIds, 200),
    deniedUserIds: sanitizeIdList(card.deniedUserIds, 200),
    visibleTo: sanitizeIdList(visibleTo, 200),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const cleanCode = sanitizeClientCode(card.clientCode);
  if (cleanCode) {
    payload.clientCode = cleanCode;
  }
  if (card.clientPhone && card.clientPhone.trim()) {
    payload.clientPhone = clampString(card.clientPhone, BLUEPRINT_LIMITS.CLIENT_PHONE_MAX);
  }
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
  boardId: string,
  columnId: string,
  order: number,
  card: CardModel,
  visibleTo: string[]
): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const cleanCardId = sanitizeId(card.id);
  const path = `boards/${cleanBoardId}/cards/${cleanCardId}`;
  try {
    await setDoc(
      doc(db, 'boards', cleanBoardId, 'cards', cleanCardId),
      buildCardCreatePayload(cleanBoardId, columnId, order, card, visibleTo)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Creates a card across multiple boards (e.g. Sales, Designers) using the exact same shared cardId
 * so sibling cards are linked across boards without requiring extra top-level schema fields.
 */
export async function createCardWithMultiBoardSync(
  targetBoardIds: string[],
  initialCard: CardModel,
  allBoards: FirestoreBoardRecord[],
  allUsers: ManagedUserRecord[],
  primaryColumnId?: string
): Promise<{ syncId: string; createdCardIds: Record<string, string> }> {
  const sharedCardId = sanitizeId(initialCard.id);
  const syncId = sharedCardId;
  const effectiveBoards = targetBoardIds.length > 0 ? targetBoardIds : [allBoards[0]?.id || FIXED_CLIENTS_BOARD_ID];
  const createdCardIds: Record<string, string> = {};

  for (let idx = 0; idx < effectiveBoards.length; idx++) {
    const bId = sanitizeId(effectiveBoards[idx]);
    const targetBoard = allBoards.find((b) => b.id === bId);
    if (!targetBoard || targetBoard.columns.length === 0) continue;

    let chosenCol = targetBoard.columns.find((c) => c.id === primaryColumnId);
    if (!chosenCol) {
      chosenCol = targetBoard.columns[0];
    }

    createdCardIds[bId] = sharedCardId;

    const boardVis: VisibilityConfig = {
      visibilityMode: targetBoard.visibilityMode,
      allowedDepartmentIds: targetBoard.allowedDepartmentIds,
      deniedDepartmentIds: targetBoard.deniedDepartmentIds,
      allowedUserIds: targetBoard.allowedUserIds,
      deniedUserIds: targetBoard.deniedUserIds,
    };
    const cardVis: VisibilityConfig = {
      visibilityMode: initialCard.visibilityMode || 'system',
      allowedDepartmentIds: initialCard.allowedDepartmentIds || [],
      deniedDepartmentIds: initialCard.deniedDepartmentIds || [],
      allowedUserIds: initialCard.allowedUserIds || [],
      deniedUserIds: initialCard.deniedUserIds || [],
    };
    const visibleTo = computeCardVisibleTo(boardVis, chosenCol, cardVis, allUsers, auth.currentUser?.uid, bId);

    const cardCopy: CardModel = {
      ...initialCard,
      id: sharedCardId,
    };

    try {
      await setDoc(
        doc(db, 'boards', bId, 'cards', sharedCardId),
        buildCardCreatePayload(bId, chosenCol.id, 999, cardCopy, visibleTo)
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `boards/${bId}/cards/${sharedCardId}`);
    }
  }

  return { syncId, createdCardIds };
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
  if ('clientPhone' in updates) {
    payload.clientPhone =
      updates.clientPhone && updates.clientPhone.trim()
        ? clampString(updates.clientPhone, BLUEPRINT_LIMITS.CLIENT_PHONE_MAX)
        : deleteField();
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

/**
 * Updates a card AND synchronizes its changes across all boards where sibling cards exist
 * (cards that share the same cardId, syncId, OR the exact same title).
 */
export async function updateCardAndSyncSiblingsInFirestore(
  boardId: string,
  cardId: string,
  updates: Partial<CardModel>,
  currentCard: CardModel,
  allBoards: FirestoreBoardRecord[]
): Promise<void> {
  const cleanCardId = sanitizeId(cardId);
  const cleanCurrentTitle = (currentCard.title || '').trim().toLowerCase();
  const cleanNewTitle = updates.title !== undefined ? updates.title.trim().toLowerCase() : cleanCurrentTitle;
  const targetSyncId = updates.syncId || currentCard.syncId || cleanCardId;

  // 1. Update the primary card directly
  await updateCardInFirestore(boardId, cardId, updates);

  // 2. Scan and update all sibling cards across all accessible boards
  for (const board of allBoards) {
    try {
      const cardsSnap = await getDocs(
        query(collection(db, 'boards', board.id, 'cards'), limit(200))
      );
      const batch = writeBatch(db);
      let batchCount = 0;

      cardsSnap.docs.forEach((d) => {
        // Do not re-update the primary card in the same batch
        if (board.id === boardId && d.id === cleanCardId) return;

        const data = d.data();
        const cardTitle = String(data.title || '').trim().toLowerCase();
        const cardSyncId = typeof data.syncId === 'string' ? data.syncId : d.id;

        const matchesIdOrSyncId =
          d.id === cleanCardId || Boolean(targetSyncId && cardSyncId && cardSyncId === targetSyncId);
        const matchesTitle = Boolean(
          cleanCurrentTitle &&
          (cardTitle === cleanCurrentTitle || (cleanNewTitle && cardTitle === cleanNewTitle))
        );

        if (matchesIdOrSyncId || matchesTitle) {
          const siblingPayload: Record<string, unknown> = {
            updatedAt: serverTimestamp(),
          };

          if ('title' in updates && updates.title !== undefined) {
            siblingPayload.title = clampString(updates.title || 'مهمة', BLUEPRINT_LIMITS.CARD_TITLE_MAX) || 'مهمة';
          }
          if ('clientPhone' in updates) {
            siblingPayload.clientPhone =
              updates.clientPhone && updates.clientPhone.trim()
                ? clampString(updates.clientPhone, BLUEPRINT_LIMITS.CLIENT_PHONE_MAX)
                : deleteField();
          }
          if ('description' in updates) {
            siblingPayload.description =
              updates.description && updates.description.trim()
                ? clampString(updates.description, BLUEPRINT_LIMITS.CARD_DESCRIPTION_MAX)
                : deleteField();
          }
          if ('imageUrl' in updates) {
            if (!updates.imageUrl) {
              setLocalCardCover(d.id, undefined);
              siblingPayload.imageUrl = deleteField();
            } else if (isSafeHttpUrl(updates.imageUrl)) {
              setLocalCardCover(d.id, undefined);
              siblingPayload.imageUrl = updates.imageUrl;
            } else if (updates.imageUrl.startsWith('data:image/')) {
              setLocalCardCover(d.id, updates.imageUrl);
              siblingPayload.imageUrl = deleteField();
            }
          }
          if ('dueDate' in updates) {
            siblingPayload.dueDate = updates.dueDate
              ? updates.dueDate.slice(0, BLUEPRINT_LIMITS.DUE_DATE_MAX)
              : deleteField();
          }
          if ('priority' in updates) {
            siblingPayload.priority =
              updates.priority && ['low', 'medium', 'high'].includes(updates.priority)
                ? updates.priority
                : deleteField();
          }
          if ('checklist' in updates) {
            siblingPayload.checklist = sanitizeChecklist(updates.checklist);
          }
          if ('subCards' in updates) {
            siblingPayload.subCards = sanitizeSubCards(updates.subCards);
          }
          if ('completed' in updates) {
            siblingPayload.completed = Boolean(updates.completed);
          }

          batch.update(d.ref, siblingPayload);
          batchCount++;
        }
      });

      if (batchCount > 0) {
        await batch.commit();
      }
    } catch {
      // Non-critical if board cannot be read
    }
  }
}

/**
 * Ensures a card exists in all targetBoardIds (creating replicas if missing, or removing if unselected).
 */
export async function syncCardToBoards(
  currentCard: CardModel,
  currentBoardId: string,
  desiredBoardIds: string[],
  allBoards: FirestoreBoardRecord[],
  allUsers: ManagedUserRecord[]
): Promise<string> {
  const sharedCardId = sanitizeId(currentCard.id);
  const syncId = currentCard.syncId || sharedCardId;
  const currentTitle = (currentCard.title || '').trim().toLowerCase();

  for (const board of allBoards) {
    const shouldBeInBoard = desiredBoardIds.includes(board.id);

    try {
      const cardsSnap = await getDocs(
        query(collection(db, 'boards', board.id, 'cards'), limit(200))
      );
      const matchingDocs = cardsSnap.docs.filter((d) => {
        const data = d.data();
        const dSync = typeof data.syncId === 'string' ? data.syncId : d.id;
        const dTitle = String(data.title || '').trim().toLowerCase();
        return (
          d.id === sharedCardId ||
          Boolean(syncId && dSync === syncId) ||
          Boolean(currentTitle && dTitle === currentTitle)
        );
      });

      if (shouldBeInBoard) {
        if (matchingDocs.length === 0 && board.columns.length > 0) {
          const chosenCol = board.columns[0];
          const boardVis: VisibilityConfig = {
            visibilityMode: board.visibilityMode,
            allowedDepartmentIds: board.allowedDepartmentIds,
            deniedDepartmentIds: board.deniedDepartmentIds,
            allowedUserIds: board.allowedUserIds,
            deniedUserIds: board.deniedUserIds,
          };
          const cardVis: VisibilityConfig = {
            visibilityMode: currentCard.visibilityMode || 'system',
            allowedDepartmentIds: currentCard.allowedDepartmentIds || [],
            deniedDepartmentIds: currentCard.deniedDepartmentIds || [],
            allowedUserIds: currentCard.allowedUserIds || [],
            deniedUserIds: currentCard.deniedUserIds || [],
          };
          const visibleTo = computeCardVisibleTo(boardVis, chosenCol, cardVis, allUsers, auth.currentUser?.uid, board.id);
          const replicaCard: CardModel = {
            ...currentCard,
            id: sharedCardId,
          };
          await setDoc(
            doc(db, 'boards', board.id, 'cards', sharedCardId),
            buildCardCreatePayload(board.id, chosenCol.id, 999, replicaCard, visibleTo)
          );
        }
      } else {
        if (board.id !== currentBoardId && matchingDocs.length > 0) {
          for (const mDoc of matchingDocs) {
            await deleteDoc(mDoc.ref);
          }
        }
      }
    } catch {
      // Non-critical
    }
  }

  return syncId;
}

export async function updateCardVisibilityInFirestore(
  boardId: string,
  cardId: string,
  visibility: VisibilityConfig,
  visibleTo: string[]
): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const cleanCardId = sanitizeId(cardId);
  const path = `boards/${cleanBoardId}/cards/${cleanCardId}`;
  try {
    await updateDoc(doc(db, 'boards', cleanBoardId, 'cards', cleanCardId), {
      visibilityMode: visibility.visibilityMode,
      allowedDepartmentIds: sanitizeIdList(visibility.allowedDepartmentIds, 30),
      deniedDepartmentIds: sanitizeIdList(visibility.deniedDepartmentIds, 30),
      allowedUserIds: sanitizeIdList(visibility.allowedUserIds, 200),
      deniedUserIds: sanitizeIdList(visibility.deniedUserIds, 200),
      visibleTo: sanitizeIdList(visibleTo, 200),
      updatedAt: serverTimestamp(),
    });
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
  sourceBoardId: string,
  targetBoardId: string,
  targetColumnId: string,
  targetOrder: number,
  card: CardModel,
  visibleTo: string[]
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
      buildCardCreatePayload(cleanTargetBoardId, targetColumnId, targetOrder, card, visibleTo)
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getBoardCardsCount(
  uid: string,
  isAdmin: boolean,
  boardId: string
): Promise<number> {
  const cleanBoardId = sanitizeId(boardId);
  const path = `boards/${cleanBoardId}/cards`;
  try {
    const q = isAdmin
      ? query(collection(db, 'boards', cleanBoardId, 'cards'))
      : query(collection(db, 'boards', cleanBoardId, 'cards'), where('visibleTo', 'array-contains', uid));
    const snap = await getCountFromServer(q);
    return snap.data().count;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function importLocalBoardsToFirestore(
  boards: BoardModel[],
  allUsers: ManagedUserRecord[]
): Promise<void> {
  const path = 'boards';
  const targetBoards = boards.slice(0, 10);
  try {
    const boardBatch = writeBatch(db);
    targetBoards.forEach((board) => {
      const cleanBoardId = sanitizeId(board.id);
      const cleanColumns = board.columns.slice(0, BLUEPRINT_LIMITS.COLUMNS_MAX).map(sanitizeColumnMeta);
      const visibleTo = computeBoardVisibleTo(EMPTY_VISIBILITY, allUsers, auth.currentUser?.uid);
      boardBatch.set(doc(db, 'boards', cleanBoardId), {
        title: clampString(board.title || 'لوحة عمل', BLUEPRINT_LIMITS.BOARD_TITLE_MAX) || 'لوحة عمل',
        columns: cleanColumns,
        visibilityMode: 'system',
        allowedDepartmentIds: [],
        deniedDepartmentIds: [],
        allowedUserIds: [],
        deniedUserIds: [],
        visibleTo,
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
          const visibleTo = computeCardVisibleTo(EMPTY_VISIBILITY, col, EMPTY_VISIBILITY, allUsers, auth.currentUser?.uid);
          cardsBatch.set(
            doc(db, 'boards', cleanBoardId, 'cards', cleanCardId),
            buildCardCreatePayload(cleanBoardId, cleanColId, idx, card, visibleTo)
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
