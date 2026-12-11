import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  browserLocalPersistence,
  browserSessionPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  updateProfile,
  updatePassword,
  signOut as firebaseSignOut,
  type Auth,
  type PopupRedirectResolver,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  setLogLevel,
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

const ACTIVE_AUTH_CREDS_KEY = 'taskflow-active-auth-creds';

function saveSessionAuthCreds(email: string, password: string): void {
  try {
    localStorage.setItem(
      ACTIVE_AUTH_CREDS_KEY,
      JSON.stringify({ email: email.trim().toLowerCase(), password })
    );
  } catch {
    // ignore storage errors
  }
}

function clearSessionAuthCreds(): void {
  try {
    localStorage.removeItem(ACTIVE_AUTH_CREDS_KEY);
  } catch {
    // ignore storage errors
  }
}

function readSessionAuthCreds(): { email: string; password: string } | null {
  try {
    const raw = localStorage.getItem(ACTIVE_AUTH_CREDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { email?: string; password?: string };
    if (parsed && typeof parsed.email === 'string' && typeof parsed.password === 'string' && parsed.email && parsed.password) {
      return { email: parsed.email, password: parsed.password };
    }
  } catch {
    // ignore parse errors
  }
  return null;
}

function purgeStorageAuthUsers(onlyIfExpired: boolean): boolean {
  if (typeof window === 'undefined') return false;
  let removedAny = false;
  const now = Date.now();
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (!k || !k.startsWith('firebase:authUser:')) continue;
        if (!onlyIfExpired) {
          keysToRemove.push(k);
          continue;
        }
        const raw = store.getItem(k);
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw) as {
            stsTokenManager?: { expirationTime?: number };
          };
          const exp = Number(parsed?.stsTokenManager?.expirationTime || 0);
          // Purge if expired or within 5 minutes of expiring so Firebase Auth never calls securetoken.googleapis.com
          if (!exp || exp <= now + 300_000) {
            keysToRemove.push(k);
          }
        } catch {
          keysToRemove.push(k);
        }
      }
      if (keysToRemove.length > 0) {
        removedAny = true;
        keysToRemove.forEach((k) => store.removeItem(k));
      }
    } catch {
      // ignore storage errors
    }
  }
  return removedAny;
}

function prepareCleanAuthStorageOnBoot(): boolean {
  if (typeof window === 'undefined') return false;
  // Clean up any stale IndexedDB auth store so expired tokens in IndexedDB never trigger securetoken.googleapis.com 403
  try {
    window.indexedDB?.deleteDatabase?.('firebaseLocalStorageDb');
  } catch {
    // ignore
  }
  // Synchronously remove any expired localStorage/sessionStorage authUser before Firebase Auth initializes
  return purgeStorageAuthUsers(true);
}

const hadExpiredTokenOnBoot = prepareCleanAuthStorageOnBoot();

// ---- Firebase Initialization ----
const app = initializeApp(firebaseConfig);
try {
  setLogLevel('silent');
} catch {
  // ignore
}

let firestoreInstance: ReturnType<typeof getFirestore>;
try {
  firestoreInstance = initializeFirestore(
    app,
    {
      experimentalAutoDetectLongPolling: true,
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  firestoreInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}
export const db = firestoreInstance;

let authInstance: Auth;
try {
  authInstance = initializeAuth(app, {
    persistence: [browserLocalPersistence, browserSessionPersistence],
    popupRedirectResolver: safePopupRedirectResolver,
  });
} catch {
  authInstance = getAuth(app);
}
export const auth = authInstance;

// If an expired token was purged on boot and we have saved credentials, re-authenticate cleanly via Identity Toolkit
if (typeof window !== 'undefined') {
  const bootCreds = readSessionAuthCreds();
  if (hadExpiredTokenOnBoot && bootCreds) {
    void signInWithEmailAndPassword(auth, bootCreds.email, bootCreds.password).catch(() => {
      clearSessionAuthCreds();
    });
  }

  // Proactively refresh email/password session every 40 minutes so tokens never reach the 55-minute securetoken refresh window
  window.setInterval(() => {
    const activeCreds = readSessionAuthCreds();
    if (activeCreds && auth.currentUser) {
      void signInWithEmailAndPassword(auth, activeCreds.email, activeCreds.password).catch(() => undefined);
    }
  }, 40 * 60 * 1000);
}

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

export function isTransientFirestoreConnectionError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error || '');
  const code = (error as { code?: string })?.code || '';
  const lower = msg.toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'cancelled' ||
    code === 'internal' ||
    lower.includes('connection failed') ||
    lower.includes('client is offline') ||
    lower.includes('network-request-failed') ||
    lower.includes('failed to get document') ||
    lower.includes('transport errored') ||
    lower.includes('unavailable') ||
    lower.includes('fetching auth token failed') ||
    lower.includes('permission-denied-on-the-service') ||
    lower.includes('user-token-expired') ||
    lower.includes('invalid-user-token') ||
    lower.includes('could not reach cloud firestore backend')
  );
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
  if (isTransientFirestoreConnectionError(error)) {
    console.warn('Firestore transient connection issue: ', JSON.stringify(errInfo));
  } else {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

// ---- Blueprint-Synchronized Constants & Types ----
export const FIXED_CLIENTS_BOARD_ID = 'board-clients-fixed';
export const FIXED_SALES_BOARD_ID = 'board-sales-fixed';
export const FIXED_DESIGNERS_BOARD_ID = 'board-designers-fixed';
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
  IMAGE_URL_MAX: 350000,
  IMAGE_URL_PATTERN: /^(https?:\/\/|data:image\/).*/,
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
export type EnterpriseJobRole = 'admin' | 'sales' | 'designer' | 'member';
export type VisibilityMode = 'system' | 'restricted';
export type SalesTaskStatus = 'draft' | 'sent_to_designer' | 'design_submitted' | 'completed';
export type TaskLifecycleStatus =
  | 'new'
  | 'in_progress'
  | 'in_review'
  | 'revision_requested'
  | 'completed';

export const TASK_LIFECYCLE_LABELS: Record<TaskLifecycleStatus, string> = {
  new: 'جديدة',
  in_progress: 'قيد التنفيذ',
  in_review: 'للمراجعة',
  revision_requested: 'مطلوب تعديل',
  completed: 'مكتملة',
};

export const TASK_LIFECYCLE_META: Record<
  TaskLifecycleStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  new: {
    label: 'جديدة',
    badgeClass: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
    dotClass: 'bg-blue-400',
  },
  in_progress: {
    label: 'قيد التنفيذ',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    dotClass: 'bg-amber-400',
  },
  in_review: {
    label: 'للمراجعة',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    dotClass: 'bg-purple-400',
  },
  revision_requested: {
    label: 'مطلوب تعديل',
    badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    dotClass: 'bg-rose-400',
  },
  completed: {
    label: 'مكتملة',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    dotClass: 'bg-emerald-400',
  },
};

export interface TaskAssignmentRecord {
  assigneeUid: string;
  assigneeName: string;
  targetBoardId: string;
  targetParentCardId?: string;
  status: TaskLifecycleStatus;
  updatedAt: string;
  revisionNote?: string;
  designSubmission?: DesignSubmissionRecord;
}

export interface TaskCommentRecord {
  id: string;
  authorUid: string;
  authorName: string;
  text: string;
  mentions?: string[];
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: 'image' | 'pdf' | 'other';
  createdAt: string;
}

export type EnterpriseNotificationEventType =
  | 'task_assigned'
  | 'task_started'
  | 'task_in_review'
  | 'task_revision_requested'
  | 'task_approved'
  | 'task_comment_or_attachment'
  | 'user_mentioned'
  | 'task_updated'
  | 'deadline_approaching'
  | 'task_overdue';

export interface UserNotificationPreferences {
  soundEnabled: boolean;
  dndEnabled: boolean;
  dndStart: string;
  dndEnd: string;
  enabledTypes: Record<EnterpriseNotificationEventType, boolean>;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: UserNotificationPreferences = {
  soundEnabled: true,
  dndEnabled: false,
  dndStart: '22:00',
  dndEnd: '08:00',
  enabledTypes: {
    task_assigned: true,
    task_started: true,
    task_in_review: true,
    task_revision_requested: true,
    task_approved: true,
    task_comment_or_attachment: true,
    user_mentioned: true,
    task_updated: true,
    deadline_approaching: true,
    task_overdue: true,
  },
};

export interface PushSubscriptionRecord {
  id: string;
  uid: string;
  endpoint: string;
  userAgent: string;
  createdAt: string;
  keys?: { p256dh?: string; auth?: string };
}

export interface ActivityLogRecord {
  id: string;
  actorUid: string;
  actorName: string;
  action: string;
  targetType:
    | 'user'
    | 'department'
    | 'board'
    | 'parent_card'
    | 'task'
    | 'permission'
    | 'backup';
  targetId: string;
  details: string;
  createdAt: string;
}

export interface FinishingCategoryRecord {
  id: string;
  name: string;
  options: string[];
  order: number;
  createdBy: string;
  createdAt: string;
}

export const DEFAULT_FINISHING_CATEGORIES: FinishingCategoryRecord[] = [
  {
    id: 'fin-cellophane',
    name: 'السلوفان',
    options: ['سلوفان مط', 'سلوفان لامع', 'سلوفان ناعم (Soft Touch)'],
    order: 1,
    createdBy: 'system',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'fin-metallized',
    name: 'ميتاليز',
    options: ['ميتاليز ذهبي', 'ميتاليز فضي', 'بصمة حرارية (فويل)'],
    order: 2,
    createdBy: 'system',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'fin-diecut',
    name: 'تكسير',
    options: ['تكسير ريجة عادية', 'تكسير فورمة خاصة (اسطمبة)', 'تكسير مع لصق'],
    order: 3,
    createdBy: 'system',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export const PAPER_MATERIALS_LIST: string[] = [
  'كوشيه 115 جرام',
  'كوشيه 130 جرام',
  'كوشيه 150 جرام',
  'كوشيه 170 جرام',
  'كوشيه 200 جرام',
  'كوشيه 250 جرام',
  'كوشيه 300 جرام',
  'كوشيه 350 جرام',
  'دوبلكس 250 جرام ظهر رمادي',
  'دوبلكس 300 جرام ظهر رمادي',
  'دوبلكس 350 جرام ظهر رمادي',
  'دوبلكس 400 جرام ظهر رمادي',
  'دوبلكس 450 جرام ظهر رمادي',
  'دوبلكس 300 جرام ظهر أبيض',
  'دوبلكس 350 جرام ظهر أبيض',
  'بريستول 250 جرام',
  'بريستول 300 جرام',
  'بريستول 350 جرام',
  'كرافت بني 80 جرام',
  'كرافت بني 120 جرام',
  'كرافت بني 250 جرام',
  'كرافت بني 300 جرام',
  'كرافت أبيض 120 جرام',
  'كرافت أبيض 250 جرام',
  'طبع أبيض 70 جرام',
  'طبع أبيض 80 جرام',
  'طبع أبيض 100 جرام',
  'طبع كريمي 80 جرام',
  'استيكر ورقي لامع',
  'استيكر ورقي مط',
  'استيكر بلاستيك (PVC) أبيض',
  'استيكر بلاستيك (PVC) شفاف',
  'استيكر ميتاليز ذهبي',
  'استيكر ميتاليز فضي',
  'كرتون مضلع (E-Flute) بوجه كوشيه',
  'كرتون مضلع (E-Flute) بوجه دوبلكس',
  'كرتون مضلع (B-Flute) 3 طبقات',
  'كرتون مضلع 5 طبقات',
  'كرتون مقوى (شيب بورد) 1.5 مم',
  'كرتون مقوى (شيب بورد) 2 مم',
  'كرتون مقوى (شيب بورد) 2.5 مم',
  'ورق فابريانو 220 جرام',
  'ورق فابريانو 300 جرام',
  'ورق كتان 250 جرام',
  'ورق كتان 300 جرام',
  'ورق لؤلؤي (بيرل) 250 جرام',
  'ورق مكربن (NCR)',
  'ورق زبدة / تغليف غذائي',
  'ورق فويل ألومنيوم مطبوع',
];

export interface OrderReferenceFile {
  id: string;
  name: string;
  fileType: 'image' | 'pdf' | 'audio' | 'other';
  gofileUrl: string;
  previewUrl?: string;
  size?: number;
  uploadedAt: string;
}

export interface OrderSpecs {
  clientName?: string;
  size?: string;
  quantity?: string;
  printDurationDays?: string;
  totalPrice?: string;
  depositAmount?: string;
  paperMaterial?: string;
  selectedFinishings?: Record<string, string>;
  extraFinishingNotes?: string;
}

export interface DesignSubmissionRecord {
  imageUrl?: string;
  gofileUrl: string;
  fileName: string;
  submittedByUid: string;
  submittedByName: string;
  submittedAt: string;
  notes?: string;
}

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
  jobRole?: EnterpriseJobRole;
  departmentIds: string[];
  permissions: UserPermissions;
  // خريطة البوردات المصرح للمستخدم بالدخول إليها (مفتاح = boardId، قيمة = نوع الوصول)
  boardAccess?: Record<string, BoardAccessType>;
  // قائمة كروت الأب المسموح للمستخدم برؤيتها داخل البوردات
  allowedParentCardIds?: string[];
  personalBoardId?: string;
  inboxParentCardId?: string;
  mustChangePassword?: boolean;
  active: boolean;
  createdAt: string;
}

export interface UserInviteRecord {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  jobRole?: EnterpriseJobRole;
  departmentIds: string[];
  permissions: UserPermissions;
  boardAccess?: Record<string, BoardAccessType>;
  allowedParentCardIds?: string[];
  mustChangePassword?: boolean;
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
  eventType?: EnterpriseNotificationEventType;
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
  taskStatus?: SalesTaskStatus;
  lifecycleStatus?: TaskLifecycleStatus;
  isParentCard?: boolean;
  isDefaultInbox?: boolean;
  parentCardId?: string;
  parentCardTitle?: string;
  assignments?: TaskAssignmentRecord[];
  comments?: TaskCommentRecord[];
  tags?: string[];
  revisionNotes?: string;
  archived?: boolean;
  orderSpecs?: OrderSpecs;
  referenceFiles?: OrderReferenceFile[];
  voiceNoteUrl?: string;
  voiceNoteGofileUrl?: string;
  assignedDesignerId?: string;
  assignedDesignerName?: string;
  createdByUid?: string;
  createdByName?: string;
  designSubmission?: DesignSubmissionRecord;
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

export function isSalesBoard(board?: { id?: string; title?: string } | null): boolean {
  if (!board) return false;
  if (board.id === FIXED_SALES_BOARD_ID) return true;
  const t = (board.title || '').toLowerCase();
  return t.includes('سيلز') || t.includes('مبيعات') || t.includes('sales');
}

export function isDesignersBoard(board?: { id?: string; title?: string } | null): boolean {
  if (!board) return false;
  if (board.id === FIXED_DESIGNERS_BOARD_ID) return true;
  const t = (board.title || '').toLowerCase();
  return t.includes('مصمم') || t.includes('تصميم') || t.includes('design');
}

export function isUserInSales(
  user: ManagedUserRecord | null,
  isAdmin: boolean,
  departments: DepartmentRecord[] = [],
  boards: FirestoreBoardRecord[] = []
): boolean {
  if (isAdmin) return true;
  if (!user || !user.active) return false;
  const hasSalesDept = user.departmentIds.some((dId) => {
    if (dId === 'dept-sales' || dId.toLowerCase().includes('sale')) return true;
    const dept = departments.find((dep) => dep.id === dId);
    const name = (dept?.name || '').toLowerCase();
    return name.includes('سيلز') || name.includes('مبيعات') || name.includes('sales');
  });
  if (hasSalesDept) return true;
  const salesBoard = boards.find((b) => isSalesBoard(b));
  if (salesBoard && user.boardAccess?.[salesBoard.id] === 'edit') return true;
  return false;
}

export function isUserDesignerOnly(
  user: ManagedUserRecord | null,
  isAdmin: boolean,
  departments: DepartmentRecord[] = [],
  boards: FirestoreBoardRecord[] = []
): boolean {
  if (isAdmin || !user || !user.active) return false;
  if (isUserInSales(user, false, departments, boards)) return false;
  const hasDesignDept = user.departmentIds.some((dId) => {
    if (dId === 'dept-design' || dId.toLowerCase().includes('design')) return true;
    const dept = departments.find((dep) => dep.id === dId);
    const name = (dept?.name || '').toLowerCase();
    return name.includes('مصمم') || name.includes('تصميم') || name.includes('design');
  });
  if (hasDesignDept) return true;
  const designersBoard = boards.find((b) => isDesignersBoard(b));
  if (designersBoard && Boolean(user.boardAccess?.[designersBoard.id])) return true;
  return false;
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
const PARENT_CARD_ACCESS_PREFIX = 'pca_';
const MUST_CHANGE_PASSWORD_TAG = 'mcp_1';
const JOB_ROLE_PREFIX = 'jr_';

export function extractCleanDepartmentIds(rawDepartmentIds: unknown): string[] {
  const all = sanitizeIdList(rawDepartmentIds, 30);
  return all.filter(
    (id) =>
      !id.startsWith(BOARD_ACCESS_EDIT_PREFIX) &&
      !id.startsWith(BOARD_ACCESS_VIEW_PREFIX) &&
      !id.startsWith(PARENT_CARD_ACCESS_PREFIX) &&
      id !== MUST_CHANGE_PASSWORD_TAG &&
      !id.startsWith(JOB_ROLE_PREFIX)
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

export function parseAllowedParentCardIds(rawDepartmentIds: unknown, rawExplicit?: unknown): string[] {
  const out: string[] = [];
  if (Array.isArray(rawDepartmentIds)) {
    for (const item of rawDepartmentIds) {
      if (typeof item === 'string' && item.startsWith(PARENT_CARD_ACCESS_PREFIX)) {
        const cId = item.slice(PARENT_CARD_ACCESS_PREFIX.length).trim();
        if (cId && !out.includes(cId)) out.push(cId);
      }
    }
  }
  if (Array.isArray(rawExplicit)) {
    for (const item of rawExplicit) {
      if (typeof item === 'string' && item.trim() && !out.includes(item.trim())) {
        out.push(item.trim());
      }
    }
  }
  return out;
}

export function parseMustChangePassword(rawDepartmentIds: unknown, rawExplicit?: unknown): boolean {
  if (typeof rawExplicit === 'boolean') return rawExplicit;
  if (Array.isArray(rawDepartmentIds)) {
    return rawDepartmentIds.includes(MUST_CHANGE_PASSWORD_TAG);
  }
  return false;
}

export function parseJobRoleFromDepartmentIds(
  rawDepartmentIds: unknown,
  role?: UserRole,
  cleanDepts?: string[]
): EnterpriseJobRole {
  if (role === 'admin') return 'admin';
  if (Array.isArray(rawDepartmentIds)) {
    for (const item of rawDepartmentIds) {
      if (typeof item === 'string' && item.startsWith(JOB_ROLE_PREFIX)) {
        const jr = item.slice(JOB_ROLE_PREFIX.length).trim();
        if (jr === 'admin' || jr === 'sales' || jr === 'designer' || jr === 'member') {
          return jr;
        }
      }
    }
  }
  const depts = cleanDepts || extractCleanDepartmentIds(rawDepartmentIds);
  if (depts.some((d) => d === 'dept-sales' || d.toLowerCase().includes('sale') || d.includes('مبيع'))) {
    return 'sales';
  }
  if (depts.some((d) => d === 'dept-design' || d.toLowerCase().includes('design') || d.includes('تصميم') || d.includes('مصمم'))) {
    return 'designer';
  }
  return 'member';
}

export function getEffectiveJobRole(user: ManagedUserRecord | null | undefined): EnterpriseJobRole {
  if (!user) return 'member';
  if (user.role === 'admin' || user.jobRole === 'admin') return 'admin';
  if (user.jobRole) return user.jobRole;
  return parseJobRoleFromDepartmentIds(user.departmentIds, user.role, user.departmentIds);
}

export function encodeBoardAccessInDepartments(
  departmentIds: string[],
  boardAccess?: Record<string, BoardAccessType>,
  extra?: {
    allowedParentCardIds?: string[];
    mustChangePassword?: boolean;
    jobRole?: EnterpriseJobRole;
  }
): string[] {
  const cleanDepts = extractCleanDepartmentIds(departmentIds);
  const encodedTags: string[] = [];
  if (boardAccess && typeof boardAccess === 'object') {
    for (const [bId, access] of Object.entries(boardAccess)) {
      const cleanBoardId = sanitizeId(bId);
      if (cleanBoardId) {
        const tag =
          (access === 'view' ? BOARD_ACCESS_VIEW_PREFIX : BOARD_ACCESS_EDIT_PREFIX) + cleanBoardId;
        encodedTags.push(sanitizeId(tag));
      }
    }
  }
  if (extra?.allowedParentCardIds && Array.isArray(extra.allowedParentCardIds)) {
    for (const pcId of extra.allowedParentCardIds) {
      const cleanPcId = sanitizeId(pcId);
      if (cleanPcId) {
        encodedTags.push(sanitizeId(PARENT_CARD_ACCESS_PREFIX + cleanPcId));
      }
    }
  }
  if (extra?.mustChangePassword) {
    encodedTags.push(MUST_CHANGE_PASSWORD_TAG);
  }
  if (extra?.jobRole && ['admin', 'sales', 'designer', 'member'].includes(extra.jobRole)) {
    encodedTags.push(`${JOB_ROLE_PREFIX}${extra.jobRole}`);
  }
  return sanitizeIdList([...cleanDepts, ...encodedTags], 30);
}

// ---- Visibility Computation Helpers (System / Department / Section / User) ----
export function getPersonalBoardIdForUser(uid: string): string {
  return sanitizeId(`board-user-${uid}`);
}

export function getInboxParentCardIdForUser(uid: string): string {
  return sanitizeId(`inbox-${uid}`);
}

export function canUserSeeBoard(
  user: ManagedUserRecord,
  boardVis: VisibilityConfig,
  boardId?: string
): boolean {
  if (!user.active) return false;
  if (user.role === 'admin') return true;

  // Every active user can always see their personal board
  const personalBId = user.personalBoardId || getPersonalBoardIdForUser(user.uid);
  if (boardId && boardId === personalBId) return true;

  if (boardVis.deniedUserIds.includes(user.uid)) return false;
  if (user.departmentIds.some((d) => boardVis.deniedDepartmentIds.includes(d))) return false;

  // Specific rule for Clients board: visible ONLY to Admin and Sales (dept-sales) or explicitly granted access
  if (boardId === FIXED_CLIENTS_BOARD_ID) {
    const isSales =
      getEffectiveJobRole(user) === 'sales' ||
      user.departmentIds.some(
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

  const personalBId = user.personalBoardId || getPersonalBoardIdForUser(user.uid);
  if (boardId === personalBId) {
    return getEffectiveJobRole(user) === 'sales' ? 'edit' : 'view';
  }

  if (user.boardAccess && user.boardAccess[boardId]) {
    return user.boardAccess[boardId];
  }

  // Clients board fallback: Sales members get edit access; others get none unless explicitly granted above
  if (boardId === FIXED_CLIENTS_BOARD_ID) {
    const isSales =
      getEffectiveJobRole(user) === 'sales' ||
      user.departmentIds.some(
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

// ---- Login Rate Limiting & Authentication Helpers ----
const LOGIN_RATE_LIMIT_STORAGE_KEY = 'shosha_login_rate_limit_v1';
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 60 * 1000; // 60 seconds cooldown after 5 failed attempts

function checkLoginRateLimit(email: string): void {
  try {
    const raw = localStorage.getItem(LOGIN_RATE_LIMIT_STORAGE_KEY);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, { count: number; lockedUntil: number }>;
    const entry = map[email.toLowerCase()];
    if (entry && entry.lockedUntil > Date.now()) {
      const remainingSec = Math.ceil((entry.lockedUntil - Date.now()) / 1000);
      throw new Error(
        `تم إيقاف محاولات تسجيل الدخول مؤقتاً بسبب تجاوز الحد المسموح (5 محاولات). يرجى الانتظار ${remainingSec} ثانية.`
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('تم إيقاف محاولات')) {
      throw err;
    }
  }
}

function recordLoginAttempt(email: string, success: boolean): void {
  try {
    const key = email.toLowerCase();
    const raw = localStorage.getItem(LOGIN_RATE_LIMIT_STORAGE_KEY);
    const map: Record<string, { count: number; lockedUntil: number }> = raw ? JSON.parse(raw) : {};
    if (success) {
      delete map[key];
    } else {
      const prev = map[key] || { count: 0, lockedUntil: 0 };
      const nextCount = prev.count + 1;
      map[key] = {
        count: nextCount,
        lockedUntil: nextCount >= MAX_LOGIN_ATTEMPTS ? Date.now() + LOGIN_LOCKOUT_MS : 0,
      };
    }
    localStorage.setItem(LOGIN_RATE_LIMIT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export async function signInWithEmailPassword(email: string, password: string): Promise<User> {
  const cleanEmail = email.trim();
  checkLoginRateLimit(cleanEmail);
  try {
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    recordLoginAttempt(cleanEmail, true);
    saveSessionAuthCreds(cleanEmail, password);
    return cred.user;
  } catch (err) {
    recordLoginAttempt(cleanEmail, false);
    throw err;
  }
}

export async function changeCurrentUserPassword(newPassword: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('لا توجد جلسة مستخدم نشطة لتغيير كلمة المرور.');
  }
  const cleanPass = newPassword.trim();
  if (cleanPass.length < 6) {
    throw new Error('يجب أن تتكون كلمة المرور الجديدة من 6 أحرف أو أرقام على الأقل.');
  }

  await updatePassword(currentUser, cleanPass);
  if (currentUser.email) {
    saveSessionAuthCreds(currentUser.email, cleanPass);
  }

  // Clear mustChangePassword tag (mcp_1) from managedUsers/{uid}
  try {
    const userRef = doc(db, 'managedUsers', currentUser.uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data();
      const rawDepts: string[] = Array.isArray(data.departmentIds)
        ? data.departmentIds.filter((item: unknown) => typeof item === 'string' && item !== MUST_CHANGE_PASSWORD_TAG)
        : [];
      await updateDoc(userRef, {
        departmentIds: sanitizeIdList(rawDepts, 30),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // non-fatal if non-admin rules prevent self-update of departmentIds; also persist cleared flag locally
  }
  try {
    localStorage.setItem(`shosha_pwd_changed_${currentUser.uid}`, '1');
  } catch {
    // ignore
  }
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
  checkLoginRateLimit(cleanEmail);
  try {
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    recordLoginAttempt(cleanEmail, true);
    saveSessionAuthCreds(cleanEmail, password);
    return { user: cred.user };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
      if (!isBootstrappedAdminEmail(cleanEmail)) {
        recordLoginAttempt(cleanEmail, false);
        throw err;
      }
      const created = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      recordLoginAttempt(cleanEmail, true);
      saveSessionAuthCreds(cleanEmail, password);
      if (displayName?.trim()) {
        try {
          await updateProfile(created.user, { displayName: clampString(displayName, 120) });
        } catch {
          // ignore
        }
      }
      return { user: created.user };
    }
    recordLoginAttempt(cleanEmail, false);
    throw err;
  }
}

export async function signOutUser(): Promise<void> {
  // Remove active device push subscription before signing out
  try {
    if (auth.currentUser) {
      localStorage.removeItem(`shosha_push_device_active_${auth.currentUser.uid}`);
    }
  } catch {
    // ignore
  }
  clearSessionAuthCreds();
  purgeStorageAuthUsers(false);
  await firebaseSignOut(auth);
}

export interface WorkspaceSession {
  isAdmin: boolean;
  profile: ManagedUserRecord | null;
  needsEmailVerificationForAdmin?: boolean;
}

const inFlightSessionResolutions = new Map<string, Promise<WorkspaceSession>>();

export async function resolveWorkspaceSession(initialUser: User): Promise<WorkspaceSession> {
  const existingPromise = inFlightSessionResolutions.get(initialUser.uid);
  if (existingPromise) {
    return existingPromise;
  }
  const promise = resolveWorkspaceSessionInternal(initialUser).finally(() => {
    inFlightSessionResolutions.delete(initialUser.uid);
  });
  inFlightSessionResolutions.set(initialUser.uid, promise);
  return promise;
}

async function resolveWorkspaceSessionInternal(initialUser: User): Promise<WorkspaceSession> {
  let user = initialUser;
  try {
    await user.getIdToken();
  } catch {
    const savedCreds = readSessionAuthCreds();
    if (savedCreds) {
      try {
        const refreshed = await signInWithEmailAndPassword(auth, savedCreds.email, savedCreds.password);
        user = refreshed.user;
      } catch {
        clearSessionAuthCreds();
        purgeStorageAuthUsers(false);
        await firebaseSignOut(auth).catch(() => undefined);
        return {
          isAdmin: false,
          profile: null,
        };
      }
    } else {
      clearSessionAuthCreds();
      purgeStorageAuthUsers(false);
      await firebaseSignOut(auth).catch(() => undefined);
      return {
        isAdmin: false,
        profile: null,
      };
    }
  }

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
    clampString(user.displayName || email.split('@')[0] || 'مستخدم شوشة', 120) || 'مستخدم شوشة';

  // Auto-provision admin registry & starter departments on first admin login
  if (isBootstrapped && !hasAdminDoc) {
    try {
      const checkSnap = await getDoc(doc(db, 'admins', user.uid));
      if (!checkSnap.exists()) {
        await setDoc(doc(db, 'admins', user.uid), {
          uid: user.uid,
          email,
          displayName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // If a concurrent call already created admins/{uid}, or if rules already trust isBootstrappedAdmin(), continue
    }
  }

  // Check managedUsers profile
  let profile: ManagedUserRecord | null = null;
  const readManagedUserProfile = async (): Promise<ManagedUserRecord | null> => {
    const userSnap = await getDoc(doc(db, 'managedUsers', user.uid));
    if (!userSnap.exists()) return null;
    const data = userSnap.data();
    const roleVal = (['admin', 'manager', 'member', 'viewer'].includes(String(data.role))
      ? data.role
      : 'member') as UserRole;
    const cleanDepts = extractCleanDepartmentIds(data.departmentIds);
    const localPwdChanged =
      typeof localStorage !== 'undefined' &&
      localStorage.getItem(`shosha_pwd_changed_${user.uid}`) === '1';
    return {
      uid: userSnap.id,
      email: String(data.email || email),
      displayName: String(data.displayName || displayName),
      role: roleVal,
      jobRole: parseJobRoleFromDepartmentIds(data.departmentIds, roleVal, cleanDepts),
      departmentIds: cleanDepts,
      permissions: parsePermissions(data.permissions),
      boardAccess: parseBoardAccess(data.boardAccess, data.departmentIds),
      allowedParentCardIds: parseAllowedParentCardIds(data.departmentIds, data.allowedParentCardIds),
      personalBoardId: getPersonalBoardIdForUser(userSnap.id),
      inboxParentCardId: getInboxParentCardIdForUser(userSnap.id),
      mustChangePassword: localPwdChanged
        ? false
        : parseMustChangePassword(data.departmentIds, data.mustChangePassword),
      active: Boolean(data.active),
      createdAt: timestampToIso(data.createdAt),
    };
  };

  try {
    profile = await readManagedUserProfile();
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
        jobRole: 'admin',
        departmentIds: [],
        permissions: DEFAULT_ROLE_PERMISSIONS.admin,
        allowedParentCardIds: [],
        personalBoardId: getPersonalBoardIdForUser(user.uid),
        inboxParentCardId: getInboxParentCardIdForUser(user.uid),
        mustChangePassword: false,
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
      const retryProfile = await readManagedUserProfile().catch(() => null);
      if (retryProfile) {
        profile = retryProfile;
      } else {
        handleFirestoreError(error, OperationType.WRITE, `managedUsers/${user.uid}`);
      }
    }
  }

  // If regular user has signed in and has no managedUsers profile yet, claim admin-issued invite if exists.
  // Public self-registration is strictly disabled: if no invite exists, sign out immediately.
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
          const claimedAllowedParentCardIds = parseAllowedParentCardIds(invData.departmentIds);
          const claimedMustChangePwd = parseMustChangePassword(invData.departmentIds);
          const claimedJobRole = parseJobRoleFromDepartmentIds(invData.departmentIds, claimedRole, claimedDepts);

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
            jobRole: claimedJobRole,
            departmentIds: claimedDepts,
            permissions: claimedPerms,
            boardAccess: claimedBoardAccess,
            allowedParentCardIds: claimedAllowedParentCardIds,
            personalBoardId: getPersonalBoardIdForUser(user.uid),
            inboxParentCardId: getInboxParentCardIdForUser(user.uid),
            mustChangePassword: claimedMustChangePwd,
            active: true,
            createdAt: new Date().toISOString(),
          };
        }
      }

      if (!profile) {
        // Strictly reject public registration: only Admin can create accounts
        await signOutUser();
        throw new Error('غير مصرح بالدخول: التسجيل العام ملغى، والمدير وحده ينشئ الحسابات.');
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('غير مصرح بالدخول')) {
        throw error;
      }
      handleFirestoreError(error, OperationType.WRITE, 'userInvites');
    }
  }

  return {
    isAdmin: isAdmin || profile?.role === 'admin',
    profile,
  };
}

const FINISHING_DEPT_PREFIX = 'finishing_cat_';
const FINISHING_COLOR_PREFIX = 'FINISHING:';
const USERS_DIR_DOC_ID = 'workspace_users_dir';
const USERS_DIR_COLOR = '__USERS_DIR__';
const ACTIVITY_LOG_DOC_ID = 'workspace_activity_log';
const ACTIVITY_LOG_COLOR = '__ACTIVITY_LOG__';
const DB_BACKUP_DOC_PREFIX = 'workspace_db_backup_';
const DB_BACKUP_COLOR = '__DB_BACKUP__';

function isReservedDepartmentDoc(docId: string, color?: unknown): boolean {
  const c = typeof color === 'string' ? color : '';
  return (
    docId.startsWith(FINISHING_DEPT_PREFIX) ||
    docId === USERS_DIR_DOC_ID ||
    docId === ACTIVITY_LOG_DOC_ID ||
    docId.startsWith(DB_BACKUP_DOC_PREFIX) ||
    c.startsWith(FINISHING_COLOR_PREFIX) ||
    c === USERS_DIR_COLOR ||
    c === ACTIVITY_LOG_COLOR ||
    c === DB_BACKUP_COLOR
  );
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
      const items: DepartmentRecord[] = [];
      for (const d of snapshot.docs) {
        const data = d.data();
        if (isReservedDepartmentDoc(d.id, data.color)) {
          continue;
        }
        items.push({
          id: d.id,
          name: String(data.name || 'قسم'),
          color: String(data.color || 'blue'),
          description: typeof data.description === 'string' ? data.description : undefined,
          createdBy: String(data.createdBy || ''),
          createdAt: timestampToIso(data.createdAt),
        });
      }
      items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onData(items);
    },
    (error) => {
      if (isTransientFirestoreConnectionError(error)) {
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        else throw wrapped;
      }
    }
  );
}

let lastSyncedUsersDirJson = '';

export function subscribeManagedUsers(
  onData: (users: ManagedUserRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'managedUsers';
  const q = query(collection(db, path), limit(200));
  let fallbackUnsub: Unsubscribe | null = null;

  const mainUnsub = onSnapshot(
    q,
    (snapshot) => {
      const users: ManagedUserRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const roleVal = (['admin', 'manager', 'member', 'viewer'].includes(String(data.role))
          ? data.role
          : 'member') as UserRole;
        const cleanDepts = extractCleanDepartmentIds(data.departmentIds);
        return {
          uid: d.id,
          email: String(data.email || ''),
          displayName: String(data.displayName || 'مستخدم'),
          role: roleVal,
          jobRole: parseJobRoleFromDepartmentIds(data.departmentIds, roleVal, cleanDepts),
          departmentIds: cleanDepts,
          permissions: parsePermissions(data.permissions),
          boardAccess: parseBoardAccess(data.boardAccess, data.departmentIds),
          allowedParentCardIds: parseAllowedParentCardIds(data.departmentIds, data.allowedParentCardIds),
          personalBoardId: getPersonalBoardIdForUser(d.id),
          inboxParentCardId: getInboxParentCardIdForUser(d.id),
          mustChangePassword: parseMustChangePassword(data.departmentIds, data.mustChangePassword),
          active: Boolean(data.active),
          createdAt: timestampToIso(data.createdAt),
        };
      });
      users.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onData(users);

      // Sync compact active users directory into departments/workspace_users_dir so non-admin Sales users can list Designers
      if (auth.currentUser && isBootstrappedAdminEmail(auth.currentUser.email)) {
        const compactList = users
          .filter((u) => u.active)
          .slice(0, 15)
          .map((u) => ({
            u: u.uid,
            n: u.displayName.slice(0, 24),
            e: u.email.slice(0, 32),
            r: u.role,
            j: u.jobRole,
            d: u.departmentIds.slice(0, 3),
          }));
        const jsonStr = JSON.stringify(compactList);
        if (jsonStr.length <= 500 && jsonStr !== lastSyncedUsersDirJson) {
          lastSyncedUsersDirJson = jsonStr;
          const dirRef = doc(db, 'departments', USERS_DIR_DOC_ID);
          void getDoc(dirRef)
            .then((snap) => {
              if (snap.exists()) {
                return updateDoc(dirRef, {
                  name: 'دليل المستخدمين',
                  color: USERS_DIR_COLOR,
                  description: jsonStr,
                  updatedAt: serverTimestamp(),
                });
              } else if (auth.currentUser) {
                return setDoc(dirRef, {
                  name: 'دليل المستخدمين',
                  color: USERS_DIR_COLOR,
                  description: jsonStr,
                  createdBy: auth.currentUser.uid,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }
            })
            .catch(() => undefined);
        }
      }
    },
    (error) => {
      // Non-admin workspace users fall back to reading the shared directory doc in departments
      fallbackUnsub = onSnapshot(
        doc(db, 'departments', USERS_DIR_DOC_ID),
        (dirSnap) => {
          if (!dirSnap.exists()) {
            onData([]);
            return;
          }
          try {
            const raw = String(dirSnap.data()?.description || '[]');
            const parsed = JSON.parse(raw) as Array<{
              u?: string;
              n?: string;
              e?: string;
              r?: UserRole;
              j?: EnterpriseJobRole;
              d?: string[];
            }>;
            if (Array.isArray(parsed)) {
              const fallbackUsers: ManagedUserRecord[] = parsed
                .filter((item) => Boolean(item && item.u))
                .map((item) => {
                  const uidStr = String(item.u);
                  const depts = Array.isArray(item.d) ? item.d : [];
                  const rVal = (item.r || 'member') as UserRole;
                  return {
                    uid: uidStr,
                    displayName: String(item.n || 'مستخدم'),
                    email: String(item.e || ''),
                    role: rVal,
                    jobRole: item.j || parseJobRoleFromDepartmentIds(depts, rVal, depts),
                    departmentIds: depts,
                    permissions: DEFAULT_ROLE_PERMISSIONS[rVal],
                    boardAccess: {},
                    allowedParentCardIds: [],
                    personalBoardId: getPersonalBoardIdForUser(uidStr),
                    inboxParentCardId: getInboxParentCardIdForUser(uidStr),
                    active: true,
                    createdAt: new Date().toISOString(),
                  };
                });
              onData(fallbackUsers);
              return;
            }
          } catch {
            // ignore parse error
          }
          onData([]);
        },
        () => {
          onData([]);
          if (onError) onError(error instanceof Error ? error : new Error(String(error)));
        }
      );
    }
  );

  return () => {
    mainUnsub();
    if (fallbackUnsub) fallbackUnsub();
  };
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
        const roleVal = (['admin', 'manager', 'member', 'viewer'].includes(String(data.role))
          ? data.role
          : 'member') as UserRole;
        const cleanDepts = extractCleanDepartmentIds(data.departmentIds);
        return {
          id: d.id,
          email: String(data.email || ''),
          displayName: String(data.displayName || 'مستخدم مدعو'),
          role: roleVal,
          jobRole: parseJobRoleFromDepartmentIds(data.departmentIds, roleVal, cleanDepts),
          departmentIds: cleanDepts,
          permissions: parsePermissions(data.permissions),
          boardAccess: parseBoardAccess(data.boardAccess, data.departmentIds),
          allowedParentCardIds: parseAllowedParentCardIds(data.departmentIds),
          active: Boolean(data.active),
          createdBy: String(data.createdBy || ''),
          createdAt: timestampToIso(data.createdAt),
        };
      });
      invites.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onData(invites);
    },
    (error) => {
      if (isTransientFirestoreConnectionError(error)) {
        return;
      }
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
      if (isTransientFirestoreConnectionError(error)) {
        return;
      }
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
      if (isTransientFirestoreConnectionError(error)) {
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        else throw wrapped;
      }
    }
  );
}

const CARD_META_MARKER = '\n<!--__SHOSHA_META__:';
const CARD_META_SUFFIX = '-->';

interface EmbeddedCardMeta {
  taskStatus?: SalesTaskStatus;
  lifecycleStatus?: TaskLifecycleStatus;
  isParentCard?: boolean;
  isDefaultInbox?: boolean;
  parentCardId?: string;
  parentCardTitle?: string;
  assignments?: TaskAssignmentRecord[];
  comments?: TaskCommentRecord[];
  tags?: string[];
  revisionNotes?: string;
  archived?: boolean;
  orderSpecs?: OrderSpecs;
  referenceFiles?: OrderReferenceFile[];
  voiceNoteUrl?: string;
  voiceNoteGofileUrl?: string;
  assignedDesignerId?: string;
  assignedDesignerName?: string;
  createdByUid?: string;
  createdByName?: string;
  designSubmission?: DesignSubmissionRecord;
  clientCode?: string;
}

export function computeOverallTaskLifecycleStatus(
  assignments?: TaskAssignmentRecord[],
  fallbackLifecycle?: TaskLifecycleStatus,
  legacyTaskStatus?: SalesTaskStatus,
  completedFlag?: boolean
): TaskLifecycleStatus {
  if (assignments && assignments.length > 0) {
    const statuses = assignments.map((a) => a.status);
    if (statuses.every((s) => s === 'completed')) return 'completed';
    if (statuses.some((s) => s === 'revision_requested')) return 'revision_requested';
    if (statuses.some((s) => s === 'in_review')) return 'in_review';
    if (statuses.some((s) => s === 'in_progress' || s === 'completed')) return 'in_progress';
    return 'new';
  }
  if (
    fallbackLifecycle &&
    ['new', 'in_progress', 'in_review', 'completed', 'revision_requested'].includes(fallbackLifecycle)
  ) {
    return fallbackLifecycle;
  }
  if (completedFlag || legacyTaskStatus === 'completed') return 'completed';
  if (legacyTaskStatus === 'design_submitted') return 'in_review';
  if (legacyTaskStatus === 'sent_to_designer') return 'in_progress';
  return 'new';
}

function unpackCardDescriptionAndMeta(
  rawDesc: unknown,
  data: Record<string, unknown>,
  cardId: string
): { cleanDescription?: string; meta: EmbeddedCardMeta } {
  const rawStr = typeof rawDesc === 'string' ? rawDesc : '';
  const markerIdx = rawStr.indexOf(CARD_META_MARKER);
  let cleanDescription: string | undefined = rawStr;
  let parsedMeta: EmbeddedCardMeta = {};

  if (markerIdx !== -1) {
    cleanDescription = rawStr.slice(0, markerIdx).trim() || undefined;
    const jsonStart = markerIdx + CARD_META_MARKER.length;
    const endIdx = rawStr.lastIndexOf(CARD_META_SUFFIX);
    const jsonSlice =
      endIdx > jsonStart ? rawStr.slice(jsonStart, endIdx) : rawStr.slice(jsonStart);
    try {
      const obj = JSON.parse(jsonSlice) as EmbeddedCardMeta;
      if (obj && typeof obj === 'object') {
        parsedMeta = obj;
      }
    } catch {
      // ignore malformed meta
    }
  } else {
    cleanDescription = rawStr.trim() || undefined;
  }

  // Merge with any top-level fields if present
  const taskStatus =
    parsedMeta.taskStatus ||
    (data.taskStatus === 'draft' ||
    data.taskStatus === 'sent_to_designer' ||
    data.taskStatus === 'design_submitted' ||
    data.taskStatus === 'completed'
      ? (data.taskStatus as SalesTaskStatus)
      : undefined);

  const assignments = Array.isArray(parsedMeta.assignments) ? parsedMeta.assignments : undefined;
  const comments = Array.isArray(parsedMeta.comments) ? parsedMeta.comments : undefined;
  const tags = Array.isArray(parsedMeta.tags)
    ? parsedMeta.tags.filter((t): t is string => typeof t === 'string')
    : undefined;

  const lifecycleStatus = computeOverallTaskLifecycleStatus(
    assignments,
    parsedMeta.lifecycleStatus,
    taskStatus,
    Boolean(data.completed)
  );

  const orderSpecs =
    parsedMeta.orderSpecs ||
    (data.orderSpecs && typeof data.orderSpecs === 'object'
      ? (data.orderSpecs as OrderSpecs)
      : undefined);

  const rawRefFiles = Array.isArray(parsedMeta.referenceFiles)
    ? parsedMeta.referenceFiles
    : Array.isArray(data.referenceFiles)
    ? (data.referenceFiles as OrderReferenceFile[])
    : undefined;

  const referenceFiles = rawRefFiles?.map((rf) => {
    const cachedPreview = getLocalCardCover(`ref-${rf.id}`);
    return {
      ...rf,
      previewUrl:
        rf.previewUrl === '__LOCAL__'
          ? cachedPreview
          : rf.previewUrl || cachedPreview || (rf.fileType === 'image' ? rf.gofileUrl : undefined),
    };
  });

  const rawVoiceUrl =
    parsedMeta.voiceNoteUrl ||
    (typeof data.voiceNoteUrl === 'string' ? data.voiceNoteUrl : undefined);
  const voiceNoteUrl =
    rawVoiceUrl === '__LOCAL__' ? getLocalCardCover(`voice-${cardId}`) : rawVoiceUrl;

  const voiceNoteGofileUrl =
    parsedMeta.voiceNoteGofileUrl ||
    (typeof data.voiceNoteGofileUrl === 'string' ? data.voiceNoteGofileUrl : undefined);

  const rawSubmission =
    parsedMeta.designSubmission ||
    (data.designSubmission && typeof data.designSubmission === 'object'
      ? (data.designSubmission as DesignSubmissionRecord)
      : undefined);

  let designSubmission = rawSubmission;
  if (rawSubmission) {
    const cachedDesignImg =
      getLocalCardCover(`design-${cardId}`) || getLocalCardCover(cardId);
    const resolvedImg =
      rawSubmission.imageUrl === '__LOCAL__'
        ? cachedDesignImg || rawSubmission.gofileUrl
        : rawSubmission.imageUrl || cachedDesignImg || rawSubmission.gofileUrl;
    designSubmission = {
      ...rawSubmission,
      imageUrl: resolvedImg,
    };
  }

  return {
    cleanDescription,
    meta: {
      taskStatus,
      lifecycleStatus,
      isParentCard: Boolean(parsedMeta.isParentCard),
      isDefaultInbox: Boolean(parsedMeta.isDefaultInbox || cardId.startsWith('inbox-')),
      parentCardId:
        typeof parsedMeta.parentCardId === 'string' && parsedMeta.parentCardId
          ? parsedMeta.parentCardId
          : undefined,
      parentCardTitle:
        typeof parsedMeta.parentCardTitle === 'string' && parsedMeta.parentCardTitle
          ? parsedMeta.parentCardTitle
          : undefined,
      assignments,
      comments,
      tags,
      revisionNotes:
        typeof parsedMeta.revisionNotes === 'string' && parsedMeta.revisionNotes
          ? parsedMeta.revisionNotes
          : undefined,
      archived: Boolean(parsedMeta.archived),
      orderSpecs,
      referenceFiles,
      voiceNoteUrl,
      voiceNoteGofileUrl,
      assignedDesignerId:
        parsedMeta.assignedDesignerId ||
        (typeof data.assignedDesignerId === 'string' ? data.assignedDesignerId : undefined),
      assignedDesignerName:
        parsedMeta.assignedDesignerName ||
        (typeof data.assignedDesignerName === 'string' ? data.assignedDesignerName : undefined),
      createdByUid:
        parsedMeta.createdByUid ||
        (typeof data.createdByUid === 'string' ? data.createdByUid : undefined),
      createdByName:
        parsedMeta.createdByName ||
        (typeof data.createdByName === 'string' ? data.createdByName : undefined),
      designSubmission,
      clientCode:
        parsedMeta.clientCode ||
        (typeof data.clientCode === 'string' && data.clientCode ? data.clientCode : undefined),
    },
  };
}

function packCardDescriptionWithMeta(
  baseDescription: string | undefined,
  metaInput: EmbeddedCardMeta,
  cardId: string
): string | undefined {
  // Strip any existing marker from baseDescription first
  let cleanBase = (baseDescription || '').trim();
  const existingMarkerIdx = cleanBase.indexOf(CARD_META_MARKER.trim());
  if (existingMarkerIdx !== -1) {
    cleanBase = cleanBase.slice(0, existingMarkerIdx).trim();
  }

  const compactMeta: EmbeddedCardMeta = {};
  if (
    metaInput.taskStatus &&
    ['draft', 'sent_to_designer', 'design_submitted', 'completed'].includes(metaInput.taskStatus)
  ) {
    compactMeta.taskStatus = metaInput.taskStatus;
  }
  if (
    metaInput.lifecycleStatus &&
    ['new', 'in_progress', 'in_review', 'completed', 'revision_requested'].includes(metaInput.lifecycleStatus)
  ) {
    compactMeta.lifecycleStatus = metaInput.lifecycleStatus;
  }
  if (metaInput.isParentCard) {
    compactMeta.isParentCard = true;
  }
  if (metaInput.isDefaultInbox) {
    compactMeta.isDefaultInbox = true;
  }
  if (metaInput.parentCardId && metaInput.parentCardId.trim()) {
    compactMeta.parentCardId = sanitizeId(metaInput.parentCardId);
  }
  if (metaInput.parentCardTitle && metaInput.parentCardTitle.trim()) {
    compactMeta.parentCardTitle = clampString(metaInput.parentCardTitle, 100);
  }
  if (Array.isArray(metaInput.assignments) && metaInput.assignments.length > 0) {
    compactMeta.assignments = metaInput.assignments.slice(0, 15).map((a) => ({
      assigneeUid: sanitizeId(a.assigneeUid),
      assigneeName: clampString(a.assigneeName || 'موظف', 60),
      targetBoardId: sanitizeId(a.targetBoardId),
      targetParentCardId: a.targetParentCardId ? sanitizeId(a.targetParentCardId) : undefined,
      status: a.status,
      updatedAt: a.updatedAt || new Date().toISOString(),
      revisionNote: a.revisionNote ? clampString(a.revisionNote, 200) : undefined,
    }));
  }
  if (Array.isArray(metaInput.comments) && metaInput.comments.length > 0) {
    compactMeta.comments = metaInput.comments.slice(-15).map((c) => ({
      id: sanitizeId(c.id),
      authorUid: sanitizeId(c.authorUid),
      authorName: clampString(c.authorName || 'مستخدم', 60),
      text: clampString(c.text || '', 300),
      mentions: Array.isArray(c.mentions) ? sanitizeIdList(c.mentions, 10) : [],
      attachmentUrl: c.attachmentUrl ? c.attachmentUrl.slice(0, 300) : undefined,
      attachmentName: c.attachmentName ? clampString(c.attachmentName, 80) : undefined,
      createdAt: c.createdAt || new Date().toISOString(),
    }));
  }
  if (Array.isArray(metaInput.tags) && metaInput.tags.length > 0) {
    compactMeta.tags = metaInput.tags
      .map((t) => clampString(t, 40))
      .filter(Boolean)
      .slice(0, 12);
  }
  if (metaInput.revisionNotes && metaInput.revisionNotes.trim()) {
    compactMeta.revisionNotes = clampString(metaInput.revisionNotes, 300);
  }
  if (metaInput.archived) {
    compactMeta.archived = true;
  }
  if (metaInput.orderSpecs && typeof metaInput.orderSpecs === 'object') {
    compactMeta.orderSpecs = metaInput.orderSpecs;
  }
  if (Array.isArray(metaInput.referenceFiles) && metaInput.referenceFiles.length > 0) {
    compactMeta.referenceFiles = metaInput.referenceFiles.slice(0, 15).map((rf) => {
      if (rf.previewUrl && rf.previewUrl.startsWith('data:')) {
        setLocalCardCover(`ref-${rf.id}`, rf.previewUrl);
      }
      if (rf.gofileUrl && rf.gofileUrl.startsWith('data:')) {
        setLocalCardCover(`ref-${rf.id}`, rf.gofileUrl);
      }
      return {
        id: rf.id,
        name: clampString(rf.name || 'ملف', 100),
        fileType: rf.fileType,
        gofileUrl: rf.gofileUrl && !rf.gofileUrl.startsWith('data:') ? rf.gofileUrl.slice(0, 500) : '__LOCAL__',
        previewUrl:
          rf.previewUrl && !rf.previewUrl.startsWith('data:')
            ? rf.previewUrl.slice(0, 500)
            : rf.previewUrl?.startsWith('data:')
            ? '__LOCAL__'
            : undefined,
        size: rf.size,
        uploadedAt: rf.uploadedAt,
      };
    });
  }
  if (metaInput.voiceNoteUrl && metaInput.voiceNoteUrl.trim()) {
    if (metaInput.voiceNoteUrl.startsWith('data:')) {
      setLocalCardCover(`voice-${cardId}`, metaInput.voiceNoteUrl);
      compactMeta.voiceNoteUrl = '__LOCAL__';
    } else if (!metaInput.voiceNoteUrl.startsWith('blob:')) {
      compactMeta.voiceNoteUrl = metaInput.voiceNoteUrl.slice(0, 500);
    }
  }
  if (metaInput.voiceNoteGofileUrl && metaInput.voiceNoteGofileUrl.trim()) {
    if (!metaInput.voiceNoteGofileUrl.startsWith('data:')) {
      compactMeta.voiceNoteGofileUrl = metaInput.voiceNoteGofileUrl.slice(0, 500);
    }
  }
  if (metaInput.assignedDesignerId && metaInput.assignedDesignerId.trim()) {
    compactMeta.assignedDesignerId = sanitizeId(metaInput.assignedDesignerId);
  }
  if (metaInput.assignedDesignerName && metaInput.assignedDesignerName.trim()) {
    compactMeta.assignedDesignerName = clampString(metaInput.assignedDesignerName, 120);
  }
  if (metaInput.createdByUid && metaInput.createdByUid.trim()) {
    compactMeta.createdByUid = sanitizeId(metaInput.createdByUid);
  }
  if (metaInput.createdByName && metaInput.createdByName.trim()) {
    compactMeta.createdByName = clampString(metaInput.createdByName, 120);
  }
  if (metaInput.clientCode && metaInput.clientCode.trim()) {
    compactMeta.clientCode = sanitizeClientCode(metaInput.clientCode);
  }
  if (metaInput.designSubmission && typeof metaInput.designSubmission === 'object') {
    const sub = metaInput.designSubmission;
    if (sub.imageUrl && sub.imageUrl.startsWith('data:')) {
      setLocalCardCover(`design-${cardId}`, sub.imageUrl);
      setLocalCardCover(cardId, sub.imageUrl);
    }
    compactMeta.designSubmission = {
      imageUrl:
        sub.imageUrl && !sub.imageUrl.startsWith('data:')
          ? sub.imageUrl.slice(0, 500)
          : '__LOCAL__',
      gofileUrl:
        sub.gofileUrl && !sub.gofileUrl.startsWith('data:')
          ? sub.gofileUrl.slice(0, 500)
          : '__LOCAL__',
      fileName: clampString(sub.fileName || 'design.jpg', 100),
      submittedByUid: sanitizeId(sub.submittedByUid || 'designer'),
      submittedByName: clampString(sub.submittedByName || 'المصمم', 100),
      submittedAt: sub.submittedAt || new Date().toISOString(),
      notes: sub.notes ? clampString(sub.notes, 300) : undefined,
    };
  }

  const hasMeta = Object.keys(compactMeta).length > 0;
  if (!hasMeta) {
    return cleanBase ? clampString(cleanBase, BLUEPRINT_LIMITS.CARD_DESCRIPTION_MAX) : undefined;
  }

  const metaJson = JSON.stringify(compactMeta);
  const metaBlock = `${CARD_META_MARKER}${metaJson}${CARD_META_SUFFIX}`;
  const maxBaseLen = Math.max(200, BLUEPRINT_LIMITS.CARD_DESCRIPTION_MAX - metaBlock.length - 10);
  const clippedBase = cleanBase.slice(0, maxBaseLen);
  return `${clippedBase}${metaBlock}`;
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
        const { cleanDescription, meta } = unpackCardDescriptionAndMeta(data.description, data, d.id);

        const designImg =
          meta.designSubmission?.imageUrl && meta.designSubmission.imageUrl !== '__LOCAL__'
            ? meta.designSubmission.imageUrl
            : undefined;

        const card: CardModel = {
          id: d.id,
          title: String(data.title || 'مهمة'),
          syncId: typeof data.syncId === 'string' && data.syncId ? data.syncId : d.id,
          clientCode:
            (typeof data.clientCode === 'string' && data.clientCode ? data.clientCode : undefined) ||
            meta.clientCode,
          clientPhone: typeof data.clientPhone === 'string' && data.clientPhone ? data.clientPhone : undefined,
          description: cleanDescription,
          imageUrl: remoteImg || localImg || designImg,
          dueDate: typeof data.dueDate === 'string' ? data.dueDate : undefined,
          priority:
            data.priority === 'low' || data.priority === 'medium' || data.priority === 'high'
              ? data.priority
              : undefined,
          checklist: Array.isArray(data.checklist) ? (data.checklist as ChecklistItem[]) : [],
          subCards: Array.isArray(data.subCards) ? (data.subCards as CardModel[]) : [],
          completed: Boolean(data.completed),
          taskStatus: meta.taskStatus,
          lifecycleStatus: meta.lifecycleStatus,
          isParentCard: meta.isParentCard,
          isDefaultInbox: meta.isDefaultInbox,
          parentCardId: meta.parentCardId,
          parentCardTitle: meta.parentCardTitle,
          assignments: meta.assignments,
          comments: meta.comments,
          tags: meta.tags,
          revisionNotes: meta.revisionNotes,
          archived: meta.archived,
          orderSpecs: meta.orderSpecs,
          referenceFiles: meta.referenceFiles,
          voiceNoteUrl: meta.voiceNoteUrl,
          voiceNoteGofileUrl: meta.voiceNoteGofileUrl,
          assignedDesignerId: meta.assignedDesignerId,
          assignedDesignerName: meta.assignedDesignerName,
          createdByUid: meta.createdByUid,
          createdByName: meta.createdByName,
          designSubmission: meta.designSubmission,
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
      if (isTransientFirestoreConnectionError(error)) {
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        else throw wrapped;
      }
    }
  );
}

// ---- Finishing Categories Subscriptions & Admin Mutations (Stored inside `departments` collection for 100% compatibility with live Firestore rules) ----
function fitOptionsIntoDepartmentDescription(options: string[]): string {
  const cleaned = options
    .map((o) => clampString(o, 80))
    .filter(Boolean);
  const fitted: string[] = [];
  for (const opt of cleaned) {
    const candidate = [...fitted, opt];
    if (JSON.stringify(candidate).length <= 495) {
      fitted.push(opt);
    } else {
      break;
    }
  }
  return JSON.stringify(fitted);
}

function parseOptionsFromDepartmentDescription(desc: unknown): string[] {
  if (typeof desc !== 'string' || !desc.trim()) return [];
  try {
    const parsed = JSON.parse(desc);
    if (Array.isArray(parsed)) {
      return parsed.filter((o): o is string => typeof o === 'string' && Boolean(o.trim()));
    }
  } catch {
    return desc
      .split(/\r?\n|،|,/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function parseFinishingOrderFromColor(color: unknown, fallback: number): number {
  if (typeof color === 'string' && color.startsWith(FINISHING_COLOR_PREFIX)) {
    const num = Number.parseInt(color.slice(FINISHING_COLOR_PREFIX.length), 10);
    if (!Number.isNaN(num) && num >= 0) return num;
  }
  return fallback;
}

export function subscribeFinishingCategories(
  isAdmin: boolean,
  onData: (categories: FinishingCategoryRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'departments';
  const q = query(collection(db, path), limit(50));
  let seededOnce = false;
  return onSnapshot(
    q,
    async (snapshot) => {
      const finishingDocs = snapshot.docs.filter((d) => {
        const data = d.data();
        return (
          d.id.startsWith(FINISHING_DEPT_PREFIX) ||
          (typeof data.color === 'string' && data.color.startsWith(FINISHING_COLOR_PREFIX))
        );
      });

      if (finishingDocs.length === 0) {
        onData(DEFAULT_FINISHING_CATEGORIES);
        if (isAdmin && !seededOnce && auth.currentUser) {
          seededOnce = true;
          try {
            const batch = writeBatch(db);
            DEFAULT_FINISHING_CATEGORIES.forEach((cat) => {
              const docId = `${FINISHING_DEPT_PREFIX}${sanitizeId(cat.id)}`;
              batch.set(doc(db, 'departments', docId), {
                name: clampString(cat.name, 100) || 'تصنيف تشطيب',
                color: clampString(`${FINISHING_COLOR_PREFIX}${cat.order}`, 30),
                description: fitOptionsIntoDepartmentDescription(cat.options),
                createdBy: auth.currentUser?.uid || 'admin',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            });
            await batch.commit();
          } catch {
            // fallback to DEFAULT_FINISHING_CATEGORIES already provided
          }
        }
        return;
      }

      const items: FinishingCategoryRecord[] = finishingDocs.map((d, idx) => {
        const data = d.data();
        const rawId = d.id.startsWith(FINISHING_DEPT_PREFIX)
          ? d.id.slice(FINISHING_DEPT_PREFIX.length)
          : d.id;
        return {
          id: rawId,
          name: String(data.name || 'تصنيف تشطيب'),
          options: parseOptionsFromDepartmentDescription(data.description),
          order: parseFinishingOrderFromColor(data.color, idx + 1),
          createdBy: String(data.createdBy || ''),
          createdAt: timestampToIso(data.createdAt),
        };
      });
      items.sort((a, b) => a.order - b.order);
      onData(items);
    },
    (error) => {
      onData(DEFAULT_FINISHING_CATEGORIES);
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
      }
    }
  );
}

export async function saveFinishingCategoryInFirestore(
  adminUid: string,
  input: { id?: string; name: string; options: string[]; order?: number }
): Promise<string> {
  const rawCatId = input.id
    ? sanitizeId(input.id.replace(/^finishing_cat_/, ''))
    : sanitizeId(`fin-${uuidv4().slice(0, 8)}`);
  const docId = sanitizeId(`${FINISHING_DEPT_PREFIX}${rawCatId}`);
  const path = `departments/${docId}`;
  const orderNum = typeof input.order === 'number' ? Math.max(1, Math.round(input.order)) : 1;
  const colorField = clampString(`${FINISHING_COLOR_PREFIX}${orderNum}`, 30);
  const descField = fitOptionsIntoDepartmentDescription(input.options);
  const cleanName = clampString(input.name || 'تصنيف تشطيب', 100) || 'تصنيف تشطيب';

  try {
    const ref = doc(db, 'departments', docId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: cleanName,
        color: colorField,
        description: descField,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        name: cleanName,
        color: colorField,
        description: descField,
        createdBy: auth.currentUser?.uid || sanitizeId(adminUid),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return rawCatId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteFinishingCategoryFromFirestore(categoryId: string): Promise<void> {
  const rawCatId = sanitizeId(categoryId.replace(/^finishing_cat_/, ''));
  const docId = sanitizeId(`${FINISHING_DEPT_PREFIX}${rawCatId}`);
  const path = `departments/${docId}`;
  try {
    await deleteDoc(doc(db, 'departments', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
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

export async function ensureEmployeePersonalBoardAndInbox(
  uid: string,
  displayName: string,
  adminUid?: string
): Promise<{ personalBoardId: string; inboxParentCardId: string }> {
  const cleanUid = sanitizeId(uid);
  const personalBoardId = getPersonalBoardIdForUser(cleanUid);
  const inboxParentCardId = getInboxParentCardIdForUser(cleanUid);
  const cleanName = clampString(displayName || 'موظف', 80) || 'موظف';
  const boardRef = doc(db, 'boards', personalBoardId);
  const inboxCardRef = doc(db, 'boards', personalBoardId, 'cards', inboxParentCardId);

  const visibleUids = sanitizeIdList(
    [cleanUid, adminUid || auth.currentUser?.uid || ''].filter(Boolean),
    200
  );
  const colInboxId = 'col-inbox';
  const colWorkingId = 'col-working';
  const colCompletedId = 'col-completed';

  const personalVis: VisibilityConfig = {
    visibilityMode: 'restricted',
    allowedDepartmentIds: [],
    deniedDepartmentIds: [],
    allowedUserIds: visibleUids,
    deniedUserIds: [],
  };

  const defaultCols: ColumnMeta[] = [
    { id: colInboxId, title: 'المهام الواردة', ...personalVis },
    { id: colWorkingId, title: 'قيد التنفيذ والمراجعة', ...personalVis },
    { id: colCompletedId, title: 'مكتملة', ...personalVis },
  ].map((c) => parseColumnMeta(c as unknown as Record<string, unknown>));

  const [existingBoardSnap, existingInboxSnap] = await Promise.all([
    getDoc(boardRef).catch(() => null),
    getDoc(inboxCardRef).catch(() => null),
  ]);

  const batch = writeBatch(db);
  if (!existingBoardSnap || !existingBoardSnap.exists()) {
    batch.set(boardRef, {
      title: clampString(`بورد - ${cleanName}`, BLUEPRINT_LIMITS.BOARD_TITLE_MAX),
      boardKind: 'standard',
      isFixed: false,
      columns: defaultCols.map(sanitizeColumnMeta),
      visibilityMode: 'restricted',
      allowedDepartmentIds: [],
      deniedDepartmentIds: [],
      allowedUserIds: visibleUids,
      deniedUserIds: [],
      visibleTo: visibleUids,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(boardRef, {
      allowedUserIds: visibleUids,
      visibleTo: visibleUids,
      updatedAt: serverTimestamp(),
    });
  }

  const inboxParentCard: CardModel = {
    id: inboxParentCardId,
    title: 'المهام الواردة',
    description: 'كارت الأب الافتراضي لاستقبال جميع المهام المسندة والواردة للموظف.',
    isParentCard: true,
    isDefaultInbox: true,
    subCards: [],
    checklist: [],
    completed: false,
    ...personalVis,
    createdAt: new Date().toISOString(),
  };

  if (!existingInboxSnap || !existingInboxSnap.exists()) {
    batch.set(
      inboxCardRef,
      buildCardCreatePayload(personalBoardId, colInboxId, 0, inboxParentCard, visibleUids)
    );
  } else {
    batch.update(inboxCardRef, {
      allowedUserIds: visibleUids,
      visibleTo: visibleUids,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return { personalBoardId, inboxParentCardId };
}

export async function adminCreateUserInSystem(
  adminUid: string,
  input: {
    displayName: string;
    email: string;
    password: string;
    role: UserRole;
    jobRole?: EnterpriseJobRole;
    departmentIds: string[];
    permissions: UserPermissions;
    boardAccess?: Record<string, BoardAccessType>;
    allowedParentCardIds?: string[];
    mustChangePassword?: boolean;
  }
): Promise<AdminCreateUserResult> {
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanName = clampString(input.displayName || cleanEmail.split('@')[0] || 'مستخدم', 120) || 'مستخدم';
  const cleanDepts = extractCleanDepartmentIds(input.departmentIds);
  const cleanPerms = parsePermissions(input.permissions);
  const cleanBoardAccess = parseBoardAccess(input.boardAccess);
  const resolvedJobRole: EnterpriseJobRole =
    input.jobRole || parseJobRoleFromDepartmentIds(cleanDepts, input.role, cleanDepts);
  const mustChangePwd = input.mustChangePassword !== undefined ? input.mustChangePassword : true;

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

    const personalBoardId = getPersonalBoardIdForUser(newUid);
    const inboxParentCardId = getInboxParentCardIdForUser(newUid);
    const mergedBoardAccess: Record<string, BoardAccessType> = {
      ...cleanBoardAccess,
      [personalBoardId]: resolvedJobRole === 'sales' || input.role === 'admin' ? 'edit' : 'view',
    };
    const mergedAllowedParents = sanitizeIdList(
      [...(input.allowedParentCardIds || []), inboxParentCardId],
      25
    );
    const encodedDepts = encodeBoardAccessInDepartments(cleanDepts, mergedBoardAccess, {
      allowedParentCardIds: mergedAllowedParents,
      mustChangePassword: mustChangePwd,
      jobRole: resolvedJobRole,
    });

    // Atomic batch transaction: create managedUser + personal Board + default "المهام الواردة" parent card
    const visibleUids = sanitizeIdList([newUid, adminUid], 200);
    const personalVis: VisibilityConfig = {
      visibilityMode: 'restricted',
      allowedDepartmentIds: [],
      deniedDepartmentIds: [],
      allowedUserIds: visibleUids,
      deniedUserIds: [],
    };
    const colInboxId = 'col-inbox';
    const defaultCols: ColumnMeta[] = [
      { id: colInboxId, title: 'المهام الواردة', ...personalVis },
      { id: 'col-working', title: 'قيد التنفيذ والمراجعة', ...personalVis },
      { id: 'col-completed', title: 'مكتملة', ...personalVis },
    ].map((c) => parseColumnMeta(c as unknown as Record<string, unknown>));

    const inboxParentCard: CardModel = {
      id: inboxParentCardId,
      title: 'المهام الواردة',
      description: 'كارت الأب الافتراضي لاستقبال جميع المهام المسندة والواردة للموظف.',
      isParentCard: true,
      isDefaultInbox: true,
      subCards: [],
      checklist: [],
      completed: false,
      ...personalVis,
      createdAt: new Date().toISOString(),
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'managedUsers', newUid), {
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
      batch.set(doc(db, 'admins', newUid), {
        uid: newUid,
        email: cleanEmail,
        displayName: cleanName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'boards', personalBoardId), {
      title: clampString(`بورد - ${cleanName}`, BLUEPRINT_LIMITS.BOARD_TITLE_MAX),
      boardKind: 'standard',
      isFixed: false,
      columns: defaultCols.map(sanitizeColumnMeta),
      visibilityMode: 'restricted',
      allowedDepartmentIds: [],
      deniedDepartmentIds: [],
      allowedUserIds: visibleUids,
      deniedUserIds: [],
      visibleTo: visibleUids,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(
      doc(db, 'boards', personalBoardId, 'cards', inboxParentCardId),
      buildCardCreatePayload(personalBoardId, colInboxId, 0, inboxParentCard, visibleUids)
    );

    await batch.commit();

    await sendNotificationInFirestore(newUid, {
      title: 'تم إنشاء حسابك وبوردك الشخصي في إدارة مهام شوشة',
      message: `تم إنشاء بوردك الشخصي (بورد - ${cleanName}) وكارت الأب الافتراضي (المهام الواردة) تلقائياً.`,
      type: 'permission',
      relatedBoardId: personalBoardId,
      relatedCardId: inboxParentCardId,
    });

    return { status: 'created', uid: newUid };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed' || code === 'auth/email-already-in-use') {
      const encodedDepts = encodeBoardAccessInDepartments(cleanDepts, cleanBoardAccess, {
        allowedParentCardIds: input.allowedParentCardIds || [],
        mustChangePassword: mustChangePwd,
        jobRole: resolvedJobRole,
      });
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
            ? 'تم حفظ صلاحيات المستخدم كدعوة، ولتفعيل إنشاء الحسابات بالباسوورد يرجى تفعيل Email/Password من إعدادات Firebase Authentication.'
            : 'هذا البريد مسجل مسبقاً في Firebase Auth؛ تم حفظ الصلاحيات والأقسام وكروت الأب المسموحة كدعوة تُطبّق فور تسجيل دخوله.',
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
    jobRole?: EnterpriseJobRole;
    departmentIds?: string[];
    permissions?: UserPermissions;
    boardAccess?: Record<string, BoardAccessType>;
    allowedParentCardIds?: string[];
    mustChangePassword?: boolean;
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
  if (
    updates.departmentIds !== undefined ||
    updates.boardAccess !== undefined ||
    updates.allowedParentCardIds !== undefined ||
    updates.mustChangePassword !== undefined ||
    updates.jobRole !== undefined
  ) {
    let baseDepts = updates.departmentIds;
    let baseBoardAccess = updates.boardAccess;
    let baseAllowedParents = updates.allowedParentCardIds;
    let baseMustChangePwd = updates.mustChangePassword;
    let baseJobRole = updates.jobRole;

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
        if (baseAllowedParents === undefined) {
          baseAllowedParents = parseAllowedParentCardIds(data.departmentIds, data.allowedParentCardIds);
        }
        if (baseMustChangePwd === undefined) {
          baseMustChangePwd = parseMustChangePassword(data.departmentIds, data.mustChangePassword);
        }
        if (baseJobRole === undefined) {
          baseJobRole = parseJobRoleFromDepartmentIds(
            data.departmentIds,
            updates.role || (data.role as UserRole),
            baseDepts
          );
        }
      }
    } catch {
      // use provided fields
    }

    payload.departmentIds = encodeBoardAccessInDepartments(
      baseDepts || [],
      parseBoardAccess(baseBoardAccess),
      {
        allowedParentCardIds: baseAllowedParents,
        mustChangePassword: baseMustChangePwd,
        jobRole: baseJobRole,
      }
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
    // Non-admin users may not have cross-user notification write permission in strict rules; ignore gracefully
    if (auth.currentUser && isBootstrappedAdminEmail(auth.currentUser.email)) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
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

    // 3. Ensure Designers department exists
    const designDeptRef = doc(db, 'departments', 'dept-design');
    const designDeptSnap = await getDoc(designDeptRef);
    if (!designDeptSnap.exists()) {
      await setDoc(designDeptRef, {
        name: 'المصممين',
        color: 'purple',
        description: 'فريق التصميم وتجهيز الملفات الطباعية',
        createdBy: auth.currentUser?.uid || 'admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 4. Ensure Sales Board (بورد السيلز) and Designers Board (بورد المصممين) exist unless explicitly tombstoned
    const salesBoardRef = doc(db, 'boards', FIXED_SALES_BOARD_ID);
    const salesBoardSnap = await getDoc(salesBoardRef);
    if (!salesBoardSnap.exists()) {
      const salesVis: VisibilityConfig = {
        visibilityMode: 'system',
        allowedDepartmentIds: ['dept-sales'],
        deniedDepartmentIds: [],
        allowedUserIds: [],
        deniedUserIds: [],
      };
      const salesVisibleTo = computeBoardVisibleTo(salesVis, allUsers, auth.currentUser?.uid, FIXED_SALES_BOARD_ID);
      const salesCols: ColumnMeta[] = [
        { id: 'sales-col-drafts', title: 'مسودات وطلبات جديدة', ...EMPTY_VISIBILITY },
        { id: 'sales-col-in-design', title: 'تم الإرسال للمصمم', ...EMPTY_VISIBILITY },
        { id: 'sales-col-design-ready', title: 'تم استلام التصميم', ...EMPTY_VISIBILITY },
        { id: 'sales-col-production', title: 'قيد الطباعة والتسليم', ...EMPTY_VISIBILITY },
      ].map((c) => parseColumnMeta(c as unknown as Record<string, unknown>));

      await setDoc(salesBoardRef, {
        title: 'بورد السيلز',
        boardKind: 'standard',
        isFixed: false,
        columns: salesCols.map(sanitizeColumnMeta),
        visibilityMode: 'system',
        allowedDepartmentIds: ['dept-sales'],
        deniedDepartmentIds: [],
        allowedUserIds: [],
        deniedUserIds: [],
        visibleTo: salesVisibleTo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const designersBoardRef = doc(db, 'boards', FIXED_DESIGNERS_BOARD_ID);
    const designersBoardSnap = await getDoc(designersBoardRef);
    if (!designersBoardSnap.exists()) {
      const designersVis: VisibilityConfig = {
        visibilityMode: 'system',
        allowedDepartmentIds: ['dept-design', 'dept-sales'],
        deniedDepartmentIds: [],
        allowedUserIds: [],
        deniedUserIds: [],
      };
      const designersVisibleTo = computeBoardVisibleTo(
        designersVis,
        allUsers,
        auth.currentUser?.uid,
        FIXED_DESIGNERS_BOARD_ID
      );
      const designersCols: ColumnMeta[] = [
        { id: 'design-col-new', title: 'طلبات تصميم جديدة', ...EMPTY_VISIBILITY },
        { id: 'design-col-working', title: 'جاري التصميم', ...EMPTY_VISIBILITY },
        { id: 'design-col-submitted', title: 'تم إرسال التصميم', ...EMPTY_VISIBILITY },
      ].map((c) => parseColumnMeta(c as unknown as Record<string, unknown>));

      await setDoc(designersBoardRef, {
        title: 'بورد المصممين',
        boardKind: 'standard',
        isFixed: false,
        columns: designersCols.map(sanitizeColumnMeta),
        visibilityMode: 'system',
        allowedDepartmentIds: ['dept-design', 'dept-sales'],
        deniedDepartmentIds: [],
        allowedUserIds: [],
        deniedUserIds: [],
        visibleTo: designersVisibleTo,
        createdAt: serverTimestamp(),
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

  // Pack description + Sales/Designer/Enterprise metadata into `description` so the document strictly adheres to the 23 allowed keys in live `isValidCard`
  const packedDesc = packCardDescriptionWithMeta(
    card.description,
    {
      taskStatus: card.taskStatus,
      lifecycleStatus: card.lifecycleStatus,
      isParentCard: card.isParentCard,
      isDefaultInbox: card.isDefaultInbox,
      parentCardId: card.parentCardId,
      parentCardTitle: card.parentCardTitle,
      assignments: card.assignments,
      comments: card.comments,
      tags: card.tags,
      revisionNotes: card.revisionNotes,
      archived: card.archived,
      orderSpecs: card.orderSpecs,
      referenceFiles: card.referenceFiles,
      voiceNoteUrl: card.voiceNoteUrl,
      voiceNoteGofileUrl: card.voiceNoteGofileUrl,
      assignedDesignerId: card.assignedDesignerId,
      assignedDesignerName: card.assignedDesignerName,
      createdByUid: card.createdByUid,
      createdByName: card.createdByName,
      designSubmission: card.designSubmission,
      clientCode: cleanCode,
    },
    cleanCardId
  );
  if (packedDesc) {
    payload.description = packedDesc;
  }

  if (card.imageUrl) {
    if (/^https?:\/\//i.test(card.imageUrl) && card.imageUrl.length <= 2048) {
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
  if (card.syncId) {
    payload.syncId = sanitizeId(card.syncId);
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

function hasEmbeddedMetaFieldInUpdates(updates: Partial<CardModel>): boolean {
  return (
    'taskStatus' in updates ||
    'lifecycleStatus' in updates ||
    'isParentCard' in updates ||
    'isDefaultInbox' in updates ||
    'parentCardId' in updates ||
    'parentCardTitle' in updates ||
    'assignments' in updates ||
    'comments' in updates ||
    'tags' in updates ||
    'revisionNotes' in updates ||
    'archived' in updates ||
    'orderSpecs' in updates ||
    'referenceFiles' in updates ||
    'voiceNoteUrl' in updates ||
    'voiceNoteGofileUrl' in updates ||
    'assignedDesignerId' in updates ||
    'assignedDesignerName' in updates ||
    'createdByUid' in updates ||
    'createdByName' in updates ||
    'designSubmission' in updates ||
    'clientCode' in updates
  );
}

function applyCardContentUpdatesToPayload(
  payload: Record<string, unknown>,
  updates: Partial<CardModel>,
  cardIdForLocalCover: string,
  baseCard?: CardModel
): void {
  if ('title' in updates && updates.title !== undefined) {
    payload.title = clampString(updates.title || 'مهمة', BLUEPRINT_LIMITS.CARD_TITLE_MAX) || 'مهمة';
  }
  if ('clientPhone' in updates) {
    payload.clientPhone =
      updates.clientPhone && updates.clientPhone.trim()
        ? clampString(updates.clientPhone, BLUEPRINT_LIMITS.CLIENT_PHONE_MAX)
        : deleteField();
  }

  const touchesMeta = hasEmbeddedMetaFieldInUpdates(updates);
  const existingHasMeta = Boolean(
    baseCard &&
      (baseCard.taskStatus ||
        baseCard.lifecycleStatus ||
        baseCard.isParentCard ||
        baseCard.isDefaultInbox ||
        baseCard.parentCardId ||
        (baseCard.assignments && baseCard.assignments.length > 0) ||
        (baseCard.comments && baseCard.comments.length > 0) ||
        (baseCard.tags && baseCard.tags.length > 0) ||
        baseCard.revisionNotes ||
        baseCard.archived ||
        baseCard.orderSpecs ||
        (baseCard.referenceFiles && baseCard.referenceFiles.length > 0) ||
        baseCard.voiceNoteUrl ||
        baseCard.voiceNoteGofileUrl ||
        baseCard.assignedDesignerId ||
        baseCard.designSubmission ||
        baseCard.clientCode)
  );

  if ('description' in updates || touchesMeta || existingHasMeta) {
    const mergedDesc =
      'description' in updates ? updates.description : baseCard?.description;
    const mergedMeta: EmbeddedCardMeta = {
      taskStatus: 'taskStatus' in updates ? updates.taskStatus : baseCard?.taskStatus,
      lifecycleStatus: 'lifecycleStatus' in updates ? updates.lifecycleStatus : baseCard?.lifecycleStatus,
      isParentCard: 'isParentCard' in updates ? updates.isParentCard : baseCard?.isParentCard,
      isDefaultInbox: 'isDefaultInbox' in updates ? updates.isDefaultInbox : baseCard?.isDefaultInbox,
      parentCardId: 'parentCardId' in updates ? updates.parentCardId : baseCard?.parentCardId,
      parentCardTitle: 'parentCardTitle' in updates ? updates.parentCardTitle : baseCard?.parentCardTitle,
      assignments: 'assignments' in updates ? updates.assignments : baseCard?.assignments,
      comments: 'comments' in updates ? updates.comments : baseCard?.comments,
      tags: 'tags' in updates ? updates.tags : baseCard?.tags,
      revisionNotes: 'revisionNotes' in updates ? updates.revisionNotes : baseCard?.revisionNotes,
      archived: 'archived' in updates ? updates.archived : baseCard?.archived,
      orderSpecs: 'orderSpecs' in updates ? updates.orderSpecs : baseCard?.orderSpecs,
      referenceFiles:
        'referenceFiles' in updates ? updates.referenceFiles : baseCard?.referenceFiles,
      voiceNoteUrl: 'voiceNoteUrl' in updates ? updates.voiceNoteUrl : baseCard?.voiceNoteUrl,
      voiceNoteGofileUrl:
        'voiceNoteGofileUrl' in updates
          ? updates.voiceNoteGofileUrl
          : baseCard?.voiceNoteGofileUrl,
      assignedDesignerId:
        'assignedDesignerId' in updates
          ? updates.assignedDesignerId
          : baseCard?.assignedDesignerId,
      assignedDesignerName:
        'assignedDesignerName' in updates
          ? updates.assignedDesignerName
          : baseCard?.assignedDesignerName,
      createdByUid: 'createdByUid' in updates ? updates.createdByUid : baseCard?.createdByUid,
      createdByName: 'createdByName' in updates ? updates.createdByName : baseCard?.createdByName,
      designSubmission:
        'designSubmission' in updates ? updates.designSubmission : baseCard?.designSubmission,
      clientCode: 'clientCode' in updates ? updates.clientCode : baseCard?.clientCode,
    };
    const packed = packCardDescriptionWithMeta(mergedDesc, mergedMeta, cardIdForLocalCover);
    payload.description = packed ? packed : deleteField();
  }

  if ('imageUrl' in updates) {
    if (!updates.imageUrl) {
      setLocalCardCover(cardIdForLocalCover, undefined);
      payload.imageUrl = deleteField();
    } else if (/^https?:\/\//i.test(updates.imageUrl) && updates.imageUrl.length <= 2048) {
      payload.imageUrl = updates.imageUrl;
      setLocalCardCover(cardIdForLocalCover, undefined);
    } else if (updates.imageUrl.startsWith('data:image/')) {
      setLocalCardCover(cardIdForLocalCover, updates.imageUrl);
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
}

export async function updateCardInFirestore(
  boardId: string,
  cardId: string,
  updates: Partial<CardModel>,
  currentCard?: CardModel
): Promise<void> {
  const cleanBoardId = sanitizeId(boardId);
  const cleanCardId = sanitizeId(cardId);
  const path = `boards/${cleanBoardId}/cards/${cleanCardId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  let resolvedBaseCard = currentCard;
  if (!resolvedBaseCard && (hasEmbeddedMetaFieldInUpdates(updates) || 'description' in updates)) {
    try {
      const snap = await getDoc(doc(db, 'boards', cleanBoardId, 'cards', cleanCardId));
      if (snap.exists()) {
        const dData = snap.data() as Record<string, unknown>;
        const { cleanDescription, meta } = unpackCardDescriptionAndMeta(
          dData.description,
          dData,
          cleanCardId
        );
        resolvedBaseCard = {
          id: cleanCardId,
          title: String(dData.title || 'مهمة'),
          description: cleanDescription,
          createdAt: new Date().toISOString(),
          ...meta,
        };
      }
    } catch {
      // proceed with provided updates
    }
  }

  applyCardContentUpdatesToPayload(payload, updates, cleanCardId, resolvedBaseCard);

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
  await updateCardInFirestore(boardId, cardId, updates, currentCard);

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

        const data = d.data() as Record<string, unknown>;
        const cardTitle = String(data.title || '').trim().toLowerCase();
        const cardSyncId = typeof data.syncId === 'string' ? data.syncId : d.id;

        const matchesIdOrSyncId =
          d.id === cleanCardId || Boolean(targetSyncId && cardSyncId && cardSyncId === targetSyncId);
        const matchesTitle = Boolean(
          cleanCurrentTitle &&
          (cardTitle === cleanCurrentTitle || (cleanNewTitle && cardTitle === cleanNewTitle))
        );

        if (matchesIdOrSyncId || matchesTitle) {
          const { cleanDescription, meta } = unpackCardDescriptionAndMeta(
            data.description,
            data,
            d.id
          );
          const siblingBaseCard: CardModel = {
            ...currentCard,
            id: d.id,
            description: cleanDescription,
            ...meta,
          };
          const siblingPayload: Record<string, unknown> = {
            updatedAt: serverTimestamp(),
          };
          applyCardContentUpdatesToPayload(siblingPayload, updates, d.id, siblingBaseCard);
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
 * Dispatches a Sales task (either newly created or from a saved draft) to a specific Designer
 * on the Designers Board (بورد المصممين) AND into the Designer's personal board ("المهام الواردة"),
 * so ONLY that selected designer (plus creator & admin) can see it,
 * and sends a real-time notification + Web Push to that designer's account.
 */
export async function dispatchSalesTaskToDesignerInFirestore(params: {
  card: CardModel;
  salesBoardId: string;
  designer: { uid: string; displayName: string };
  sender: { uid: string; displayName: string };
  allBoards: FirestoreBoardRecord[];
}): Promise<{ designersBoardId: string; cardId: string }> {
  const { card, salesBoardId, designer, sender, allBoards } = params;
  const cleanCardId = sanitizeId(card.id);
  const cleanSalesBoardId = sanitizeId(salesBoardId);

  // Find Designers board (or fallback to FIXED_DESIGNERS_BOARD_ID)
  const designersBoard =
    allBoards.find((b) => isDesignersBoard(b)) ||
    allBoards.find((b) => b.id === FIXED_DESIGNERS_BOARD_ID);
  const designersBoardId = designersBoard ? designersBoard.id : FIXED_DESIGNERS_BOARD_ID;
  const targetColId = designersBoard?.columns[0]?.id || 'design-col-new';

  const designerPersonalBoardId = getPersonalBoardIdForUser(designer.uid);
  const designerInboxParentCardId = getInboxParentCardIdForUser(designer.uid);

  const currentUid = auth.currentUser?.uid || sender.uid;
  const allowedUsers = sanitizeIdList([designer.uid, sender.uid, currentUid], 200);
  const assignments: TaskAssignmentRecord[] = [
    {
      assigneeUid: designer.uid,
      assigneeName: designer.displayName,
      targetBoardId: designerPersonalBoardId,
      targetParentCardId: designerInboxParentCardId,
      status: 'new',
      updatedAt: new Date().toISOString(),
    },
  ];

  const designerCard: CardModel = {
    ...card,
    id: cleanCardId,
    syncId: card.syncId || cleanCardId,
    taskStatus: 'sent_to_designer',
    lifecycleStatus: 'new',
    assignments,
    parentCardId: card.parentCardId || designerInboxParentCardId,
    assignedDesignerId: designer.uid,
    assignedDesignerName: designer.displayName,
    createdByUid: card.createdByUid || sender.uid,
    createdByName: card.createdByName || sender.displayName,
    visibilityMode: 'restricted',
    allowedDepartmentIds: [],
    deniedDepartmentIds: [],
    allowedUserIds: allowedUsers,
    deniedUserIds: [],
  };

  // 1. Update or create the card on the Sales board
  const salesBoard = allBoards.find((b) => b.id === cleanSalesBoardId);
  const salesDesignCol =
    salesBoard?.columns.find(
      (c) => c.id === 'sales-col-in-design' || c.title.includes('مصمم') || c.title.includes('تصميم')
    ) || salesBoard?.columns[0];
  const salesColId = salesDesignCol?.id || 'sales-col-in-design';
  const salesCardRef = doc(db, 'boards', cleanSalesBoardId, 'cards', cleanCardId);

  try {
    const existingSalesSnap = await getDoc(salesCardRef);
    if (existingSalesSnap.exists()) {
      await updateCardInFirestore(cleanSalesBoardId, cleanCardId, designerCard, card);
    } else {
      await setDoc(
        salesCardRef,
        buildCardCreatePayload(cleanSalesBoardId, salesColId, 1, designerCard, allowedUsers)
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `boards/${cleanSalesBoardId}/cards/${cleanCardId}`);
  }

  // 2. Create/update the card on the Designers board restricted strictly to the chosen Designer (and creator)
  if (designersBoardId !== cleanSalesBoardId) {
    const cleanDesignersBoardId = sanitizeId(designersBoardId);
    const designersCardRef = doc(db, 'boards', cleanDesignersBoardId, 'cards', cleanCardId);
    try {
      const existingDesignerSnap = await getDoc(designersCardRef);
      if (existingDesignerSnap.exists()) {
        await updateCardInFirestore(cleanDesignersBoardId, cleanCardId, designerCard, card);
      } else {
        await setDoc(
          designersCardRef,
          buildCardCreatePayload(cleanDesignersBoardId, targetColId, 1, designerCard, allowedUsers)
        );
      }
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `boards/${cleanDesignersBoardId}/cards/${cleanCardId}`
      );
    }
  }

  // 3. Also ensure the task appears in the Designer's personal board under "المهام الواردة"
  try {
    const personalBoardSnap = await getDoc(doc(db, 'boards', designerPersonalBoardId));
    if (personalBoardSnap.exists()) {
      const pCardRef = doc(db, 'boards', designerPersonalBoardId, 'cards', cleanCardId);
      const inboxCardForDesigner: CardModel = {
        ...designerCard,
        parentCardId: designerInboxParentCardId,
        parentCardTitle: 'المهام الواردة',
      };
      await setDoc(
        pCardRef,
        buildCardCreatePayload(designerPersonalBoardId, 'col-inbox', 1, inboxCardForDesigner, allowedUsers),
        { merge: true }
      );
    }
  } catch {
    // non-fatal if personal board not yet provisioned
  }

  // 4. Send enterprise notification to the assigned Designer
  await dispatchEnterpriseNotification({
    eventType: 'task_assigned',
    actorUid: sender.uid,
    recipientUids: [designer.uid],
    title: `مهمة جديدة مسندة إليك: ${clampString(card.title, 80)}`,
    message: `أرسل لك (${sender.displayName}) مهمة جديدة في (المهام الواردة)${
      card.clientCode ? ` للعميل (${card.clientCode})` : ''
    }. افتح المهمة لبدء التنفيذ أو رفع التصميم.`,
    relatedBoardId: designersBoardId,
    relatedCardId: cleanCardId,
    dedupeKey: `assign_${cleanCardId}_${designer.uid}`,
  });

  await logWorkspaceActivity({
    actorUid: sender.uid,
    actorName: sender.displayName,
    action: 'توجيه مهمة مبيعات لمصمم',
    targetType: 'task',
    targetId: cleanCardId,
    details: `تم إسناد المهمة "${card.title}" إلى المصمم (${designer.displayName})`,
  });

  return { designersBoardId, cardId: cleanCardId };
}

/**
 * Allows the assigned Designer to submit the finished design image (uploaded via ImgBB)
 * without modifying any other order specifications, syncs it back to the Sales board,
 * moves lifecycleStatus to `in_review` (للمراجعة), and notifies the Sales creator & Admin.
 */
export async function submitDesignerDesignInFirestore(params: {
  boardId: string;
  cardId: string;
  currentCard: CardModel;
  submission: DesignSubmissionRecord;
  allBoards: FirestoreBoardRecord[];
}): Promise<void> {
  const { boardId, cardId, currentCard, submission, allBoards } = params;
  const updatedAssignments: TaskAssignmentRecord[] = (currentCard.assignments || []).map((a) =>
    a.assigneeUid === submission.submittedByUid
      ? { ...a, status: 'in_review' as TaskLifecycleStatus, updatedAt: new Date().toISOString() }
      : a
  );
  const updates: Partial<CardModel> = {
    designSubmission: submission,
    taskStatus: 'design_submitted',
    lifecycleStatus: 'in_review',
    assignments: updatedAssignments.length > 0 ? updatedAssignments : currentCard.assignments,
    imageUrl: submission.imageUrl || submission.gofileUrl || currentCard.imageUrl,
  };

  await updateCardAndSyncSiblingsInFirestore(boardId, cardId, updates, currentCard, allBoards);

  if (currentCard.createdByUid && currentCard.createdByUid !== submission.submittedByUid) {
    await dispatchEnterpriseNotification({
      eventType: 'task_in_review',
      actorUid: submission.submittedByUid,
      recipientUids: [currentCard.createdByUid],
      title: `للمراجعة - تم إرسال التصميم: ${clampString(currentCard.title, 80)}`,
      message: `قام المصمم (${submission.submittedByName}) برفع التصميم النهائي وإرساله للمراجعة والاعتماد.`,
      relatedBoardId: boardId,
      relatedCardId: cardId,
      dedupeKey: `review_${cardId}_${Date.now().toString().slice(0, -4)}`,
    });
  }

  await logWorkspaceActivity({
    actorUid: submission.submittedByUid,
    actorName: submission.submittedByName,
    action: 'إرسال المهمة للمراجعة مع التصميم',
    targetType: 'task',
    targetId: cardId,
    details: `تم رفع التصميم وتحويل حالة المهمة "${currentCard.title}" إلى للمراجعة`,
  });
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
  try {
    const q = isAdmin
      ? query(collection(db, 'boards', cleanBoardId, 'cards'), limit(200))
      : query(collection(db, 'boards', cleanBoardId, 'cards'), where('visibleTo', 'array-contains', uid), limit(200));
    const snap = await getDocs(q);
    return snap.size;
  } catch {
    return 0;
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

// ============================================================================
// ENTERPRISE RBAC, STRICT VISIBILITY, TASK ROUTING, LIFECYCLE, NOTIFICATIONS,
// WEB PUSH, ACTIVITY LOG, AND DATABASE BACKUP & ROLLBACK
// ============================================================================

/**
 * Checks whether a user is explicitly allowed to see a Parent Card (`كارت الأب`).
 * Rule:
 * - Admin sees everything.
 * - A user ALWAYS sees `"المهام الواردة"` (`isDefaultInbox` or `inbox-<uid>`) in their own personal board.
 * - If the user has `allowedParentCardIds` configured (or default-deny rule applies), they only see parent cards
 *   in `allowedParentCardIds`, OR parent cards they created (`createdByUid === user.uid`), OR parent cards explicitly allowing them in `allowedUserIds`.
 */
export function canUserSeeParentCardExplicitly(
  user: ManagedUserRecord,
  parentCard: CardModel,
  boardId: string
): boolean {
  if (!user.active) return false;
  if (user.role === 'admin' || getEffectiveJobRole(user) === 'admin') return true;

  const personalBoardId = user.personalBoardId || getPersonalBoardIdForUser(user.uid);
  const inboxId = user.inboxParentCardId || getInboxParentCardIdForUser(user.uid);

  // User always sees "المهام الواردة" in their personal board
  if (
    boardId === personalBoardId ||
    parentCard.id === inboxId ||
    (parentCard.isDefaultInbox && boardId === personalBoardId) ||
    parentCard.title.trim() === 'المهام الواردة'
  ) {
    return true;
  }

  // Sales & Admin can see Client parent cards on the Clients board
  if (boardId === FIXED_CLIENTS_BOARD_ID && getEffectiveJobRole(user) === 'sales') {
    return true;
  }

  // Creator of the parent card can see it
  if (parentCard.createdByUid && parentCard.createdByUid === user.uid) {
    return true;
  }

  // Explicitly granted in user.allowedParentCardIds
  if (user.allowedParentCardIds && user.allowedParentCardIds.includes(parentCard.id)) {
    return true;
  }

  // Explicitly granted in parentCard.allowedUserIds
  if (parentCard.allowedUserIds && parentCard.allowedUserIds.includes(user.uid)) {
    return true;
  }

  // Default deny for parent cards unless user has no parent card restrictions AND board is open
  if (!user.allowedParentCardIds || user.allowedParentCardIds.length === 0) {
    // Even if allowedParentCardIds is empty, if the card itself is restricted, check allowedUserIds
    if (parentCard.visibilityMode === 'restricted') {
      return Boolean(parentCard.allowedUserIds?.includes(user.uid));
    }
    // For designers/regular members, default deny unless assigned or created or inbox
    if (getEffectiveJobRole(user) === 'designer' || getEffectiveJobRole(user) === 'member') {
      return false;
    }
    return true;
  }

  return false;
}

export function isTaskAssignedToUser(card: CardModel, uid: string): boolean {
  if (card.assignedDesignerId === uid) return true;
  if (card.assignments && card.assignments.some((a) => a.assigneeUid === uid)) return true;
  return false;
}

export function isTaskCreatedByUser(card: CardModel, uid: string): boolean {
  return Boolean(card.createdByUid && card.createdByUid === uid);
}

/**
 * Filters and transforms a board's cards according to the strict Enterprise Visibility Matrix:
 * - Admin sees everything.
 * - Users always see `"المهام الواردة"` in their personal board.
 * - Seeing a board does NOT mean seeing all Parent Cards inside it; user only sees allowed Parent Cards.
 * - If a task (either top-level or inside a Parent Card's `subCards`) is assigned to the user OR created by the user,
 *   the user sees that task even if they are NOT granted the original Parent Card—WITHOUT exposing the unauthorized
 *   Parent Card's name or its other sibling tasks!
 */
export function filterCardsForStrictVisibility(
  cards: FirestoreCardRecord[],
  user: ManagedUserRecord | null,
  boardId: string
): FirestoreCardRecord[] {
  if (!user || !user.active) return [];
  if (user.role === 'admin' || getEffectiveJobRole(user) === 'admin') {
    return cards.filter((r) => !r.card.archived);
  }

  const out: FirestoreCardRecord[] = [];

  for (const rec of cards) {
    const card = rec.card;
    if (card.archived) continue;

    const hasSubCards = Array.isArray(card.subCards) && card.subCards.length > 0;
    const isParent = Boolean(card.isParentCard || card.isDefaultInbox || hasSubCards || boardId === FIXED_CLIENTS_BOARD_ID);

    if (isParent) {
      const canSeeFullParent = canUserSeeParentCardExplicitly(user, card, boardId);
      if (canSeeFullParent) {
        out.push(rec);
      } else if (hasSubCards) {
        // User is NOT allowed to see this Parent Card, so check if any subCard inside it is assigned to or created by this user.
        // If so, surface ONLY those matching subCards without revealing the Parent Card's title or sibling subCards!
        const isolatedSubCards = (card.subCards || []).filter(
          (sub) => isTaskAssignedToUser(sub, user.uid) || isTaskCreatedByUser(sub, user.uid)
        );
        for (const sub of isolatedSubCards) {
          out.push({
            id: sub.id,
            boardId: rec.boardId,
            columnId: rec.columnId,
            order: rec.order,
            card: {
              ...sub,
              parentCardId: undefined,
              parentCardTitle: 'مهمة مسندة مباشرة',
            },
          });
        }
      }
    } else {
      // Standalone task card
      const assignedOrCreated =
        isTaskAssignedToUser(card, user.uid) || isTaskCreatedByUser(card, user.uid);
      const parentAllowed = card.parentCardId
        ? Boolean(user.allowedParentCardIds?.includes(card.parentCardId))
        : canUserSeeParentCardExplicitly(user, card, boardId);

      if (assignedOrCreated || parentAllowed) {
        // If user sees this task ONLY because it's assigned/created, mask any unauthorized parentCardTitle
        const maskedCard: CardModel =
          !parentAllowed && card.parentCardTitle && card.parentCardTitle !== 'المهام الواردة'
            ? { ...card, parentCardTitle: undefined }
            : card;
        out.push({
          ...rec,
          card: maskedCard,
        });
      }
    }
  }

  return out;
}

// ---- Strict Role Action Guards (Table of Roles & Permissions) ----
export function canUserCreateTask(user: ManagedUserRecord | null, boardId?: string): boolean {
  if (!user || !user.active) return false;
  const jr = getEffectiveJobRole(user);
  if (jr === 'admin') return true;
  if (jr === 'sales') {
    if (!boardId) return true;
    const personalBId = user.personalBoardId || getPersonalBoardIdForUser(user.uid);
    return (
      boardId === personalBId ||
      boardId === FIXED_SALES_BOARD_ID ||
      boardId === FIXED_CLIENTS_BOARD_ID ||
      user.boardAccess?.[boardId] === 'edit'
    );
  }
  // Designers and other employees cannot create tasks
  return false;
}

export function canUserEditTaskDetails(user: ManagedUserRecord | null, card: CardModel): boolean {
  if (!user || !user.active) return false;
  const jr = getEffectiveJobRole(user);
  if (jr === 'admin') return true;
  if (jr === 'sales') {
    return isTaskCreatedByUser(card, user.uid);
  }
  return false;
}

export function canUserChangeTaskExecutionStatus(
  user: ManagedUserRecord | null,
  card: CardModel
): boolean {
  if (!user || !user.active) return false;
  const jr = getEffectiveJobRole(user);
  if (jr === 'admin') return true;
  // Sales cannot change execution status (follow-up only; review approval is separate)
  if (jr === 'sales') return false;
  // Designer and other employees can change status of tasks assigned to them
  return isTaskAssignedToUser(card, user.uid);
}

export function canUserReviewTaskDecision(
  user: ManagedUserRecord | null,
  card: CardModel
): boolean {
  if (!user || !user.active) return false;
  const jr = getEffectiveJobRole(user);
  if (jr === 'admin') return true;
  // Task creator (Sales) can approve or request revision when task is in_review
  return isTaskCreatedByUser(card, user.uid);
}

export function canUserCommentOrAttachOnTask(
  user: ManagedUserRecord | null,
  card: CardModel
): boolean {
  if (!user || !user.active) return false;
  const jr = getEffectiveJobRole(user);
  if (jr === 'admin') return true;
  if (jr === 'sales') return isTaskCreatedByUser(card, user.uid);
  return isTaskAssignedToUser(card, user.uid);
}

export function canUserDeleteOrArchiveTask(
  user: ManagedUserRecord | null,
  card: CardModel
): boolean {
  if (!user || !user.active) return false;
  const jr = getEffectiveJobRole(user);
  if (jr === 'admin') return true;
  if (jr === 'sales') {
    const isOwn = isTaskCreatedByUser(card, user.uid);
    const status = computeOverallTaskLifecycleStatus(
      card.assignments,
      card.lifecycleStatus,
      card.taskStatus,
      card.completed
    );
    const hasNotStarted =
      status === 'new' && (!card.taskStatus || card.taskStatus === 'draft' || card.taskStatus === 'sent_to_designer');
    return isOwn && hasNotStarted;
  }
  return false;
}

// ---- File Upload Validation (Strict Type & Size Check) ----
const MAX_UPLOAD_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB max
const ALLOWED_UPLOAD_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.pdf',
  '.ai',
  '.psd',
  '.eps',
  '.svg',
  '.zip',
  '.rar',
  '.webm',
  '.mp3',
  '.wav',
  '.m4a',
  '.ogg',
];

export function validateTaskUploadFile(file: File): { valid: boolean; error?: string } {
  if (!file) return { valid: false, error: 'لم يتم اختيار ملف.' };
  if (file.size > MAX_UPLOAD_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `حجم الملف (${(file.size / (1024 * 1024)).toFixed(1)} MB) يتجاوز الحد الأقصى المسموح به (50 MB).`,
    };
  }
  const lowerName = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_UPLOAD_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const isImageOrPdfOrAudio =
    file.type.startsWith('image/') ||
    file.type === 'application/pdf' ||
    file.type.startsWith('audio/');
  if (!hasAllowedExt && !isImageOrPdfOrAudio) {
    return {
      valid: false,
      error: `نوع الملف (${file.name}) غير مسموح به. الأنواع المسموحة: الصور، PDF، ملفات التصميم (AI/PSD/EPS)، والملفات الصوتية.`,
    };
  }
  return { valid: true };
}

// ---- Enterprise Notification Preferences, Sound, DND & Web Push ----
const NOTIFICATION_PREFS_STORAGE_PREFIX = 'shosha_notif_prefs_v1_';
const NOTIFICATION_DEDUPE_STORAGE_KEY = 'shosha_notif_dedupe_v1';
const PUSH_SUBSCRIPTIONS_STORAGE_PREFIX = 'shosha_push_subs_v1_';

export function getUserNotificationPreferences(uid: string): UserNotificationPreferences {
  try {
    const raw = localStorage.getItem(`${NOTIFICATION_PREFS_STORAGE_PREFIX}${uid}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserNotificationPreferences>;
      return {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        ...parsed,
        enabledTypes: {
          ...DEFAULT_NOTIFICATION_PREFERENCES.enabledTypes,
          ...(parsed.enabledTypes || {}),
        },
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_NOTIFICATION_PREFERENCES;
}

export function saveUserNotificationPreferences(
  uid: string,
  prefs: UserNotificationPreferences
): void {
  try {
    localStorage.setItem(`${NOTIFICATION_PREFS_STORAGE_PREFIX}${uid}`, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function isCurrentlyInDoNotDisturb(prefs: UserNotificationPreferences): boolean {
  if (!prefs.dndEnabled) return false;
  try {
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const [startH, startM] = (prefs.dndStart || '22:00').split(':').map((n) => Number.parseInt(n, 10) || 0);
    const [endH, endM] = (prefs.dndEnd || '08:00').split(':').map((n) => Number.parseInt(n, 10) || 0);
    const startMinutes = startH * 60 + startM;
    const endMinutes = endH * 60 + endM;

    if (startMinutes <= endMinutes) {
      return currentMinutes >= startMinutes && currentMinutes < endMinutes;
    }
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  } catch {
    return false;
  }
}

export function playNotificationChimeIfEnabled(uid: string): void {
  const prefs = getUserNotificationPreferences(uid);
  if (!prefs.soundEnabled || isCurrentlyInDoNotDisturb(prefs)) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12); // A5
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // ignore audio autoplay block
  }
}

// Public VAPID Key for Web Push Subscription (Base64 URL-safe P-256 public key)
export const PUBLIC_VAPID_KEY =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function getUserPushSubscriptions(uid: string): PushSubscriptionRecord[] {
  try {
    const raw = localStorage.getItem(`${PUSH_SUBSCRIPTIONS_STORAGE_PREFIX}${uid}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveUserPushSubscriptions(uid: string, subs: PushSubscriptionRecord[]): void {
  try {
    localStorage.setItem(`${PUSH_SUBSCRIPTIONS_STORAGE_PREFIX}${uid}`, JSON.stringify(subs));
  } catch {
    // ignore
  }
}

export async function registerServiceWorkerAndEnableWebPush(
  uid: string
): Promise<{ status: 'granted' | 'denied' | 'unsupported'; subscription?: PushSubscriptionRecord; message: string }> {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return {
      status: 'unsupported',
      message: 'هذا المتصفح لا يدعم إشعارات سطح المكتب أو Service Worker.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      status: 'denied',
      message: 'تم رفض إذن الإشعارات من المتصفح. يرجى السماح بالإشعارات من أيقونة القفل بجانب رابط الموقع.',
    };
  }

  let swReg = await navigator.serviceWorker.getRegistration();
  if (!swReg) {
    swReg = await navigator.serviceWorker.register('/sw.js');
  }
  await navigator.serviceWorker.ready;

  let endpoint = `local-sw://${window.location.origin}/${uid}`;
  let keys: { p256dh?: string; auth?: string } | undefined;

  try {
    if (swReg.pushManager) {
      const existingSub = await swReg.pushManager.getSubscription();
      const pushSub =
        existingSub ||
        (await swReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(PUBLIC_VAPID_KEY),
        }));
      const json = pushSub.toJSON();
      if (json.endpoint) endpoint = json.endpoint;
      keys = json.keys;
    }
  } catch {
    // Fallback to ServiceWorker local push channel when browser push service is restricted in iframe
  }

  const deviceId =
    localStorage.getItem('shosha_device_id') ||
    (() => {
      const id = `dev-${uuidv4().slice(0, 8)}`;
      localStorage.setItem('shosha_device_id', id);
      return id;
    })();

  const subRecord: PushSubscriptionRecord = {
    id: deviceId,
    uid,
    endpoint,
    userAgent: navigator.userAgent.slice(0, 120),
    createdAt: new Date().toISOString(),
    keys,
  };

  const existing = getUserPushSubscriptions(uid).filter((s) => s.id !== deviceId && s.endpoint !== endpoint);
  saveUserPushSubscriptions(uid, [subRecord, ...existing].slice(0, 10));
  localStorage.setItem(`shosha_push_device_active_${uid}`, '1');

  return {
    status: 'granted',
    subscription: subRecord,
    message: 'تم تفعيل إشعارات سطح المكتب (Web Push) لهذا الجهاز بنجاح.',
  };
}

export async function removeCurrentDevicePushSubscription(uid: string): Promise<void> {
  try {
    const deviceId = localStorage.getItem('shosha_device_id');
    if (deviceId) {
      const remaining = getUserPushSubscriptions(uid).filter((s) => s.id !== deviceId);
      saveUserPushSubscriptions(uid, remaining);
    }
    localStorage.removeItem(`shosha_push_device_active_${uid}`);
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) await sub.unsubscribe();
    }
  } catch {
    // ignore
  }
}

export async function triggerDesktopNotificationViaServiceWorker(
  uid: string,
  payload: {
    title: string;
    body: string;
    relatedBoardId?: string;
    relatedCardId?: string;
    eventType?: EnterpriseNotificationEventType;
  }
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const isDeviceActive = localStorage.getItem(`shosha_push_device_active_${uid}`) === '1';
  if (!isDeviceActive) return;

  const prefs = getUserNotificationPreferences(uid);
  if (isCurrentlyInDoNotDisturb(prefs)) return;
  if (payload.eventType && prefs.enabledTypes[payload.eventType] === false) return;

  const targetUrl = `/?boardId=${encodeURIComponent(payload.relatedBoardId || '')}&cardId=${encodeURIComponent(
    payload.relatedCardId || ''
  )}`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.active) {
        reg.active.postMessage({
          type: 'SHOW_SHOSHA_PUSH_NOTIFICATION',
          title: payload.title,
          body: payload.body,
          url: targetUrl,
          boardId: payload.relatedBoardId,
          cardId: payload.relatedCardId,
          tag: `shosha-${payload.relatedCardId || Date.now()}`,
        });
        return;
      }
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(payload.title, {
          body: payload.body,
          dir: 'rtl',
          lang: 'ar',
          tag: `shosha-${payload.relatedCardId || Date.now()}`,
          data: {
            url: targetUrl,
            boardId: payload.relatedBoardId,
            cardId: payload.relatedCardId,
          },
        });
        return;
      }
    }
    new Notification(payload.title, {
      body: payload.body,
      dir: 'rtl',
      lang: 'ar',
    });
  } catch {
    // ignore if blocked
  }
}

/**
 * 8-Event Enterprise Notification Dispatcher:
 * - Never notifies the actor of their own action (`recipientUid !== actorUid`).
 * - Deduplicates notifications using `dedupeKey`.
 * - Sends real-time Firestore notification (`notifications/{id}`).
 */
export async function dispatchEnterpriseNotification(params: {
  eventType: EnterpriseNotificationEventType;
  actorUid: string;
  recipientUids: string[];
  title: string;
  message: string;
  relatedBoardId?: string;
  relatedCardId?: string;
  dedupeKey?: string;
}): Promise<void> {
  const { eventType, actorUid, recipientUids, title, message, relatedBoardId, relatedCardId, dedupeKey } = params;

  // Filter out the actor so no user is notified of their own action
  const targetUids = Array.from(new Set(recipientUids.map((u) => u.trim()).filter((u) => Boolean(u) && u !== actorUid)));
  if (targetUids.length === 0) return;

  // Check deduplication cache
  if (dedupeKey) {
    try {
      const raw = localStorage.getItem(NOTIFICATION_DEDUPE_STORAGE_KEY);
      const cache: Record<string, number> = raw ? JSON.parse(raw) : {};
      const lastSent = cache[dedupeKey];
      if (lastSent && Date.now() - lastSent < 30 * 1000) {
        return;
      }
      cache[dedupeKey] = Date.now();
      // Keep last 200 keys
      const entries = Object.entries(cache).slice(-200);
      localStorage.setItem(NOTIFICATION_DEDUPE_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // ignore
    }
  }

  const notifType: NotificationRecord['type'] =
    eventType === 'deadline_approaching' || eventType === 'task_overdue' || eventType === 'task_updated'
      ? 'alert'
      : 'card';

  for (const uid of targetUids) {
    await sendNotificationInFirestore(uid, {
      title,
      message,
      type: notifType,
      relatedBoardId,
      relatedCardId,
    });
  }
}

// ---- Enterprise Task Routing, Lifecycle Transitions, Comments & Reassignment ----

/**
 * Routes a task according to the user's role:
 * - Sales: Creates task from their board and targets ONE active designer -> appears in designer's "المهام الواردة" and stays in creator's board for follow-up.
 * - Admin: Can target one or multiple boards (with department filter / "Select entire department"), and can specify the target Parent Card in each board.
 */
export async function routeEnterpriseTaskInFirestore(params: {
  actor: ManagedUserRecord;
  taskCard: CardModel;
  sourceBoardId: string;
  sourceParentCardId?: string;
  targets: Array<{
    boardId: string;
    parentCardId?: string;
    assigneeUid?: string;
    assigneeName?: string;
  }>;
  allBoards: FirestoreBoardRecord[];
  allUsers: ManagedUserRecord[];
}): Promise<{ taskId: string; routedBoardIds: string[] }> {
  const { actor, taskCard, sourceBoardId, sourceParentCardId, targets, allBoards, allUsers } = params;
  const role = getEffectiveJobRole(actor);

  if (role !== 'admin' && role !== 'sales') {
    throw new Error('غير مصرح لك بإنشاء أو توجيه المهام.');
  }

  if (role === 'sales') {
    if (targets.length !== 1 || !targets[0].assigneeUid) {
      throw new Error('موظف المبيعات يختار مصمماً نشطاً واحداً فقط لكل مهمة.');
    }
  }

  const taskId = sanitizeId(taskCard.id || `task-${uuidv4().slice(0, 8)}`);
  const nowIso = new Date().toISOString();

  const assignments: TaskAssignmentRecord[] = targets.map((t) => ({
    assigneeUid: sanitizeId(t.assigneeUid || actor.uid),
    assigneeName: clampString(t.assigneeName || 'مكلّف', 80),
    targetBoardId: sanitizeId(t.boardId),
    targetParentCardId: t.parentCardId ? sanitizeId(t.parentCardId) : undefined,
    status: 'new',
    updatedAt: nowIso,
  }));

  const assigneeUids = assignments.map((a) => a.assigneeUid).filter(Boolean);
  const allowedUserIds = sanitizeIdList(
    [actor.uid, ...assigneeUids, ...(taskCard.allowedUserIds || [])],
    200
  );

  const sharedTask: CardModel = {
    ...taskCard,
    id: taskId,
    syncId: taskId,
    lifecycleStatus: 'new',
    taskStatus: role === 'sales' ? 'sent_to_designer' : taskCard.taskStatus,
    assignments,
    createdByUid: taskCard.createdByUid || actor.uid,
    createdByName: taskCard.createdByName || actor.displayName,
    assignedDesignerId: assignments[0]?.assigneeUid || taskCard.assignedDesignerId,
    assignedDesignerName: assignments[0]?.assigneeName || taskCard.assignedDesignerName,
    visibilityMode: 'restricted',
    allowedUserIds,
    allowedDepartmentIds: taskCard.allowedDepartmentIds || [],
    deniedDepartmentIds: [],
    deniedUserIds: [],
    createdAt: taskCard.createdAt || nowIso,
  };

  const routedBoardIds = new Set<string>();

  // 1. Keep in creator's source board for follow-up
  const cleanSourceBoardId = sanitizeId(sourceBoardId);
  routedBoardIds.add(cleanSourceBoardId);
  const sourceBoard = allBoards.find((b) => b.id === cleanSourceBoardId);
  const sourceColId = sourceBoard?.columns[0]?.id || 'col-inbox';

  const sourceTaskCopy: CardModel = {
    ...sharedTask,
    parentCardId: sourceParentCardId,
  };
  await setDoc(
    doc(db, 'boards', cleanSourceBoardId, 'cards', taskId),
    buildCardCreatePayload(cleanSourceBoardId, sourceColId, 1, sourceTaskCopy, allowedUserIds),
    { merge: true }
  );

  // 2. Route to each target board & target parent card (or "المهام الواردة" for assigned employee)
  for (const target of targets) {
    const cleanTargetBoardId = sanitizeId(target.boardId);
    routedBoardIds.add(cleanTargetBoardId);

    // Ensure personal board exists if targeting a user's personal board
    if (target.assigneeUid && cleanTargetBoardId === getPersonalBoardIdForUser(target.assigneeUid)) {
      const targetUser = allUsers.find((u) => u.uid === target.assigneeUid);
      if (targetUser) {
        try {
          await ensureEmployeePersonalBoardAndInbox(targetUser.uid, targetUser.displayName, actor.uid);
        } catch {
          // ignore if already exists
        }
      }
    }

    const targetBoard = allBoards.find((b) => b.id === cleanTargetBoardId);
    const targetColId = targetBoard?.columns[0]?.id || 'col-inbox';
    const targetParentId =
      target.parentCardId ||
      (target.assigneeUid ? getInboxParentCardIdForUser(target.assigneeUid) : undefined);

    const targetCardCopy: CardModel = {
      ...sharedTask,
      parentCardId: targetParentId,
      parentCardTitle:
        targetParentId && targetParentId.startsWith('inbox-') ? 'المهام الواردة' : sharedTask.parentCardTitle,
    };

    await setDoc(
      doc(db, 'boards', cleanTargetBoardId, 'cards', taskId),
      buildCardCreatePayload(cleanTargetBoardId, targetColId, 1, targetCardCopy, allowedUserIds),
      { merge: true }
    );

    // If a specific parentCardId exists on that board, also append this task to the parent card's subCards if not present
    if (targetParentId) {
      try {
        const parentRef = doc(db, 'boards', cleanTargetBoardId, 'cards', sanitizeId(targetParentId));
        const parentSnap = await getDoc(parentRef);
        if (parentSnap.exists()) {
          const pData = parentSnap.data() as Record<string, unknown>;
          const existingSubs: CardModel[] = Array.isArray(pData.subCards)
            ? (pData.subCards as CardModel[])
            : [];
          const filteredSubs = existingSubs.filter((s) => s.id !== taskId);
          const nextSubs = [...filteredSubs, targetCardCopy];
          const pVisibleTo: string[] = Array.isArray(pData.visibleTo)
            ? sanitizeIdList([...(pData.visibleTo as string[]), ...allowedUserIds], 200)
            : allowedUserIds;
          await updateDoc(parentRef, {
            subCards: sanitizeSubCards(nextSubs),
            visibleTo: pVisibleTo,
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // non-critical if parent card is virtual
      }
    }
  }

  // 3. Notify all assignees (Event 1: مهمة جديدة -> للمكلّفين)
  await dispatchEnterpriseNotification({
    eventType: 'task_assigned',
    actorUid: actor.uid,
    recipientUids: assigneeUids,
    title: `مهمة جديدة: ${clampString(sharedTask.title, 80)}`,
    message: `أسند إليك (${actor.displayName}) مهمة جديدة "${clampString(sharedTask.title, 60)}".`,
    relatedBoardId: targets[0]?.boardId || cleanSourceBoardId,
    relatedCardId: taskId,
    dedupeKey: `task_assigned_${taskId}`,
  });

  await logWorkspaceActivity({
    actorUid: actor.uid,
    actorName: actor.displayName,
    action: 'إنشاء وتوجيه مهمة',
    targetType: 'task',
    targetId: taskId,
    details: `تم توجيه المهمة "${sharedTask.title}" إلى ${assignments.map((a) => a.assigneeName).join('، ')}`,
  });

  return { taskId, routedBoardIds: Array.from(routedBoardIds) };
}

/**
 * Assignee updates their own execution status (`new` -> `in_progress` -> `in_review`)
 * or Admin updates overall/assignee status.
 */
export async function updateAssigneeTaskStatusInFirestore(params: {
  actor: ManagedUserRecord;
  boardId: string;
  card: CardModel;
  newStatus: TaskLifecycleStatus;
  targetAssigneeUid?: string;
  allBoards: FirestoreBoardRecord[];
  adminUids?: string[];
}): Promise<void> {
  const { actor, boardId, card, newStatus, targetAssigneeUid, allBoards, adminUids = [] } = params;
  const isAdmin = actor.role === 'admin' || getEffectiveJobRole(actor) === 'admin';
  if (!isAdmin && !canUserChangeTaskExecutionStatus(actor, card)) {
    throw new Error('غير مصرح لك بتغيير حالة تنفيذ هذه المهمة.');
  }

  const effectiveUid = targetAssigneeUid || actor.uid;
  const nowIso = new Date().toISOString();

  let updatedAssignments: TaskAssignmentRecord[] = Array.isArray(card.assignments)
    ? [...card.assignments]
    : [];

  if (updatedAssignments.length === 0) {
    updatedAssignments = [
      {
        assigneeUid: effectiveUid,
        assigneeName: actor.displayName,
        targetBoardId: boardId,
        status: newStatus,
        updatedAt: nowIso,
      },
    ];
  } else {
    const idx = updatedAssignments.findIndex((a) => a.assigneeUid === effectiveUid);
    if (idx !== -1) {
      updatedAssignments[idx] = {
        ...updatedAssignments[idx],
        status: newStatus,
        updatedAt: nowIso,
      };
    } else if (isAdmin) {
      updatedAssignments = updatedAssignments.map((a) => ({
        ...a,
        status: newStatus,
        updatedAt: nowIso,
      }));
    }
  }

  const overallStatus = computeOverallTaskLifecycleStatus(updatedAssignments, newStatus);
  const completed = overallStatus === 'completed';
  const legacyTaskStatus: SalesTaskStatus | undefined =
    overallStatus === 'completed'
      ? 'completed'
      : overallStatus === 'in_review'
      ? 'design_submitted'
      : overallStatus === 'in_progress'
      ? 'sent_to_designer'
      : card.taskStatus;

  await updateCardAndSyncSiblingsInFirestore(
    boardId,
    card.id,
    {
      assignments: updatedAssignments,
      lifecycleStatus: overallStatus,
      completed,
      taskStatus: legacyTaskStatus,
    },
    card,
    allBoards
  );

  // Trigger notifications based on transition:
  // Event 2: بدء التنفيذ (in_progress) -> لمنشئ المهمة
  if (newStatus === 'in_progress' && card.createdByUid) {
    await dispatchEnterpriseNotification({
      eventType: 'task_started',
      actorUid: actor.uid,
      recipientUids: [card.createdByUid],
      title: `بدء تنفيذ المهمة: ${clampString(card.title, 80)}`,
      message: `بدأ (${actor.displayName}) العمل على المهمة "${clampString(card.title, 60)}" (قيد التنفيذ).`,
      relatedBoardId: boardId,
      relatedCardId: card.id,
      dedupeKey: `start_${card.id}_${actor.uid}`,
    });
  }

  // Event 3: إرسال للمراجعة (in_review) -> للمنشئ والمدير
  if (newStatus === 'in_review') {
    const recipients = [card.createdByUid || '', ...adminUids].filter(Boolean);
    await dispatchEnterpriseNotification({
      eventType: 'task_in_review',
      actorUid: actor.uid,
      recipientUids: recipients,
      title: `مهمة جاهزة للمراجعة: ${clampString(card.title, 80)}`,
      message: `أرسل (${actor.displayName}) المهمة "${clampString(card.title, 60)}" للمراجعة والاعتماد.`,
      relatedBoardId: boardId,
      relatedCardId: card.id,
      dedupeKey: `in_review_${card.id}_${actor.uid}`,
    });
  }

  await logWorkspaceActivity({
    actorUid: actor.uid,
    actorName: actor.displayName,
    action: `تغيير حالة المهمة إلى (${TASK_LIFECYCLE_LABELS[newStatus]})`,
    targetType: 'task',
    targetId: card.id,
    details: `المهمة: "${card.title}"`,
  });
}

/**
 * Creator or Admin approves (`completed`) or requests revision (`revision_requested` -> returns to execution)
 * on a task, and notifies the assignee(s) (Event 4).
 */
export async function reviewTaskDecisionInFirestore(params: {
  actor: ManagedUserRecord;
  boardId: string;
  card: CardModel;
  decision: 'approve' | 'request_revision';
  revisionNote?: string;
  targetAssigneeUid?: string;
  allBoards: FirestoreBoardRecord[];
}): Promise<void> {
  const { actor, boardId, card, decision, revisionNote, targetAssigneeUid, allBoards } = params;
  if (!canUserReviewTaskDecision(actor, card)) {
    throw new Error('فقط منشئ المهمة أو المدير يمكنه اعتماد المهمة أو طلب تعديل.');
  }

  const nextStatus: TaskLifecycleStatus = decision === 'approve' ? 'completed' : 'revision_requested';
  const nowIso = new Date().toISOString();

  const currentAssignments = Array.isArray(card.assignments) ? [...card.assignments] : [];
  const updatedAssignments: TaskAssignmentRecord[] =
    currentAssignments.length > 0
      ? currentAssignments.map((a) =>
          !targetAssigneeUid || a.assigneeUid === targetAssigneeUid
            ? {
                ...a,
                status: nextStatus,
                revisionNote: decision === 'request_revision' ? revisionNote : a.revisionNote,
                updatedAt: nowIso,
              }
            : a
        )
      : card.assignedDesignerId
      ? [
          {
            assigneeUid: card.assignedDesignerId,
            assigneeName: card.assignedDesignerName || 'المصمم',
            targetBoardId: boardId,
            status: nextStatus,
            revisionNote: decision === 'request_revision' ? revisionNote : undefined,
            updatedAt: nowIso,
          },
        ]
      : [];

  const overallStatus = computeOverallTaskLifecycleStatus(updatedAssignments, nextStatus);
  const completed = overallStatus === 'completed';

  await updateCardAndSyncSiblingsInFirestore(
    boardId,
    card.id,
    {
      assignments: updatedAssignments,
      lifecycleStatus: overallStatus,
      completed,
      taskStatus: completed ? 'completed' : 'sent_to_designer',
      revisionNotes: decision === 'request_revision' ? revisionNote : card.revisionNotes,
    },
    card,
    allBoards
  );

  // Event 4: طلب تعديل أو اعتماد -> للمكلّف
  const assigneeUids = updatedAssignments.map((a) => a.assigneeUid);
  if (card.assignedDesignerId && !assigneeUids.includes(card.assignedDesignerId)) {
    assigneeUids.push(card.assignedDesignerId);
  }

  await dispatchEnterpriseNotification({
    eventType: decision === 'approve' ? 'task_approved' : 'task_revision_requested',
    actorUid: actor.uid,
    recipientUids: assigneeUids,
    title:
      decision === 'approve'
        ? `تم اعتماد المهمة: ${clampString(card.title, 80)}`
        : `مطلوب تعديل على المهمة: ${clampString(card.title, 80)}`,
    message:
      decision === 'approve'
        ? `قام (${actor.displayName}) باعتماد المهمة "${clampString(card.title, 60)}" كمكتملة.`
        : `طلب (${actor.displayName}) تعديلاً على المهمة "${clampString(card.title, 60)}"${
            revisionNote ? `: ${clampString(revisionNote, 140)}` : ''
          }`,
    relatedBoardId: boardId,
    relatedCardId: card.id,
  });

  await logWorkspaceActivity({
    actorUid: actor.uid,
    actorName: actor.displayName,
    action: decision === 'approve' ? 'اعتماد المهمة كمكتملة' : 'طلب تعديل على المهمة',
    targetType: 'task',
    targetId: card.id,
    details: `${card.title}${revisionNote ? ` - ملاحظة: ${revisionNote}` : ''}`,
  });
}

/**
 * Adds a shared comment (and optional attachment) to a task, syncs across all sibling boards,
 * and triggers Event 5 (تعليق أو مرفق جديد -> للمشاركين) and Event 6 (إشارة @mention -> للمُشار إليه).
 */
export async function addTaskCommentInFirestore(params: {
  actor: ManagedUserRecord;
  boardId: string;
  card: CardModel;
  text: string;
  mentions?: string[];
  attachmentUrl?: string;
  attachmentName?: string;
  allBoards: FirestoreBoardRecord[];
}): Promise<TaskCommentRecord> {
  const { actor, boardId, card, text, mentions = [], attachmentUrl, attachmentName, allBoards } = params;
  if (!canUserCommentOrAttachOnTask(actor, card)) {
    throw new Error('غير مصرح لك بالتعليق أو إرفاق ملفات في هذه المهمة.');
  }

  const newComment: TaskCommentRecord = {
    id: `cmt-${uuidv4().slice(0, 8)}`,
    authorUid: actor.uid,
    authorName: actor.displayName,
    text: clampString(text, 300),
    mentions: sanitizeIdList(mentions, 10),
    attachmentUrl,
    attachmentName,
    createdAt: new Date().toISOString(),
  };

  const nextComments = [...(card.comments || []), newComment].slice(-15);
  await updateCardAndSyncSiblingsInFirestore(
    boardId,
    card.id,
    { comments: nextComments },
    card,
    allBoards
  );

  // Event 6: Notify @mentioned users specifically
  const mentionList = newComment.mentions || [];
  if (mentionList.length > 0) {
    await dispatchEnterpriseNotification({
      eventType: 'user_mentioned',
      actorUid: actor.uid,
      recipientUids: mentionList,
      title: `أشار إليك (${actor.displayName}) في مهمة: ${clampString(card.title, 70)}`,
      message: `"${clampString(newComment.text, 140)}"`,
      relatedBoardId: boardId,
      relatedCardId: card.id,
    });
  }

  // Event 5: Notify all task participants (creator + assignees + previous commenters) excluding mentioned users (to avoid duplicate)
  const participantUids = new Set<string>();
  if (card.createdByUid) participantUids.add(card.createdByUid);
  if (card.assignedDesignerId) participantUids.add(card.assignedDesignerId);
  (card.assignments || []).forEach((a) => participantUids.add(a.assigneeUid));
  (card.comments || []).forEach((c) => participantUids.add(c.authorUid));
  mentionList.forEach((m) => participantUids.delete(m));

  await dispatchEnterpriseNotification({
    eventType: 'task_comment_or_attachment',
    actorUid: actor.uid,
    recipientUids: Array.from(participantUids),
    title: `${attachmentUrl ? 'مرفق وتعليق جديد' : 'تعليق جديد'} على: ${clampString(card.title, 70)}`,
    message: `${actor.displayName}: "${clampString(newComment.text || attachmentName || 'مرفق جديد', 140)}"`,
    relatedBoardId: boardId,
    relatedCardId: card.id,
  });

  return newComment;
}

/**
 * Reassigns all active tasks belonging to a disabled (or any selected) user to a new employee.
 */
export async function reassignUserTasksInFirestore(params: {
  actor: ManagedUserRecord;
  fromUserUid: string;
  toUser: ManagedUserRecord;
  allBoards: FirestoreBoardRecord[];
}): Promise<number> {
  const { actor, fromUserUid, toUser, allBoards } = params;
  if (actor.role !== 'admin' && getEffectiveJobRole(actor) !== 'admin') {
    throw new Error('المدير فقط يمكنه إعادة إسناد مهام الموظفين.');
  }

  let reassignedCount = 0;
  const toPersonalBoardId = getPersonalBoardIdForUser(toUser.uid);
  const toInboxId = getInboxParentCardIdForUser(toUser.uid);

  for (const board of allBoards) {
    try {
      const snap = await getDocs(query(collection(db, 'boards', board.id, 'cards'), limit(200)));
      for (const d of snap.docs) {
        const data = d.data() as Record<string, unknown>;
        const { cleanDescription, meta } = unpackCardDescriptionAndMeta(data.description, data, d.id);
        const matchesDesigner = meta.assignedDesignerId === fromUserUid;
        const matchesAssignment = (meta.assignments || []).some((a) => a.assigneeUid === fromUserUid);

        if (matchesDesigner || matchesAssignment) {
          const nextAssignments: TaskAssignmentRecord[] = (meta.assignments || []).map((a) =>
            a.assigneeUid === fromUserUid
              ? {
                  ...a,
                  assigneeUid: toUser.uid,
                  assigneeName: toUser.displayName,
                  targetBoardId: toPersonalBoardId,
                  targetParentCardId: toInboxId,
                  updatedAt: new Date().toISOString(),
                }
              : a
          );
          const currentVisible: string[] = Array.isArray(data.visibleTo) ? (data.visibleTo as string[]) : [];
          const currentAllowed: string[] = Array.isArray(data.allowedUserIds)
            ? (data.allowedUserIds as string[])
            : [];
          const nextVisible = sanitizeIdList([...currentVisible, toUser.uid], 200);
          const nextAllowed = sanitizeIdList([...currentAllowed, toUser.uid], 200);

          const baseCard: CardModel = {
            id: d.id,
            title: String(data.title || 'مهمة'),
            description: cleanDescription,
            createdAt: new Date().toISOString(),
            ...meta,
          };

          const payload: Record<string, unknown> = {
            visibleTo: nextVisible,
            allowedUserIds: nextAllowed,
            updatedAt: serverTimestamp(),
          };

          applyCardContentUpdatesToPayload(
            payload,
            {
              assignedDesignerId: matchesDesigner ? toUser.uid : meta.assignedDesignerId,
              assignedDesignerName: matchesDesigner ? toUser.displayName : meta.assignedDesignerName,
              assignments: nextAssignments,
            },
            d.id,
            baseCard
          );

          await updateDoc(d.ref, payload);
          reassignedCount++;
        }
      }
    } catch {
      // continue scanning other boards
    }
  }

  if (reassignedCount > 0) {
    await dispatchEnterpriseNotification({
      eventType: 'task_assigned',
      actorUid: actor.uid,
      recipientUids: [toUser.uid],
      title: 'تم إعادة إسناد مهام إليك',
      message: `قام المدير (${actor.displayName}) بإعادة إسناد (${reassignedCount}) مهمة إلى حسابك.`,
      relatedBoardId: toPersonalBoardId,
    });

    await logWorkspaceActivity({
      actorUid: actor.uid,
      actorName: actor.displayName,
      action: 'إعادة إسناد مهام موظف',
      targetType: 'user',
      targetId: fromUserUid,
      details: `تم نقل ${reassignedCount} سجل مهمة إلى (${toUser.displayName})`,
    });
  }

  return reassignedCount;
}

/**
 * Checks deadlines across loaded cards and sends Event 8 notifications:
 * - Approaching deadline (within 24 hours): notifies assignee(s).
 * - Overdue (past deadline and not completed): notifies assignee(s), creator, and Admin.
 */
export async function checkDeadlinesAndDispatchAlerts(params: {
  cardsByBoard: Record<string, FirestoreCardRecord[]>;
  adminUids: string[];
}): Promise<void> {
  const { cardsByBoard, adminUids } = params;
  const now = Date.now();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const seenTaskIds = new Set<string>();

  for (const [boardId, records] of Object.entries(cardsByBoard)) {
    for (const rec of records) {
      const card = rec.card;
      const syncKey = card.syncId || card.id;
      if (seenTaskIds.has(syncKey)) continue;
      if (card.isParentCard || card.isDefaultInbox || card.archived) continue;

      const status = computeOverallTaskLifecycleStatus(
        card.assignments,
        card.lifecycleStatus,
        card.taskStatus,
        card.completed
      );
      if (status === 'completed' || !card.dueDate) continue;

      const dueTime = new Date(card.dueDate).getTime();
      if (Number.isNaN(dueTime)) continue;
      seenTaskIds.add(syncKey);

      const assigneeUids = [
        ...(card.assignments || []).map((a) => a.assigneeUid),
        card.assignedDesignerId || '',
      ].filter(Boolean);

      const diff = dueTime - now;
      const dayBucket = new Date().toISOString().slice(0, 10);

      if (diff < 0) {
        // Overdue -> Assignee + Creator + Admin
        const overdueRecipients = Array.from(
          new Set([...assigneeUids, card.createdByUid || '', ...adminUids].filter(Boolean))
        );
        await dispatchEnterpriseNotification({
          eventType: 'task_overdue',
          actorUid: 'system_timer',
          recipientUids: overdueRecipients,
          title: `تأخر الموعد النهائي للمهمة: ${clampString(card.title, 70)}`,
          message: `تجاوزت المهمة "${clampString(card.title, 60)}" موعد التسليم المحدد (${card.dueDate}).`,
          relatedBoardId: boardId,
          relatedCardId: card.id,
          dedupeKey: `overdue_${syncKey}_${dayBucket}`,
        });
      } else if (diff <= oneDayMs) {
        // Approaching (within 24 hours) -> Assignee
        await dispatchEnterpriseNotification({
          eventType: 'deadline_approaching',
          actorUid: 'system_timer',
          recipientUids: assigneeUids,
          title: `اقتراب موعد تسليم المهمة (أقل من 24 ساعة): ${clampString(card.title, 60)}`,
          message: `موعد تسليم المهمة "${clampString(card.title, 60)}" يحل بتاريخ (${card.dueDate}).`,
          relatedBoardId: boardId,
          relatedCardId: card.id,
          dedupeKey: `approaching_${syncKey}_${dayBucket}`,
        });
      }
    }
  }
}

// ---- Immutable Activity Log (سجل النشاطات) ----
const LOCAL_ACTIVITY_LOG_KEY = 'shosha_enterprise_activity_log_v1';

export function getLocalActivityLogs(): ActivityLogRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_ACTIVITY_LOG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export async function logWorkspaceActivity(input: {
  actorUid: string;
  actorName: string;
  action: string;
  targetType: ActivityLogRecord['targetType'];
  targetId: string;
  details: string;
}): Promise<void> {
  const entry: ActivityLogRecord = {
    id: `act-${uuidv4().slice(0, 8)}`,
    actorUid: sanitizeId(input.actorUid || 'user'),
    actorName: clampString(input.actorName || 'مستخدم', 60),
    action: clampString(input.action, 80),
    targetType: input.targetType,
    targetId: sanitizeId(input.targetId || 'workspace'),
    details: clampString(input.details, 180),
    createdAt: new Date().toISOString(),
  };

  try {
    const existing = getLocalActivityLogs();
    const updated = [entry, ...existing].slice(0, 100);
    localStorage.setItem(LOCAL_ACTIVITY_LOG_KEY, JSON.stringify(updated));

    // If current user is Admin, also sync the latest compact entries to Firestore reserved doc
    if (auth.currentUser && isBootstrappedAdminEmail(auth.currentUser.email)) {
      const compactEntries = updated.slice(0, 4).map((e) => ({
        i: e.id,
        u: e.actorUid,
        n: e.actorName.slice(0, 18),
        a: e.action.slice(0, 30),
        t: e.targetType,
        d: e.details.slice(0, 35),
        c: e.createdAt,
      }));
      const jsonStr = JSON.stringify(compactEntries).slice(0, 495);
      const logRef = doc(db, 'departments', ACTIVITY_LOG_DOC_ID);
      const logSnap = await getDoc(logRef);
      if (logSnap.exists()) {
        await updateDoc(logRef, {
          name: 'سجل النشاطات',
          color: ACTIVITY_LOG_COLOR,
          description: jsonStr,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(logRef, {
          name: 'سجل النشاطات',
          color: ACTIVITY_LOG_COLOR,
          description: jsonStr,
          createdBy: auth.currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch {
    // non-fatal
  }
}

// ---- Database Snapshot Backup & Rollback Migrations ----
const DB_BACKUP_STORAGE_KEY = 'shosha_enterprise_db_backups_v1';

export interface WorkspaceBackupSnapshot {
  id: string;
  label: string;
  createdAt: string;
  createdBy: string;
  departmentsCount: number;
  usersCount: number;
  boardsCount: number;
  cardsCount: number;
  data: {
    departments: Array<{ id: string; data: Record<string, unknown> }>;
    boards: Array<{
      id: string;
      data: Record<string, unknown>;
      cards: Array<{ id: string; data: Record<string, unknown> }>;
    }>;
  };
}

export function getSavedDatabaseBackups(): WorkspaceBackupSnapshot[] {
  try {
    const raw = localStorage.getItem(DB_BACKUP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export async function createDatabaseBackupSnapshot(
  label = 'نسخة احتياطية تلقائية قبل التعديل'
): Promise<WorkspaceBackupSnapshot> {
  const deptSnap = await getDocs(query(collection(db, 'departments'), limit(50)));
  const departments = deptSnap.docs.map((d) => ({
    id: d.id,
    data: d.data() as Record<string, unknown>,
  }));

  let usersCount = 0;
  try {
    const uSnap = await getDocs(query(collection(db, 'managedUsers'), limit(200)));
    usersCount = uSnap.size;
  } catch {
    usersCount = 0;
  }

  const boardsSnap = await getDocs(query(collection(db, 'boards'), limit(50)));
  const boards: WorkspaceBackupSnapshot['data']['boards'] = [];
  let cardsCount = 0;

  for (const bDoc of boardsSnap.docs) {
    const cSnap = await getDocs(query(collection(db, 'boards', bDoc.id, 'cards'), limit(200)));
    const cards = cSnap.docs.map((c) => ({
      id: c.id,
      data: c.data() as Record<string, unknown>,
    }));
    cardsCount += cards.length;
    boards.push({
      id: bDoc.id,
      data: bDoc.data() as Record<string, unknown>,
      cards,
    });
  }

  const snapshot: WorkspaceBackupSnapshot = {
    id: `bkp-${Date.now().toString(36)}`,
    label: clampString(label, 100),
    createdAt: new Date().toISOString(),
    createdBy: auth.currentUser?.email || 'admin',
    departmentsCount: departments.filter((d) => !isReservedDepartmentDoc(d.id, d.data.color)).length,
    usersCount,
    boardsCount: boards.length,
    cardsCount,
    data: {
      departments,
      boards,
    },
  };

  try {
    const existing = getSavedDatabaseBackups();
    const updated = [snapshot, ...existing].slice(0, 5);
    localStorage.setItem(DB_BACKUP_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }

  await logWorkspaceActivity({
    actorUid: auth.currentUser?.uid || 'admin',
    actorName: auth.currentUser?.displayName || 'المدير',
    action: 'أخذ نسخة احتياطية من قاعدة البيانات',
    targetType: 'backup',
    targetId: snapshot.id,
    details: `${snapshot.label} (${snapshot.boardsCount} بورد، ${snapshot.cardsCount} كارت)`,
  });

  return snapshot;
}

export async function restoreDatabaseBackupSnapshot(snapshotId: string): Promise<void> {
  const backups = getSavedDatabaseBackups();
  const target = backups.find((b) => b.id === snapshotId);
  if (!target) {
    throw new Error('لم يتم العثور على النسخة الاحتياطية المطلوبة.');
  }

  for (const boardEntry of target.data.boards) {
    const bRef = doc(db, 'boards', sanitizeId(boardEntry.id));
    await setDoc(
      bRef,
      {
        ...boardEntry.data,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    for (const cardEntry of boardEntry.cards) {
      const cRef = doc(db, 'boards', sanitizeId(boardEntry.id), 'cards', sanitizeId(cardEntry.id));
      await setDoc(
        cRef,
        {
          ...cardEntry.data,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  }

  await logWorkspaceActivity({
    actorUid: auth.currentUser?.uid || 'admin',
    actorName: auth.currentUser?.displayName || 'المدير',
    action: 'استعادة نسخة احتياطية (Rollback)',
    targetType: 'backup',
    targetId: target.id,
    details: `تم استرجاع النسخة: ${target.label}`,
  });
}

