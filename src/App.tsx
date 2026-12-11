import { Component, useState, useRef, useEffect, useMemo, type ReactNode } from 'react';
import {
  DndContext,
  DragOverlay,
  useDroppable,
  useSensor,
  useSensors,
  PointerSensor,
  closestCorners,
  closestCenter,
  type CollisionDetection,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  horizontalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Plus,
  X,
  Trash2,
  Kanban as BoardIcon,
  GripVertical,
  Home,
  Layers,
  CalendarDays,
  ImagePlus,
  Loader2,
  KeyRound,
  FileText,
  CheckSquare,
  Flag,
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  Check,
  FolderTree,
  Sparkles,
  ExternalLink,
  Edit3,
  Palette,
  Cloud,
  AlertTriangle,
  RefreshCw,
  Upload,
  Eye,
  Users,
  Shield,
  Lock,
  LogOut,
  Building2,
  Phone,
  Hash,
  Copy,
  Pin,
  UserCheck,
  UserPlus,
  Search,
  Type,
  RefreshCw as SyncIcon,
  Ruler,
  Send,
  Volume2,
  Settings,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { v4 as uuidv4 } from 'uuid';
import confetti from 'canvas-confetti';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  EMPTY_VISIBILITY,
  FIXED_CLIENTS_BOARD_ID,
  FIXED_SALES_BOARD_ID,
  FIXED_DESIGNERS_BOARD_ID,
  DEFAULT_FINISHING_CATEGORIES,
  isClientsBoard,
  isSalesBoard,
  isDesignersBoard,
  isUserInSales,
  isUserDesignerOnly,
  generateNextClientCode,
  ensureFixedClientsBoardInFirestore,
  resolveWorkspaceSession,
  signOutUser,
  canUserSeeBoard,
  canUserSeeColumn,
  computeCardVisibleTo,
  getUserBoardPermission,
  purgeAllWorkspaceBoards,
  purgeAllBoardsExceptClients,
  createCardWithMultiBoardSync,
  updateCardAndSyncSiblingsInFirestore,
  syncCardToBoards,
  syncWorkspaceVisibility,
  subscribeDepartments,
  subscribeManagedUsers,
  subscribeUserInvites,
  subscribeUserNotifications,
  subscribeFinishingCategories,
  dispatchSalesTaskToDesignerInFirestore,
  submitDesignerDesignInFirestore,
  sendNotificationInFirestore,
  updateCardVisibilityInFirestore,
  subscribeBoards,
  subscribeBoardCards,
  createBoardInFirestore,
  updateBoardMetaInFirestore,
  deleteBoardFromFirestore,
  createCardInFirestore,
  updateCardInFirestore,
  updateCardsOrderInFirestore,
  deleteCardFromFirestore,
  moveCardAcrossBoardsInFirestore,
  importLocalBoardsToFirestore,
  getBoardCardsCount,
  isTransientFirestoreConnectionError,
  type BoardKind,
  type DepartmentRecord,
  type ManagedUserRecord,
  type UserInviteRecord,
  type NotificationRecord,
  type VisibilityConfig,
  type VisibilityMode,
  type ColumnMeta,
  type UserPermissions,
  type WorkspaceSession,
  type FirestoreBoardRecord,
  type FirestoreCardRecord,
  type FinishingCategoryRecord,
  type OrderReferenceFile,
  type OrderSpecs,
  type DesignSubmissionRecord,
  type SalesTaskStatus,
  type TaskLifecycleStatus,
  type TaskAssignmentRecord,
  type TaskCommentRecord,
  TASK_LIFECYCLE_META,
  filterCardsForStrictVisibility,
  canUserCreateTask,
  canUserEditTaskDetails,
  canUserDeleteOrArchiveTask,
  checkDeadlinesAndDispatchAlerts,
  triggerDesktopNotificationViaServiceWorker,
  playNotificationChimeIfEnabled,
} from './firebase';
import {
  AuthScreen,
  NotificationsBell,
  NotificationsPage,
  PurgeBoardsPage,
  VisibilityControlModal,
  UsersManagementPage,
  UsersBoardModal,
  UserHeaderBadge,
  DEPT_COLORS,
} from './AdminWorkspace';
import {
  ForcePasswordChangeModal,
  ViewAsUserBanner,
  PermissionsMatrixModal,
  EnterpriseTaskRoutingModal,
  TaskLifecycleAndCommentsPanel,
  NotificationSettingsAndWebPushModal,
  AdminEnterpriseDashboardModal,
  EnterpriseSearchFilterBar,
  EnterpriseSidebarTriggerButton,
  DEFAULT_ENTERPRISE_FILTERS,
  type EnterpriseFilterState,
} from './EnterpriseSystem';
import { FontSelectorModal } from './FontSelectorModal';
import { getUserFontPreference, applyFontToDOM } from './fontManager';
import { MobileBottomNav } from './MobileBottomNav';
import { ParentCardModal, type ParentCardModalData } from './ParentCardModal';
import { SmoothDropdown } from './SmoothDropdown';
import { AdaptiveCardImage } from './AdaptiveCardImage';
import { SalesTaskPage } from './SalesTaskPage';
import { uploadFileToGofile } from './gofileService';

const SMOOTH_EASE = [0.16, 1, 0.3, 1] as const;

// ---- Image Upload & Cover Processing Pipeline ----
// Stores user-provided ImgBB key if they explicitly choose external cloud hosting
const IMGBB_API_KEY_STORAGE = 'imgbb-api-key';

export const getCustomImgbbApiKey = (): string => {
  const envKey = (import.meta as any).env?.VITE_IMGBB_API_KEY || '';
  if (envKey) return envKey;
  return localStorage.getItem(IMGBB_API_KEY_STORAGE) || '';
};

export const setStoredImgbbApiKey = (key: string) => {
  if (key.trim()) {
    localStorage.setItem(IMGBB_API_KEY_STORAGE, key.trim());
  } else {
    localStorage.removeItem(IMGBB_API_KEY_STORAGE);
  }
};

// Preset high quality cover gallery for quick selection
export const PRESET_COVERS = [
  {
    name: 'تدرج ليلي كوني',
    url: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=80',
  },
  {
    name: 'برمجة وتطوير',
    url: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=800&q=80',
  },
  {
    name: 'طبيعة هادئة',
    url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=800&q=80',
  },
  {
    name: 'تجريد فني حديث',
    url: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?auto=format&fit=crop&w=800&q=80',
  },
  {
    name: 'مساحة عمل مكتبية',
    url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=800&q=80',
  },
  {
    name: 'أضواء نيون سايبر',
    url: 'https://images.unsplash.com/photo-1508739773434-c26b3d09e071?auto=format&fit=crop&w=800&q=80',
  },
];

/**
 * Converts any File or Blob to a fast, compressed, high-quality Base64 Data URL.
 * Resizes down to max 800x500 for optimal card cover balance between quality & storage.
 * Completely local, instant (~20ms), 0 network dependencies, works in iframes and offline.
 */
export function fileToOptimizedDataUrl(file: File | Blob): Promise<string> {
  return new Promise((resolve) => {
    // If it's an SVG, load text directly to avoid rasterization issues
    if (file.type === 'image/svg+xml') {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 800;
          const MAX_HEIGHT = 500;
          let width = img.width;
          let height = img.height;

          if (width > MAX_WIDTH || height > MAX_HEIGHT) {
            const ratio = Math.min(MAX_WIDTH / width, MAX_HEIGHT / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);

          // Try webp first, fallback to jpeg
          try {
            const webpUrl = canvas.toDataURL('image/webp', 0.82);
            if (webpUrl && webpUrl.startsWith('data:image/webp')) {
              resolve(webpUrl);
              return;
            }
          } catch {
            // fallback
          }

          resolve(canvas.toDataURL('image/jpeg', 0.8));
        } catch {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

/**
 * Optional upload to ImgBB if the user specifically provided their own API key.
 * Uses a strict 5s timeout with AbortController so it never hangs.
 */
async function uploadToImgbbOptional(file: File | Blob, apiKey: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const formData = new FormData();
    formData.append('image', file);
    formData.append('key', apiKey);

    const res = await fetch('https://api.imgbb.com/1/upload', {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!res.ok) return null;
    const json = await res.json();
    if (json?.success && json?.data?.url) {
      return json.data.url as string;
    }
  } catch (e) {
    console.warn('Optional ImgBB upload skipped, using local image:', e);
  }
  return null;
}

/**
 * Universal image upload function:
 * 1. Immediately produces a lightweight, beautiful local Data URL (0 latency, 100% reliable).
 * 2. If user has configured their own custom ImgBB key, tries to upgrade to cloud URL.
 * 3. Never fails, never blocks, never throws an unhandled error.
 */
export async function uploadImageWithFallback(file: File | Blob): Promise<string> {
  const localUrl = await fileToOptimizedDataUrl(file);
  const userApiKey = getCustomImgbbApiKey();

  // If user entered their own API key, try uploading to cloud
  if (userApiKey && userApiKey.trim()) {
    try {
      const cloudUrl = await uploadToImgbbOptional(file, userApiKey.trim());
      if (cloudUrl) return cloudUrl;
    } catch {
      // gracefully keep local URL
    }
  }

  return localUrl;
}

// Dedicated Full Page for Image Upload Settings & optional ImgBB API key
function ImgbbSettingsModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [key, setKey] = useState(getCustomImgbbApiKey());
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setKey(getCustomImgbbApiKey());
      setSavedSuccess(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleSave = () => {
    setStoredImgbbApiKey(key);
    setSavedSuccess(true);
    setTimeout(() => {
      onClose();
    }, 550);
  };

  const handleClear = () => {
    setStoredImgbbApiKey('');
    setKey('');
    setSavedSuccess(true);
    setTimeout(() => {
      onClose();
    }, 550);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="imgbb-settings-page"
          initial={{ opacity: 0, y: 12, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.985 }}
          transition={{ duration: 0.26, ease: SMOOTH_EASE }}
          className="fixed inset-0 z-[72] overflow-y-auto uiverse-dot-pattern-bg text-white flex flex-col"
        >
      <header className="sticky top-0 z-30 bg-[#141414] border-b border-[#2A2A2A] px-4 sm:px-8 py-3.5">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors shrink-0"
            >
              <ArrowRight className="w-4 h-4 text-blue-400" />
              <span>رجوع</span>
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-bold text-white flex items-center gap-2 truncate">
                <KeyRound className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400 shrink-0" />
                <span className="truncate">إعدادات رفع وحفظ الصور</span>
              </h1>
              <p className="text-[11px] text-gray-400 hidden sm:block">
                التحكم بطريقة حفظ صور أغلفة المهام والمفتاح السحابي الاختياري
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-8 md:pl-20 py-6 sm:py-10 pb-28 md:pb-12">
        <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-7 space-y-5">
          <div className="bg-[#1C1C1C] border border-emerald-500/30 rounded-xl p-4 text-xs sm:text-sm text-gray-300 space-y-1.5">
            <div className="flex items-center gap-2 text-emerald-400 font-bold">
              <Check className="w-4 h-4" />
              <span>الحفظ المباشر الذكي مفعل تلقائياً</span>
            </div>
            <p className="text-gray-400 leading-relaxed">
              يمكنك رفع الصور من جهازك، سحبها وإفلاتها مباشرة، أو لصقها عبر (Ctrl+V) بدون الحاجة لأي مفاتيح أو إعدادات خارجية.
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs sm:text-sm font-bold text-gray-200">
              مفتاح ImgBB السحابي (اختياري فقط)
            </label>
            <p className="text-xs text-gray-400 leading-relaxed">
              إذا أردت رفع الصور إلى سحابة ImgBB الخارجية بدلاً من الحفظ المدمج، ضع المفتاح هنا. يمكنك تركه فارغاً.
            </p>
            <input
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="اتركه فارغاً للاعتماد على الرفع المباشر الفوري..."
              dir="ltr"
              className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm focus:outline-none focus:border-blue-500 font-mono text-white placeholder-gray-500"
            />
          </div>

          {savedSuccess && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs sm:text-sm text-emerald-300 font-medium flex items-center gap-2">
              <Check className="w-4 h-4" />
              <span>تم حفظ الإعدادات بنجاح!</span>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-2 border-t border-[#323232]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 py-2.5 border border-[#444444] rounded-xl text-gray-300 hover:bg-[#333333] text-sm transition-colors"
            >
              إلغاء والعودة
            </button>
            {key && (
              <button
                type="button"
                onClick={handleClear}
                className="min-h-[44px] px-4 py-2.5 border border-rose-500/40 text-rose-300 hover:bg-rose-500/15 rounded-xl text-sm font-medium transition-colors"
              >
                مسح المفتاح
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[44px] px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold text-sm transition-colors"
            >
              حفظ الإعدادات
            </button>
          </div>
        </section>
      </main>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// Data Types
export interface Card {
  id: string;
  title: string;
  syncId?: string;
  clientCode?: string;
  clientPhone?: string;
  description?: string;
  imageUrl?: string;
  dueDate?: string;
  priority?: 'low' | 'medium' | 'high';
  checklist?: { id: string; text: string; done: boolean }[];
  subCards?: Card[]; // Recursive nested cards! Supports cards inside cards inside cards
  completed?: boolean;
  taskStatus?: SalesTaskStatus;
  orderSpecs?: OrderSpecs;
  referenceFiles?: OrderReferenceFile[];
  voiceNoteUrl?: string;
  voiceNoteGofileUrl?: string;
  assignedDesignerId?: string;
  assignedDesignerName?: string;
  createdByUid?: string;
  createdByName?: string;
  designSubmission?: DesignSubmissionRecord;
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
  isolatedFromParentCard?: boolean;
  visibilityMode?: VisibilityMode;
  allowedDepartmentIds?: string[];
  deniedDepartmentIds?: string[];
  allowedUserIds?: string[];
  deniedUserIds?: string[];
  visibleTo?: string[];
  createdAt: string;
}

export const PRIORITY_META: Record<'low' | 'medium' | 'high', { label: string; className: string; dot: string }> = {
  low: {
    label: 'منخفضة',
    className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    dot: 'bg-emerald-400',
  },
  medium: {
    label: 'متوسطة',
    className: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    dot: 'bg-amber-400',
  },
  high: {
    label: 'عالية',
    className: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    dot: 'bg-rose-400',
  },
};

export interface Column {
  id: string;
  title: string;
  departmentId?: string;
  visibilityMode?: VisibilityMode;
  allowedDepartmentIds?: string[];
  deniedDepartmentIds?: string[];
  allowedUserIds?: string[];
  deniedUserIds?: string[];
  cards: Card[];
}

export interface Board {
  id: string;
  title: string;
  boardKind?: BoardKind;
  isFixed?: boolean;
  columns: Column[];
  visibilityMode?: VisibilityMode;
  allowedDepartmentIds?: string[];
  deniedDepartmentIds?: string[];
  allowedUserIds?: string[];
  deniedUserIds?: string[];
  visibleTo?: string[];
  createdAt: string;
}

// Recursive Helper Functions
export interface CardLocation {
  card: Card;
  parentCard: Card | null;
  columnId: string;
  columnTitle: string;
  path: Card[]; // from root ancestor down to current card
}

export function findCardInBoard(board: Board, targetId: string): CardLocation | null {
  for (const col of board.columns) {
    const loc = searchCards(col.cards, targetId, null, col.id, col.title, []);
    if (loc) return loc;
  }
  return null;
}

function searchCards(
  cards: Card[],
  targetId: string,
  parent: Card | null,
  columnId: string,
  columnTitle: string,
  currentPath: Card[]
): CardLocation | null {
  for (const card of cards) {
    const newPath = [...currentPath, card];
    if (card.id === targetId) {
      return { card, parentCard: parent, columnId, columnTitle, path: newPath };
    }
    if (card.subCards && card.subCards.length > 0) {
      const found = searchCards(card.subCards, targetId, card, columnId, columnTitle, newPath);
      if (found) return found;
    }
  }
  return null;
}

export function updateCardInCards(cards: Card[], targetId: string, updates: Partial<Card>): Card[] {
  return cards.map((card) => {
    if (card.id === targetId) {
      return { ...card, ...updates };
    }
    if (card.subCards && card.subCards.length > 0) {
      return {
        ...card,
        subCards: updateCardInCards(card.subCards, targetId, updates),
      };
    }
    return card;
  });
}

export function addSubCardToCards(cards: Card[], parentId: string, newCard: Card): Card[] {
  return cards.map((card) => {
    if (card.id === parentId) {
      return {
        ...card,
        subCards: [...(card.subCards || []), newCard],
      };
    }
    if (card.subCards && card.subCards.length > 0) {
      return {
        ...card,
        subCards: addSubCardToCards(card.subCards, parentId, newCard),
      };
    }
    return card;
  });
}

export function deleteCardFromCards(cards: Card[], targetId: string): Card[] {
  return cards
    .filter((card) => card.id !== targetId)
    .map((card) => {
      if (card.subCards && card.subCards.length > 0) {
        return {
          ...card,
          subCards: deleteCardFromCards(card.subCards, targetId),
        };
      }
      return card;
    });
}

export function getSubCardsStats(card: Card): { total: number; completed: number; progress: number } {
  const subCards = card.subCards || [];
  if (subCards.length === 0) return { total: 0, completed: 0, progress: 0 };

  let total = 0;
  let completed = 0;

  function countRecursive(items: Card[]) {
    for (const item of items) {
      total++;
      if (item.completed) completed++;
      if (item.subCards && item.subCards.length > 0) {
        countRecursive(item.subCards);
      }
    }
  }

  countRecursive(subCards);
  const progress = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, progress };
}

// Keep columns with 0 tasks at the end
export function sortColumnsEmptyLast(columns: Column[]): Column[] {
  const nonEmpty = columns.filter((col) => col.cards.length > 0);
  const empty = columns.filter((col) => col.cards.length === 0);
  return [...nonEmpty, ...empty];
}

// Helper to read any pre-existing local boards for optional one-click cloud migration
const readSavedLocalBoards = (): Board[] => {
  const saved = localStorage.getItem('trello-boards');
  if (!saved) return [];
  try {
    const parsed = JSON.parse(saved) as Board[];
    if (Array.isArray(parsed)) {
      return parsed.map((b) => ({
        ...b,
        columns: sortColumnsEmptyLast(b.columns || []),
      }));
    }
  } catch {
    // ignore malformed localStorage
  }
  return [];
};

const createStarterBoardTemplate = (): Board => ({
  id: uuidv4(),
  title: 'مشروعي الأول',
  createdAt: new Date().toISOString(),
  columns: [
    {
      id: uuidv4(),
      title: 'قائمة المهام',
      cards: [
        {
          id: uuidv4(),
          title: 'تصميم واجهة المستخدم',
          description: 'تصميم لوحة التحكم والصفحات التفصيلية للمهام بالدارك مود #1F1F1F',
          priority: 'high',
          dueDate: new Date(Date.now() + 86400000 * 2).toISOString(),
          createdAt: new Date().toISOString(),
          checklist: [
            { id: uuidv4(), text: 'تجهيز لوحة الألوان الداكنة #1F1F1F', done: true },
            { id: uuidv4(), text: 'تحسين تباين النصوص والعناصر بدقة', done: false },
          ],
          subCards: [
            {
              id: uuidv4(),
              title: 'تصميم شاشات الموبايل',
              priority: 'medium',
              createdAt: new Date().toISOString(),
              checklist: [{ id: uuidv4(), text: 'اختبار اللمس والسحب', done: false }],
              subCards: [
                {
                  id: uuidv4(),
                  title: 'رسم نموذج مبدئي (Wireframe)',
                  priority: 'low',
                  completed: true,
                  createdAt: new Date().toISOString(),
                },
                {
                  id: uuidv4(),
                  title: 'تحديد أحجام الخطوط',
                  priority: 'medium',
                  createdAt: new Date().toISOString(),
                },
              ],
            },
            {
              id: uuidv4(),
              title: 'اختيار الخطوط والأيقونات',
              completed: true,
              priority: 'low',
              createdAt: new Date().toISOString(),
            },
          ],
        },
        {
          id: uuidv4(),
          title: 'تطوير الـ Backend',
          priority: 'medium',
          createdAt: new Date().toISOString(),
        },
      ],
    },
    {
      id: uuidv4(),
      title: 'قيد التنفيذ',
      cards: [
        {
          id: uuidv4(),
          title: 'إعداد قاعدة البيانات وحفظ الحالة',
          priority: 'high',
          createdAt: new Date().toISOString(),
        },
      ],
    },
    {
      id: uuidv4(),
      title: 'مكتمل',
      cards: [
        {
          id: uuidv4(),
          title: 'تحليل المتطلبات وهيكلة الكروت المتداخلة',
          completed: true,
          priority: 'low',
          createdAt: new Date().toISOString(),
        },
      ],
    },
  ],
});

// Dedicated Full Page for Board Switcher
function BoardSwitcherModal({
  isOpen,
  boards,
  currentBoardId,
  onSelectBoard,
  onGoHome,
  onClose,
}: {
  isOpen: boolean;
  boards: Board[];
  currentBoardId: string;
  onSelectBoard: (boardId: string) => void;
  onGoHome: () => void;
  onClose: () => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery('');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const filteredBoards = boards.filter((b) =>
    b.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  return (
    <div className="min-h-screen bg-transparent text-white flex flex-col">
      <header className="sticky top-0 z-30 bg-[#141414] border-b border-[#2A2A2A] px-4 sm:px-8 py-3.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors shrink-0"
            >
              <ArrowRight className="w-4 h-4 text-blue-400" />
              <span>رجوع</span>
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-bold text-white flex items-center gap-2 truncate">
                <ArrowLeftRight className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400 shrink-0" />
                <span className="truncate">التنقل بين البوردات</span>
              </h1>
              <p className="text-[11px] text-gray-400 hidden sm:block">
                اختر اللوحة المستهدفة للانتقال إليها مباشرة أو ارجع للوحة الرئيسية
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onGoHome();
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-xs font-bold text-gray-200 hover:text-white flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <Home className="w-4 h-4 text-blue-400" />
            <span>كل البوردات</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 md:pl-20 py-6 pb-28 md:pb-12 space-y-5">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث باسم البورد..."
            className="w-full min-h-[44px] pr-10 pl-4 py-2.5 bg-[#262626] border border-[#383838] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        {filteredBoards.length === 0 ? (
          <div className="bg-[#262626] border border-dashed border-[#383838] rounded-2xl p-10 text-center text-sm text-gray-400">
            لا توجد بوردات مطابقة للبحث.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredBoards.map((b) => {
              const isCurrent = b.id === currentBoardId;
              const isClients = isClientsBoard(b);
              const totalCards = b.columns.reduce((acc, col) => acc + col.cards.length, 0);
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    onSelectBoard(b.id);
                    onClose();
                  }}
                  className={`text-right p-4 sm:p-5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                    isCurrent
                      ? 'bg-blue-600/15 border-blue-500/60 text-white'
                      : isClients
                      ? 'bg-[#262626] hover:bg-[#2C2C2C] border-amber-500/40 hover:border-amber-400/70 text-gray-200'
                      : 'bg-[#262626] hover:bg-[#2C2C2C] border-[#383838] hover:border-blue-500/50 text-gray-200'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-3 h-3 rounded-full shrink-0 ${
                        isCurrent ? 'bg-blue-400' : isClients ? 'bg-amber-400' : 'bg-gray-500'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-sm sm:text-base truncate flex items-center gap-2">
                        <span className="truncate">{b.title}</span>
                        {isClients && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35 shrink-0">
                            <Pin className="w-2.5 h-2.5" />
                            ثابت
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-gray-400 flex items-center gap-2 mt-1 tabular-nums">
                        <span>{b.columns.length} قوائم</span>
                        <span>·</span>
                        <span>{isClients ? `${totalCards} عملاء` : `${totalCards} مهام`}</span>
                      </div>
                    </div>
                  </div>

                  {isCurrent ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-blue-500/20 text-blue-300 border border-blue-500/40 shrink-0">
                      <Check className="w-3.5 h-3.5" />
                      الحالي
                    </span>
                  ) : (
                    <ArrowLeft className="w-4 h-4 text-gray-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

// Dedicated Full Page for Moving a Card Across Boards / Columns
function MoveCardModal({
  isOpen,
  card,
  boards,
  currentBoardId,
  currentColumnId,
  onMove,
  onClose,
}: {
  isOpen: boolean;
  card: Card;
  boards: Board[];
  currentBoardId: string;
  currentColumnId: string;
  onMove: (boardId: string, columnId: string) => void;
  onClose: () => void;
}) {
  const [selectedBoardId, setSelectedBoardId] = useState(currentBoardId);
  const [selectedColumnId, setSelectedColumnId] = useState('');

  useEffect(() => {
    if (isOpen) {
      setSelectedBoardId(currentBoardId);
      setSelectedColumnId('');
    }
  }, [isOpen, currentBoardId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const selectedBoard = boards.find((b) => b.id === selectedBoardId);
  const availableColumns =
    selectedBoard?.columns.filter(
      (c) => c.id !== currentColumnId || selectedBoardId !== currentBoardId
    ) || [];

  useEffect(() => {
    if (availableColumns.length > 0 && !availableColumns.some((c) => c.id === selectedColumnId)) {
      setSelectedColumnId(availableColumns[0].id);
    } else if (availableColumns.length === 0) {
      setSelectedColumnId('');
    }
  }, [selectedBoardId, boards, currentBoardId, currentColumnId, selectedColumnId]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="move-card-page"
          initial={{ opacity: 0, y: 12, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.985 }}
          transition={{ duration: 0.26, ease: SMOOTH_EASE }}
          className="fixed inset-0 z-[72] overflow-y-auto uiverse-dot-pattern-bg text-white flex flex-col"
        >
      <header className="sticky top-0 z-30 bg-[#141414] border-b border-[#2A2A2A] px-4 sm:px-8 py-3.5">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors shrink-0"
            >
              <ArrowRight className="w-4 h-4 text-blue-400" />
              <span>رجوع</span>
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-bold text-white flex items-center gap-2 truncate">
                <Layers className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400 shrink-0" />
                <span className="truncate">نقل المهمة: {card.title}</span>
              </h1>
              <p className="text-[11px] text-gray-400 hidden sm:block">
                اختر اللوحة المستهدفة والقائمة التي تريد نقل المهمة إليها
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-8 md:pl-20 py-6 pb-28 md:pb-12 space-y-6">
        {/* Step 1: Select Destination Board */}
        <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="text-sm font-bold text-white">1. اختر اللوحة المستهدفة</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {boards.map((b) => {
              const selected = b.id === selectedBoardId;
              const isClients = isClientsBoard(b);
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setSelectedBoardId(b.id);
                    setSelectedColumnId('');
                  }}
                  className={`min-h-[52px] text-right px-4 py-3 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                    selected
                      ? 'bg-blue-600/20 border-blue-500 text-white'
                      : 'bg-[#1C1C1C] border-[#444444] text-gray-300 hover:border-[#555555]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        isClients ? 'bg-amber-400' : 'bg-blue-400'
                      }`}
                    />
                    <span className="text-sm font-bold truncate">{b.title}</span>
                  </div>
                  {selected && <Check className="w-4 h-4 text-blue-400 shrink-0" />}
                </button>
              );
            })}
          </div>
        </section>

        {/* Step 2: Select Destination Column */}
        <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="text-sm font-bold text-white">2. اختر القائمة المستهدفة</h2>
          {availableColumns.length === 0 ? (
            <p className="text-xs sm:text-sm text-gray-400 py-6 text-center border border-dashed border-[#383838] rounded-xl">
              لا توجد قوائم أخرى متاحة للنقل داخل هذه اللوحة. اختر لوحة أخرى بالأعلى.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {availableColumns.map((c) => {
                const selected = c.id === selectedColumnId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedColumnId(c.id)}
                    className={`min-h-[48px] text-right px-4 py-3 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                      selected
                        ? 'bg-emerald-600/20 border-emerald-500 text-emerald-100 font-bold'
                        : 'bg-[#1C1C1C] border-[#444444] text-gray-300 hover:border-[#555555]'
                    }`}
                  >
                    <span className="text-sm truncate">{c.title}</span>
                    {selected && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2.5 border border-[#444444] rounded-xl text-sm text-gray-300 hover:bg-[#303030] transition-colors"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={() => {
              if (selectedColumnId) {
                onMove(selectedBoardId, selectedColumnId);
              }
            }}
            disabled={!selectedColumnId}
            className="min-h-[44px] px-7 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            تأكيد نقل المهمة
          </button>
        </div>
      </main>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// Sortable Sub-Card Item for TaskDetailsPage (Fully Responsive Mobile/Tablet/Desktop)
function SortableSubCardItem({
  sub,
  canEdit,
  canDelete,
  onToggleComplete,
  onOpenCard,
  onDeleteSubCard,
}: {
  sub: Card;
  canEdit: boolean;
  canDelete: boolean;
  onToggleComplete: () => void;
  onOpenCard: () => void;
  onDeleteSubCard: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: sub.id });

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
  };

  const nestedStats = getSubCardsStats(sub);

  return (
    <div ref={setNodeRef} style={style}>
      <motion.div
        initial={{ opacity: 0, y: -10, scale: 0.96, height: 0, marginBottom: 0 }}
        animate={{ opacity: 1, y: 0, scale: 1, height: 'auto', marginBottom: 10 }}
        exit={{
          opacity: 0,
          scale: 0.93,
          y: -6,
          height: 0,
          marginBottom: 0,
          transition: { duration: 0.22, ease: SMOOTH_EASE },
        }}
        transition={{ duration: 0.26, ease: SMOOTH_EASE }}
        className="overflow-hidden"
      >
        <div
          className={`group flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 bg-[#2A2A2A] hover:bg-[#323232] border border-[#404040] hover:border-blue-500/45 border-r-4 ${
            sub.completed
              ? 'border-r-emerald-500/80 opacity-85'
              : sub.priority === 'high'
              ? 'border-r-rose-500'
              : sub.priority === 'medium'
              ? 'border-r-amber-500'
              : 'border-r-blue-500/70'
          } rounded-xl transition-all`}
        >
          {/* Row 1: Grip + Checkbox + Title & Metadata */}
          <div className="flex items-start gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              {...attributes}
              {...listeners}
              className="p-1.5 -mr-1 text-gray-400 hover:text-white cursor-grab active:cursor-grabbing shrink-0 touch-none"
              title="سحب لإعادة الترتيب"
            >
              <GripVertical className="w-4 h-4" />
            </button>

            <input
              type="checkbox"
              checked={!!sub.completed}
              disabled={!canEdit}
              onChange={onToggleComplete}
              className="mt-1 w-4 h-4 accent-emerald-500 cursor-pointer rounded shrink-0 disabled:opacity-50"
            />

            <div
              onClick={onOpenCard}
              className="flex-1 min-w-0 cursor-pointer"
            >
              <p
                className={`text-sm font-semibold leading-snug break-words transition-colors group-hover:text-blue-300 ${
                  sub.completed ? 'line-through text-gray-400' : 'text-white'
                }`}
              >
                {sub.title}
              </p>

              <div className="mt-1.5 flex items-center gap-x-2 gap-y-1 flex-wrap text-[11px] text-gray-400">
                <span
                  className={sub.completed ? 'text-emerald-300 font-medium' : 'text-gray-400'}
                >
                  {sub.completed ? 'مكتمل' : 'قيد التنفيذ'}
                </span>
                {sub.priority && (
                  <>
                    <span className="text-gray-600">·</span>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${PRIORITY_META[sub.priority].className}`}
                    >
                      {PRIORITY_META[sub.priority].label}
                    </span>
                  </>
                )}
                {nestedStats.total > 0 && (
                  <>
                    <span className="text-gray-600">·</span>
                    <span className="inline-flex items-center gap-1 text-blue-300 tabular-nums">
                      <Layers className="w-3 h-3" />
                      {nestedStats.completed}/{nestedStats.total}
                    </span>
                  </>
                )}
                {sub.checklist && sub.checklist.length > 0 && (
                  <>
                    <span className="text-gray-600">·</span>
                    <span className="inline-flex items-center gap-1 text-purple-300 tabular-nums">
                      <CheckSquare className="w-3 h-3" />
                      {sub.checklist.filter((i) => i.done).length}/{sub.checklist.length}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Action buttons (full bottom row on mobile, compact inline on desktop) */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#363636] sm:pt-0 sm:border-t-0 shrink-0">
            <button
              type="button"
              onClick={onOpenCard}
              className="flex-1 sm:flex-none min-h-[38px] px-3 py-1.5 bg-[#202020] hover:bg-blue-600 text-gray-200 hover:text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors border border-[#3E3E3E]"
              title="فتح صفحة هذا الكارت الفرعي"
            >
              <span>فتح التفاصيل</span>
              <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-0" />
            </button>

            {canDelete && (
              <button
                type="button"
                onClick={onDeleteSubCard}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 rounded-lg border border-[#3A3A3A] sm:border-transparent transition-colors"
                title="حذف الكارت الفرعي"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}

// ==========================================
// DEDICATED FULL PAGE FOR TASK DETAILS
// (صفحة متجاوبة بالكامل للهواتف والتابلت والكمبيوتر)
// ==========================================
function TaskDetailsPage({
  card,
  boardId,
  boardTitle,
  isClients,
  columnTitle,
  path,
  onUpdateCard,
  onAddSubCard,
  onDeleteCard,
  onOpenCard,
  onBack,
  allColumns,
  onMoveToColumn,
  isAdmin,
  permissions,
  currentProfile,
  departments,
  users,
  notifications,
  boardVisibility,
  columnMeta,
  onUpdateCardVisibility,
  allBoards,
  onSyncCardToBoards,
  onDispatchDraftToDesigner,
  onSubmitDesignerDesign,
  onOpenNotifications,
  onSignOut,
}: {
  card: Card;
  boardId: string;
  boardTitle: string;
  isClients?: boolean;
  columnTitle: string;
  path: Card[];
  onUpdateCard: (updates: Partial<Card>) => void;
  onAddSubCard: (parentCardId: string, title: string) => void;
  onDeleteCard: () => void;
  onOpenCard: (cardId: string) => void;
  onBack: () => void;
  allColumns: { id: string; title: string }[];
  onMoveToColumn: (targetColumnId: string) => void;
  isAdmin: boolean;
  permissions: UserPermissions;
  currentProfile: ManagedUserRecord;
  departments: DepartmentRecord[];
  users: ManagedUserRecord[];
  notifications: NotificationRecord[];
  boardVisibility: VisibilityConfig;
  columnMeta?: ColumnMeta;
  onUpdateCardVisibility?: (nextVis: VisibilityConfig, notifyUsers?: boolean) => void;
  allBoards?: FirestoreBoardRecord[];
  onSyncCardToBoards?: (desiredBoardIds: string[]) => Promise<void>;
  onDispatchDraftToDesigner?: (designer: { uid: string; displayName: string }) => Promise<void>;
  onSubmitDesignerDesign?: (submission: DesignSubmissionRecord) => Promise<void>;
  onOpenNotifications?: () => void;
  onSignOut: () => void;
}) {
  const [editTitle, setEditTitle] = useState(card.title);
  const [editPhone, setEditPhone] = useState(card.clientPhone || '');
  const [phoneSaved, setPhoneSaved] = useState(false);
  const [copiedField, setCopiedField] = useState<'code' | 'phone' | null>(null);
  const [editDesc, setEditDesc] = useState(card.description || '');
  const [descEditing, setDescEditing] = useState(false);
  const [newSubCardTitle, setNewSubCardTitle] = useState('');
  const [newCheckItem, setNewCheckItem] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [showImageUrlBox, setShowImageUrlBox] = useState(false);
  const [showPresetCovers, setShowPresetCovers] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isPageDragOver, setIsPageDragOver] = useState(false);
  const [showVisibilityModal, setShowVisibilityModal] = useState(false);
  const [syncBoardIds, setSyncBoardIds] = useState<string[]>([boardId]);
  const [isSyncingBoards, setIsSyncingBoards] = useState(false);
  const [syncSavedMsg, setSyncSavedMsg] = useState(false);

  // Designer submission & Draft dispatch states
  const [isSubmittingDesign, setIsSubmittingDesign] = useState(false);
  const [designUploadPct, setDesignUploadPct] = useState(0);
  const [designNotes, setDesignNotes] = useState('');
  const [designSubmittedSuccess, setDesignSubmittedSuccess] = useState(false);
  const [draftTargetDesignerUid, setDraftTargetDesignerUid] = useState(card.assignedDesignerId || '');
  const [isDispatchingDraft, setIsDispatchingDraft] = useState(false);
  const designFileInputRef = useRef<HTMLInputElement>(null);

  // Strict RBAC enforcement using enterprise role matrix
  const isDesignerViewer =
    !isAdmin &&
    Boolean(
      (card.assignedDesignerId &&
        card.assignedDesignerId === currentProfile.uid &&
        card.createdByUid !== currentProfile.uid) ||
        isUserDesignerOnly(currentProfile, isAdmin, departments, allBoards || []) ||
        isDesignersBoard({ id: boardId, title: boardTitle }) ||
        currentProfile.jobRole === 'designer'
    );

  const canEdit =
    !isDesignerViewer &&
    canUserEditTaskDetails(currentProfile, card) &&
    (isAdmin || permissions.canEditCards);
  const canCreate =
    !isDesignerViewer &&
    canUserCreateTask(currentProfile, boardId) &&
    (isAdmin || permissions.canCreateCards);
  const canMove = !isDesignerViewer && (isAdmin || permissions.canMoveCards);
  const canDelete =
    !isDesignerViewer &&
    canUserDeleteOrArchiveTask(currentProfile, card) &&
    (isAdmin || permissions.canDeleteCards);
  const canSubmitDesign = Boolean(
    isDesignerViewer ||
      (card.assignedDesignerId && card.assignedDesignerId === currentProfile.uid) ||
      (card.assignments || []).some((a) => a.assigneeUid === currentProfile.uid) ||
      isAdmin
  );

  const availableDesignersForDraft = useMemo(() => {
    const activeUsers = users.filter((u) => u.active);
    const designDepts = departments
      .filter((d) => {
        const n = d.name.toLowerCase();
        return d.id === 'dept-design' || n.includes('مصمم') || n.includes('تصميم') || n.includes('design');
      })
      .map((d) => d.id);
    const matched = activeUsers.filter((u) =>
      u.departmentIds.some(
        (dId) => designDepts.includes(dId) || dId === 'dept-design' || dId.toLowerCase().includes('design')
      )
    );
    return matched.length > 0 ? matched : activeUsers;
  }, [users, departments]);

  const handleDesignerUploadAndSubmit = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onSubmitDesignerDesign) return;
    setIsSubmittingDesign(true);
    setDesignUploadPct(10);
    setUploadError(null);
    setDesignSubmittedSuccess(false);
    try {
      const uploaded = await uploadFileToGofile(file, file.name, (pct) => {
        setDesignUploadPct(pct);
      });
      const submission: DesignSubmissionRecord = {
        imageUrl: uploaded.previewUrl || uploaded.gofileUrl,
        gofileUrl: uploaded.gofileUrl,
        fileName: uploaded.fileName,
        submittedByUid: currentProfile.uid,
        submittedByName: currentProfile.displayName,
        submittedAt: new Date().toISOString(),
        notes: designNotes.trim() || undefined,
      };
      await onSubmitDesignerDesign(submission);
      setDesignSubmittedSuccess(true);
      confetti({
        particleCount: 70,
        spread: 65,
        origin: { y: 0.6 },
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'تعذر رفع وإرسال التصميم عبر Gofile');
    } finally {
      setIsSubmittingDesign(false);
      setDesignUploadPct(0);
    }
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleTextareaRef = useRef<HTMLTextAreaElement>(null);

  const subCardSensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6,
      },
    })
  );

  // Auto-resize title textarea so long Arabic titles wrap gracefully on narrow phones
  useEffect(() => {
    const el = titleTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [editTitle]);

  useEffect(() => {
    setEditTitle(card.title);
    setEditPhone(card.clientPhone || '');
    setEditDesc(card.description || '');
    setPhoneSaved(false);
    setSyncBoardIds([boardId]);
    setSyncSavedMsg(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [card.id, card.clientPhone, boardId]);

  const handleCopyClientField = (value: string, field: 'code' | 'phone') => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopiedField(field);
    window.setTimeout(() => setCopiedField(null), 1500);
  };

  const handleSavePhone = () => {
    const clean = editPhone.trim();
    if (clean !== (card.clientPhone || '')) {
      onUpdateCard({ clientPhone: clean || undefined });
      setPhoneSaved(true);
      window.setTimeout(() => setPhoneSaved(false), 1800);
    }
  };

  const handleProcessFile = async (file: File | Blob) => {
    setIsUploading(true);
    setUploadError(null);
    try {
      const url = await uploadImageWithFallback(file);
      if (url) {
        onUpdateCard({ imageUrl: url });
      } else {
        setUploadError('تعذر معالجة الصورة، يرجى اختيار ملف صورة صالح');
      }
    } catch {
      setUploadError('فشل معالجة الصورة، يرجى المحاولة مرة أخرى');
    } finally {
      setIsUploading(false);
    }
  };

  const processFileRef = useRef(handleProcessFile);
  processFileRef.current = handleProcessFile;

  // Support pasting image from clipboard (e.g. screenshot via Ctrl+V)
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            processFileRef.current(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  const saveTitle = () => {
    if (editTitle.trim() && editTitle.trim() !== card.title) {
      onUpdateCard({ title: editTitle.trim() });
    } else {
      setEditTitle(card.title);
    }
  };

  const saveDesc = () => {
    onUpdateCard({ description: editDesc.trim() || undefined });
    setDescEditing(false);
  };

  const handleToggleComplete = () => {
    const nextCompleted = !card.completed;
    onUpdateCard({ completed: nextCompleted });
    if (nextCompleted) {
      confetti({
        particleCount: 65,
        spread: 70,
        origin: { y: 0.6 },
      });
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('الملف المختار ليس صورة صالحة');
      return;
    }
    handleProcessFile(file);
  };

  const handleSaveImageUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    if (!/^https?:\/\/.+/i.test(trimmed)) {
      setUploadError('يرجى إدخال رابط صورة صحيح يبدأ بـ https:// أو http://');
      return;
    }
    setUploadError(null);
    onUpdateCard({ imageUrl: trimmed });
    setImageUrlInput('');
    setShowImageUrlBox(false);
  };

  const handleAddSubCard = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (newSubCardTitle.trim()) {
      onAddSubCard(card.id, newSubCardTitle.trim());
      setNewSubCardTitle('');
    }
  };

  const checklist = card.checklist || [];
  const doneCheckCount = checklist.filter((i) => i.done).length;
  const checkProgress = checklist.length
    ? Math.round((doneCheckCount / checklist.length) * 100)
    : 0;

  const handleAddCheckItem = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newCheckItem.trim()) return;
    onUpdateCard({
      checklist: [...checklist, { id: uuidv4(), text: newCheckItem.trim(), done: false }],
    });
    setNewCheckItem('');
  };

  const toggleCheckItem = (itemId: string) => {
    onUpdateCard({
      checklist: checklist.map((i) => (i.id === itemId ? { ...i, done: !i.done } : i)),
    });
  };

  const removeCheckItem = (itemId: string) => {
    onUpdateCard({
      checklist: checklist.filter((i) => i.id !== itemId),
    });
  };

  const subCards = card.subCards || [];
  const subStats = getSubCardsStats(card);
  const currentColumnId = allColumns.find((c) => c.title === columnTitle)?.id || '';

  return (
    <div
      className={`min-h-screen w-full overflow-x-hidden bg-transparent text-white flex flex-col relative transition-colors ${
        isPageDragOver ? 'ring-4 ring-blue-500/50' : ''
      }`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsPageDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setIsPageDragOver(false);
        }
      }}
      onDrop={async (e) => {
        e.preventDefault();
        setIsPageDragOver(false);
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
          const file = e.dataTransfer.files[0];
          if (file.type.startsWith('image/')) {
            handleProcessFile(file);
          }
        }
      }}
    >
      {/* Visual drag-over banner (when dragging an image file onto the page) */}
      <AnimatePresence>
        {isPageDragOver && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 bg-[#141414]/90 backdrop-blur-sm border-4 border-dashed border-blue-400 flex flex-col items-center justify-center pointer-events-none p-4"
          >
            <div className="bg-[#262626] border border-[#555555] px-8 py-6 rounded-2xl flex flex-col items-center gap-3 text-white text-center max-w-md">
              <ImagePlus className="w-12 h-12 text-blue-400 animate-bounce" />
              <h3 className="text-lg font-bold">أفلت الصورة هنا لتعيينها كغلاف لهذه المهمة</h3>
              <p className="text-xs text-gray-400">سيتم ضغط الصورة وحفظها فورياً بجودة عالية</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Sticky Mobile Top Bar (< md) */}
      <header className="md:hidden sticky top-0 z-30 bg-[#141414] border-b border-[#2A2A2A] px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#2F2F2F] active:bg-[#383838] border border-[#444444] text-gray-100 text-xs font-bold flex items-center gap-1 shrink-0"
            title="رجوع"
          >
            <ArrowRight className="w-4 h-4 text-blue-400" />
            <span>رجوع</span>
          </button>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] text-gray-400 truncate">
              {boardTitle} / {columnTitle}
            </div>
            <div className="text-xs font-bold text-white truncate">{card.title}</div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {canEdit && (
            <button
              type="button"
              onClick={handleToggleComplete}
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition-colors ${
                card.completed
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45'
                  : 'bg-[#2A2A2A] text-gray-300 border-[#424242]'
              }`}
              title={card.completed ? 'مكتملة' : 'تعيين كمكتملة'}
            >
              <Check className="w-4 h-4" />
            </button>
          )}

          <NotificationsBell
            notifications={notifications}
            isAdmin={isAdmin}
            users={users}
            departments={departments}
            onOpenPage={onOpenNotifications}
          />

          {canDelete && (
            <button
              type="button"
              onClick={onDeleteCard}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rose-400 hover:bg-rose-500/15 border border-rose-500/35"
              title="حذف المهمة"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Full Top Bar with Breadcrumbs & Actions (Tablet & Desktop) */}
      <header className="hidden md:flex sticky top-0 z-40 bg-[#141414] border-b border-[#2A2A2A] px-6 lg:px-8 py-3.5 items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium text-gray-200 hover:text-white bg-[#303030] hover:bg-[#3A3A3A] border border-[#444444] transition-colors shrink-0"
            title="الرجوع للوحة أو الكارت الأب"
          >
            <ArrowRight className="w-4 h-4 rtl:rotate-0" />
            <span>رجوع</span>
          </button>

          <nav className="flex items-center gap-1.5 text-xs sm:text-sm text-gray-400 overflow-x-auto scrollbar-thin py-1">
            <span className="text-gray-400 shrink-0">{boardTitle}</span>
            <span className="text-gray-500">/</span>
            <span className="text-gray-300 font-medium shrink-0">{columnTitle}</span>

            {path.map((item) => {
              const isCurrent = item.id === card.id;
              return (
                <div key={item.id} className="flex items-center gap-1.5 shrink-0">
                  <span className="text-gray-500">/</span>
                  {isCurrent ? (
                    <span className="font-semibold text-blue-400 max-w-[200px] truncate">
                      {item.title}
                    </span>
                  ) : (
                    <button
                      onClick={() => onOpenCard(item.id)}
                      className="hover:text-white text-gray-300 transition-colors max-w-[140px] truncate"
                    >
                      {item.title}
                    </button>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canEdit && (
            <button
              onClick={handleToggleComplete}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all ${
                card.completed
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
                  : 'bg-[#303030] text-gray-200 hover:text-white border border-[#444444] hover:bg-[#3A3A3A]'
              }`}
            >
              <Check className={`w-4 h-4 ${card.completed ? 'text-emerald-400' : 'text-gray-400'}`} />
              <span>{card.completed ? 'مكتملة بنجاح' : 'تعيين كمكتملة'}</span>
            </button>
          )}

          {canDelete && (
            <button
              onClick={onDeleteCard}
              className="p-2 rounded-xl text-rose-400 hover:text-rose-300 hover:bg-rose-500/15 border border-rose-500/30 transition-colors"
              title="حذف المهمة"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}

          <NotificationsBell
            notifications={notifications}
            isAdmin={isAdmin}
            users={users}
            departments={departments}
            onOpenPage={onOpenNotifications}
          />
          <UserHeaderBadge
            profile={currentProfile}
            isAdmin={isAdmin}
            departments={departments}
            onSignOut={onSignOut}
          />
        </div>
      </header>

      {/* Main Page Workspace */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 md:pl-20 py-4 sm:py-6 lg:py-8 pb-28 md:pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-5 lg:gap-8 items-start">
          {/* Primary Content Column */}
          <div className="space-y-4 sm:space-y-6 min-w-0">
            {/* Cover Image Area */}
            <AnimatePresence mode="wait" initial={false}>
              {card.imageUrl ? (
                <motion.div
                  key={`cover-image-${card.imageUrl}`}
                  initial={{ opacity: 0, scale: 0.97, y: 6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97, y: -6 }}
                  transition={{ duration: 0.26, ease: SMOOTH_EASE }}
                >
                  <AdaptiveCardImage
                    src={card.imageUrl}
                    alt={card.title}
                    variant="details"
                    canEdit={canEdit}
                    onChangeImage={() => fileInputRef.current?.click()}
                    onRemove={() => onUpdateCard({ imageUrl: undefined })}
                  />
                </motion.div>
              ) : canEdit ? (
                <motion.button
                  key="cover-empty"
                  type="button"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full group border border-dashed border-[#444444] hover:border-blue-500/70 bg-[#242424]/70 hover:bg-[#262626] rounded-2xl p-4 sm:p-6 text-center cursor-pointer transition-all flex items-center sm:flex-col justify-center gap-3 sm:gap-2"
                >
                  <div className="p-2.5 sm:p-3 bg-[#323232] group-hover:bg-blue-600/20 text-gray-400 group-hover:text-blue-400 rounded-xl transition-colors shrink-0">
                    <ImagePlus className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="text-right sm:text-center min-w-0">
                    <div className="text-xs sm:text-sm font-semibold text-gray-200 group-hover:text-white">
                      إضافة صورة غلاف للمهمة
                    </div>
                    <p className="text-[11px] sm:text-xs text-gray-400 mt-0.5 hidden sm:block">
                      انقر للاختيار من جهازك، أو اسحب الصورة هنا، أو الصقها بالحافظة (Ctrl+V)
                    </p>
                  </div>
                </motion.button>
              ) : null}
            </AnimatePresence>

            {/* Title & Hierarchy Card */}
            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-6 space-y-3">
              {/* Interactive Mobile Ancestor Breadcrumb Trail when inside nested sub-cards */}
              {path.length > 1 && (
                <div className="md:hidden flex items-center gap-1.5 overflow-x-auto scrollbar-thin pb-2 border-b border-[#343434] text-[11px]">
                  {path.slice(0, -1).map((ancestor) => (
                    <div key={ancestor.id} className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenCard(ancestor.id)}
                        className="px-2 py-1 rounded-lg bg-[#1C1C1C] border border-[#3A3A3A] text-gray-300 hover:text-white max-w-[130px] truncate"
                      >
                        {ancestor.title}
                      </button>
                      <span className="text-gray-500">/</span>
                    </div>
                  ))}
                  <span className="text-blue-400 font-semibold shrink-0">الكارت الحالي</span>
                </div>
              )}

              {/* Unboxed Metadata Strip */}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-gray-400">
                <span className="text-gray-200 font-semibold">{columnTitle}</span>
                {path.length > 1 && (
                  <>
                    <span className="text-gray-600">·</span>
                    <span className="text-blue-400 inline-flex items-center gap-1 font-medium">
                      <FolderTree className="w-3.5 h-3.5" />
                      كارت فرعي مستوى {path.length}
                    </span>
                  </>
                )}
                {card.priority && (
                  <>
                    <span className="text-gray-600">·</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${PRIORITY_META[card.priority].className}`}
                    >
                      <Flag className="w-3 h-3" />
                      {PRIORITY_META[card.priority].label}
                    </span>
                  </>
                )}
                {card.completed && (
                  <>
                    <span className="text-gray-600">·</span>
                    <span className="text-emerald-400 inline-flex items-center gap-1 font-semibold">
                      <Sparkles className="w-3.5 h-3.5" />
                      مكتملة
                    </span>
                  </>
                )}
              </div>

              {/* Wrapping Editable Title */}
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={!!card.completed}
                  disabled={!canEdit}
                  onChange={handleToggleComplete}
                  className="mt-1.5 w-5 h-5 accent-emerald-500 cursor-pointer rounded shrink-0 disabled:opacity-50"
                />
                <div className="flex-1 min-w-0">
                  <textarea
                    ref={titleTextareaRef}
                    rows={1}
                    value={editTitle}
                    readOnly={!canEdit}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onBlur={() => {
                      if (canEdit) saveTitle();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && canEdit) {
                        e.preventDefault();
                        saveTitle();
                        titleTextareaRef.current?.blur();
                      }
                    }}
                    placeholder={isClients && path.length === 1 ? 'اسم العميل...' : 'عنوان المهمة...'}
                    className={`w-full resize-none overflow-hidden text-lg sm:text-2xl font-bold leading-snug bg-transparent text-white border-b border-transparent focus:border-blue-500 focus:outline-none transition-colors py-0.5 ${
                      card.completed ? 'line-through text-gray-400' : ''
                    }`}
                  />
                </div>
              </div>
            </section>

            {/* Mobile & Tablet Quick Properties Strip (< lg) — No scrolling needed to update status/priority/date */}
            <section className="lg:hidden bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-gray-400 mb-1.5">
                    القائمة الحالية
                  </label>
                  <SmoothDropdown
                    value={currentColumnId}
                    disabled={!canMove}
                    onChange={onMoveToColumn}
                    options={allColumns.map((col) => ({
                      value: col.id,
                      label: col.title,
                    }))}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-400 mb-1.5">
                    تاريخ الاستحقاق
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      disabled={!canEdit}
                      value={card.dueDate ? card.dueDate.slice(0, 10) : ''}
                      onChange={(e) =>
                        onUpdateCard({
                          dueDate: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                        })
                      }
                      dir="ltr"
                      className="flex-1 min-w-0 min-h-[42px] px-3 py-2 bg-[#1C1C1C] border border-[#444444] rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:border-blue-500 disabled:opacity-50"
                    />
                    {canEdit && card.dueDate && (
                      <button
                        type="button"
                        onClick={() => onUpdateCard({ dueDate: undefined })}
                        className="min-h-[42px] px-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-300 shrink-0"
                      >
                        إزالة
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-400 mb-1.5">
                  الأولوية
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['low', 'medium', 'high'] as const).map((p) => {
                    const active = card.priority === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => onUpdateCard({ priority: active ? undefined : p })}
                        className={`min-h-[42px] flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold border transition-all disabled:opacity-50 ${
                          active
                            ? `${PRIORITY_META[p].className} ring-1 ring-current`
                            : 'bg-[#1C1C1C] text-gray-300 border-[#444444] hover:bg-[#303030]'
                        }`}
                      >
                        <Flag className="w-3.5 h-3.5 shrink-0" />
                        <span>{PRIORITY_META[p].label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Client Details Section (for Clients board or cards with client info) */}
            {(isClients || card.clientCode || card.clientPhone) && path.length === 1 && (
              <section className="bg-[#262626] border border-amber-500/35 rounded-2xl p-4 sm:p-6 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-amber-400" />
                    <span>بيانات العميل</span>
                  </h3>
                  {card.clientCode && (
                    <button
                      type="button"
                      onClick={() => handleCopyClientField(card.clientCode || '', 'code')}
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-mono font-bold transition-colors"
                      title="نسخ كود العميل"
                    >
                      <Hash className="w-3.5 h-3.5" />
                      <span>{card.clientCode}</span>
                      {copiedField === 'code' ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3 opacity-80" />
                      )}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-medium text-gray-400 mb-1.5">
                      كود العميل (تلقائي)
                    </label>
                    <div className="min-h-[44px] flex items-center justify-between px-3.5 py-2.5 bg-[#1C1C1C] border border-[#3C3C3C] rounded-xl text-sm font-mono text-amber-300">
                      <span className="truncate">{card.clientCode || 'غير معين'}</span>
                      {card.clientCode && (
                        <button
                          type="button"
                          onClick={() => handleCopyClientField(card.clientCode || '', 'code')}
                          className="p-1 text-gray-400 hover:text-white transition-colors shrink-0"
                          title="نسخ الكود"
                        >
                          {copiedField === 'code' ? (
                            <Check className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[11px] font-medium text-gray-400">
                        رقم تليفون العميل
                      </label>
                      {phoneSaved && (
                        <span className="text-[11px] text-emerald-400 font-medium flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          تم الحفظ
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Phone className="w-4 h-4 text-gray-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="tel"
                          value={editPhone}
                          readOnly={!canEdit}
                          onChange={(e) => setEditPhone(e.target.value)}
                          onBlur={() => {
                            if (canEdit) handleSavePhone();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && canEdit) {
                              handleSavePhone();
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                          placeholder="أدخل رقم تليفون العميل..."
                          dir="ltr"
                          className="w-full min-h-[44px] pr-9 pl-3 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white font-mono placeholder-gray-500 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      {canEdit && editPhone.trim() !== (card.clientPhone || '') && (
                        <button
                          type="button"
                          onClick={handleSavePhone}
                          className="min-h-[44px] px-3.5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold transition-colors shrink-0"
                        >
                          حفظ
                        </button>
                      )}
                      {editPhone.trim() && (
                        <button
                          type="button"
                          onClick={() => handleCopyClientField(editPhone.trim(), 'phone')}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center bg-[#1C1C1C] hover:bg-[#333333] border border-[#444444] rounded-xl text-gray-300 hover:text-white transition-colors shrink-0"
                          title="نسخ رقم التليفون"
                        >
                          {copiedField === 'phone' ? (
                            <Check className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Description Section */}
            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-400" />
                  <span>الوصف</span>
                </h3>
                {!descEditing && canEdit && (
                  <button
                    type="button"
                    onClick={() => setDescEditing(true)}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg hover:bg-blue-500/15 text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 font-semibold"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>تعديل</span>
                  </button>
                )}
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {descEditing && canEdit ? (
                  <motion.div
                    key="desc-editor"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18, ease: SMOOTH_EASE }}
                    className="space-y-3"
                  >
                    <textarea
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      rows={5}
                      placeholder="أضف وصفاً تفصيلياً لهذه المهمة..."
                      autoFocus
                      className="w-full p-3.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-gray-100 placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 leading-relaxed"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={saveDesc}
                        className="min-h-[42px] bg-blue-600 hover:bg-blue-500 text-white px-5 py-2 rounded-xl text-sm font-semibold transition-colors"
                      >
                        حفظ الوصف
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditDesc(card.description || '');
                          setDescEditing(false);
                        }}
                        className="min-h-[42px] px-4 py-2 text-sm text-gray-400 hover:text-white transition-colors"
                      >
                        إلغاء
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="desc-preview"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16 }}
                    onClick={() => {
                      if (canEdit) setDescEditing(true);
                    }}
                    className={`min-h-[76px] p-4 rounded-xl text-sm leading-relaxed break-words transition-colors ${
                      canEdit ? 'cursor-pointer' : ''
                    } ${
                      card.description
                        ? 'bg-[#1C1C1C] text-gray-200 hover:bg-[#222222] border border-[#333333] whitespace-pre-wrap'
                        : 'bg-[#1C1C1C]/60 text-gray-400 hover:bg-[#202020] hover:text-gray-300 border border-dashed border-[#444444]'
                    }`}
                  >
                    {card.description ||
                      (canEdit ? 'انقر هنا لإضافة تفاصيل ووصف لهذه المهمة...' : 'لا يوجد وصف لهذه المهمة.')}
                  </motion.div>
                )}
              </AnimatePresence>
            </section>

            {/* DESIGNER SUBMIT DESIGN SECTION (زر إرسال التصميم للمصمم كصورة عبر ImgBB — بدون صلاحية تعديل المهمة) */}
            {path.length === 1 && (canSubmitDesign || card.designSubmission) && (
              <section className="bg-[#262626] border border-purple-500/40 rounded-2xl p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center text-purple-300 shrink-0">
                      <Upload className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                        <span>قسم إرسال التصميم النهائي</span>
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
                          ImgBB
                        </span>
                      </h3>
                      <p className="text-[11px] sm:text-xs text-gray-300 mt-0.5">
                        {isDesignerViewer
                          ? 'حساب المصمم للعرض فقط ولا يعدل في تفاصيل المهمة — يمكنك رفع وإرسال صورة التصميم عبر ImgBB من هنا مباشرة'
                          : card.assignedDesignerName
                          ? `المصمم المسؤول: ${card.assignedDesignerName}`
                          : 'رفع ومعاينة صورة التصميم النهائي للمهمة'}
                      </p>
                    </div>
                  </div>

                  {card.taskStatus && (
                    <span
                      className={`px-3 py-1 rounded-xl text-xs font-bold border ${
                        card.taskStatus === 'design_submitted'
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          : card.taskStatus === 'sent_to_designer'
                          ? 'bg-purple-500/20 border-purple-500/40 text-purple-200'
                          : 'bg-blue-500/20 border-blue-500/40 text-blue-200'
                      }`}
                    >
                      {card.taskStatus === 'design_submitted'
                        ? 'تم إرسال التصميم'
                        : card.taskStatus === 'sent_to_designer'
                        ? 'بانتظار إرسال التصميم من المصمم'
                        : 'مسودة خاصة'}
                    </span>
                  )}
                </div>

                {/* Display Submitted Design if already uploaded */}
                {card.designSubmission && (
                  <div className="p-4 rounded-xl bg-[#1C1C1C] border border-emerald-500/35 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-emerald-300 flex items-center gap-2">
                        <Check className="w-4 h-4" />
                        <span>
                          تم رفع صورة التصميم بواسطة ({card.designSubmission.submittedByName})
                        </span>
                      </div>
                      {/^https?:\/\//i.test(card.designSubmission.gofileUrl) && (
                        <a
                          href={card.designSubmission.gofileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
                        >
                          <span>فتح رابط الصورة (ImgBB)</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    {card.designSubmission.imageUrl && (
                      <AdaptiveCardImage
                        src={card.designSubmission.imageUrl}
                        alt={card.designSubmission.fileName || card.title}
                        variant="details"
                      />
                    )}

                    {card.designSubmission.notes && (
                      <div className="text-xs text-gray-300 bg-[#242424] p-3 rounded-xl border border-[#3E3E3E]">
                        <span className="text-gray-400 font-bold">ملاحظة المصمم: </span>
                        {card.designSubmission.notes}
                      </div>
                    )}
                  </div>
                )}

                {/* Upload / Submit Design Button for Designer (or Admin) */}
                {canSubmitDesign && onSubmitDesignerDesign && (
                  <div className="space-y-3 pt-1">
                    <input
                      ref={designFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleDesignerUploadAndSubmit}
                      className="hidden"
                    />
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={designNotes}
                        onChange={(e) => setDesignNotes(e.target.value)}
                        placeholder="ملاحظة اختيارية مع التصميم قبل الإرسال..."
                        className="flex-1 min-h-[44px] px-3.5 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-500"
                      />
                      <button
                        type="button"
                        disabled={isSubmittingDesign}
                        onClick={() => designFileInputRef.current?.click()}
                        className="min-h-[46px] px-6 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-lg shadow-purple-600/25 flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0"
                      >
                        {isSubmittingDesign ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>جاري رفع صورة التصميم عبر ImgBB ({designUploadPct}%)...</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-4 h-4" />
                            <span>
                              {card.designSubmission ? 'تحديث وإعادة إرسال التصميم' : 'إرسال التصميم (رفع صورة)'}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                    {designSubmittedSuccess && (
                      <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 font-bold flex items-center gap-2">
                        <Check className="w-4 h-4" />
                        <span>تم رفع صورة التصميم عبر ImgBB وإرسالها لحساب السيلز والمدير بنجاح!</span>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* SEND SAVED DRAFT TO DESIGNER SECTION (إرسال المسودة المحفوظة لمصمم محدد) */}
            {path.length === 1 &&
              card.taskStatus === 'draft' &&
              !isDesignerViewer &&
              onDispatchDraftToDesigner && (
                <section className="bg-[#262626] border border-blue-500/40 rounded-2xl p-4 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                        <Send className="w-4 h-4 text-blue-400" />
                        <span>هذه المهمة محفوظة كمسودة خاصة في حسابك</span>
                      </h3>
                      <p className="text-xs text-gray-400 mt-0.5">
                        اختر المصمم المحدد لإرسال المهمة لبورد المصممين وتنبيهه فوراً
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <select
                      value={draftTargetDesignerUid}
                      onChange={(e) => setDraftTargetDesignerUid(e.target.value)}
                      className="flex-1 min-h-[44px] px-3.5 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="">-- اختر المصمم المحدد من القائمة --</option>
                      {availableDesignersForDraft.map((d) => (
                        <option key={d.uid} value={d.uid}>
                          {d.displayName} ({d.email})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!draftTargetDesignerUid || isDispatchingDraft}
                      onClick={async () => {
                        const target = availableDesignersForDraft.find(
                          (u) => u.uid === draftTargetDesignerUid
                        );
                        if (!target) return;
                        setIsDispatchingDraft(true);
                        try {
                          await onDispatchDraftToDesigner({
                            uid: target.uid,
                            displayName: target.displayName,
                          });
                        } finally {
                          setIsDispatchingDraft(false);
                        }
                      }}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {isDispatchingDraft ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span>إرسال لبورد المصممين</span>
                    </button>
                  </div>
                </section>
              )}

            {/* ORDER SPECS & FINISHINGS SECTION (بيانات الطلب والتسليم والتشطيبات) */}
            {path.length === 1 &&
              (card.orderSpecs ||
                (card.referenceFiles && card.referenceFiles.length > 0) ||
                card.voiceNoteUrl ||
                card.voiceNoteGofileUrl) && (
                <section className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-6 space-y-5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                      <Ruler className="w-4 h-4 text-blue-400" />
                      <span>بيانات الطلب والتسليم والتشطيبات</span>
                    </h3>
                    {card.assignedDesignerName && (
                      <span className="px-2.5 py-1 rounded-lg bg-purple-500/15 border border-purple-500/35 text-purple-300 text-xs font-bold">
                        المصمم: {card.assignedDesignerName}
                      </span>
                    )}
                  </div>

                  {card.orderSpecs && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                      {card.orderSpecs.size && (
                        <div className="p-3 rounded-xl bg-[#1C1C1C] border border-[#363636]">
                          <div className="text-[11px] text-gray-400">المقاس</div>
                          <div className="text-sm font-bold text-white mt-0.5">
                            {card.orderSpecs.size}
                          </div>
                        </div>
                      )}
                      {card.orderSpecs.quantity && (
                        <div className="p-3 rounded-xl bg-[#1C1C1C] border border-[#363636]">
                          <div className="text-[11px] text-gray-400">الكمية</div>
                          <div className="text-sm font-bold text-white mt-0.5">
                            {card.orderSpecs.quantity}
                          </div>
                        </div>
                      )}
                      {card.orderSpecs.paperMaterial && (
                        <div className="p-3 rounded-xl bg-[#1C1C1C] border border-[#363636]">
                          <div className="text-[11px] text-gray-400">خامة الورق</div>
                          <div className="text-sm font-bold text-blue-300 mt-0.5">
                            {card.orderSpecs.paperMaterial}
                          </div>
                        </div>
                      )}
                      {card.orderSpecs.printDurationDays && (
                        <div className="p-3 rounded-xl bg-[#1C1C1C] border border-[#363636]">
                          <div className="text-[11px] text-gray-400">مدة الطباعة بدون التصميم</div>
                          <div className="text-sm font-bold text-white mt-0.5">
                            {card.orderSpecs.printDurationDays} يوم
                          </div>
                        </div>
                      )}
                      {!isDesignerViewer && card.orderSpecs.totalPrice && (
                        <div className="p-3 rounded-xl bg-[#1C1C1C] border border-[#363636]">
                          <div className="text-[11px] text-gray-400">سعر الأوردر الإجمالي</div>
                          <div className="text-sm font-bold text-emerald-300 mt-0.5">
                            {card.orderSpecs.totalPrice} ج.م
                          </div>
                        </div>
                      )}
                      {!isDesignerViewer && card.orderSpecs.depositAmount && (
                        <div className="p-3 rounded-xl bg-[#1C1C1C] border border-[#363636]">
                          <div className="text-[11px] text-gray-400">العربون المدفوع</div>
                          <div className="text-sm font-bold text-amber-300 mt-0.5">
                            {card.orderSpecs.depositAmount} ج.م
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Selected Finishings */}
                  {card.orderSpecs?.selectedFinishings &&
                    Object.keys(card.orderSpecs.selectedFinishings).length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-[#343434]">
                        <div className="text-xs font-bold text-amber-300">التشطيبات المطلوبة:</div>
                        <div className="flex flex-wrap gap-2">
                          {Object.entries(card.orderSpecs.selectedFinishings).map(([cat, opt]) => (
                            <span
                              key={cat}
                              className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs font-bold text-amber-200"
                            >
                              {cat}: <span className="text-white">{opt}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                  {card.orderSpecs?.extraFinishingNotes && (
                    <div className="p-3 rounded-xl bg-[#1C1C1C] border border-[#363636] text-xs text-gray-200">
                      <span className="text-gray-400 font-bold">ملاحظات تشطيب إضافية: </span>
                      {card.orderSpecs.extraFinishingNotes}
                    </div>
                  )}

                  {/* Voice Note Player */}
                  {(card.voiceNoteUrl || card.voiceNoteGofileUrl) && (
                    <div className="p-3.5 rounded-xl bg-[#1C1C1C] border border-emerald-500/30 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                          <Volume2 className="w-4 h-4" />
                          <span>تسجيل صوتي مرفق للمصمم (ريكورد)</span>
                        </div>
                        {card.voiceNoteGofileUrl && (
                          <a
                            href={card.voiceNoteGofileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-blue-500/20 text-blue-300 text-[11px] font-bold flex items-center gap-1"
                          >
                            <span>فتح عبر Gofile</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      {card.voiceNoteUrl && (
                        <audio controls src={card.voiceNoteUrl} className="w-full h-9" />
                      )}
                    </div>
                  )}

                  {/* Reference Files (Images via ImgBB, PDFs via Gofile) */}
                  {card.referenceFiles && card.referenceFiles.length > 0 && (
                    <div className="space-y-2.5 pt-2 border-t border-[#343434]">
                      <div className="text-xs font-bold text-blue-300">
                        الملفات المرجعية للمصمم (الصور عبر ImgBB · ملفات PDF عبر Gofile):
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {card.referenceFiles.map((rf) => (
                          <div
                            key={rf.id}
                            className="p-3 rounded-xl bg-[#1C1C1C] border border-[#363636] space-y-2"
                          >
                            {rf.fileType === 'image' && (rf.previewUrl || rf.gofileUrl) && (
                              <AdaptiveCardImage
                                src={rf.previewUrl || rf.gofileUrl}
                                alt={rf.name}
                                containerClassName="rounded-lg max-h-48"
                                maxHeightClass="max-h-48"
                              />
                            )}
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-gray-200 truncate">
                                {rf.name}
                              </span>
                              {rf.fileType === 'image' ? (
                                /^https?:\/\//i.test(rf.gofileUrl) ? (
                                  <a
                                    href={rf.gofileUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold flex items-center gap-1 shrink-0"
                                  >
                                    <span>ImgBB</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                ) : (
                                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold shrink-0">
                                    ImgBB
                                  </span>
                                )
                              ) : (
                                <a
                                  href={rf.gofileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 rounded-lg bg-blue-600/25 hover:bg-blue-600/40 border border-blue-500/40 text-blue-200 text-[11px] font-bold flex items-center gap-1 shrink-0"
                                >
                                  <span>تحميل PDF (Gofile)</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )}

            {/* SUB-CARDS SECTION (كروت داخل كروت داخل كروت) */}
            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-1.5 bg-blue-500/20 rounded-lg text-blue-400 border border-blue-500/30 shrink-0">
                    <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-white">
                      الكروت والمهام الفرعية
                    </h3>
                    <p className="text-[11px] sm:text-xs text-gray-400">
                      قسّم المهمة لكروت فرعية متداخلة وتنقّل بداخلها
                    </p>
                  </div>
                </div>

                {subStats.total > 0 && (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-300 border border-blue-500/35 tabular-nums">
                    {subStats.completed}/{subStats.total} ({subStats.progress}%)
                  </span>
                )}
              </div>

              {subStats.total > 0 && (
                <div className="h-1.5 w-full bg-[#1C1C1C] rounded-full overflow-hidden border border-[#333333]">
                  <div
                    className="h-full bg-blue-500 transition-all duration-300 rounded-full"
                    style={{ width: `${subStats.progress}%` }}
                  />
                </div>
              )}

              {/* Responsive Add Sub-Card Input Form */}
              {canCreate && (
                <form onSubmit={handleAddSubCard} className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={newSubCardTitle}
                    onChange={(e) => setNewSubCardTitle(e.target.value)}
                    placeholder="أدخل عنوان كارت فرعي جديد..."
                    className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={!newSubCardTitle.trim()}
                    className="min-h-[44px] px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة كارت</span>
                  </button>
                </form>
              )}

              {/* Sub-cards list with Drag and Drop */}
              <AnimatePresence mode="wait" initial={false}>
                {subCards.length === 0 ? (
                  <motion.div
                    key="subcards-empty"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="text-center py-6 px-4 bg-[#1C1C1C]/60 rounded-xl border border-dashed border-[#444444] text-gray-400 text-xs sm:text-sm"
                  >
                    لا توجد كروت فرعية بعد. أضف كارت فرعي لتقسيم هذه المهمة لخطوات أصغر!
                  </motion.div>
                ) : (
                  <motion.div
                    key="subcards-list"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                  >
                    <DndContext
                      sensors={subCardSensors}
                      collisionDetection={closestCenter}
                      onDragEnd={(event) => {
                        const { active, over } = event;
                        if (!over || active.id === over.id) return;
                        const oldIndex = subCards.findIndex((s) => s.id === active.id);
                        const newIndex = subCards.findIndex((s) => s.id === over.id);
                        if (oldIndex !== -1 && newIndex !== -1) {
                          onUpdateCard({ subCards: arrayMove(subCards, oldIndex, newIndex) });
                        }
                      }}
                    >
                      <SortableContext
                        items={subCards.map((s) => s.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        <div>
                          <AnimatePresence initial={false}>
                            {subCards.map((sub) => (
                              <SortableSubCardItem
                                key={sub.id}
                                sub={sub}
                                canEdit={canEdit}
                                canDelete={canDelete}
                                onToggleComplete={() => {
                                  const updated = subCards.map((s) =>
                                    s.id === sub.id ? { ...s, completed: !s.completed } : s
                                  );
                                  onUpdateCard({ subCards: updated });
                                }}
                                onOpenCard={() => onOpenCard(sub.id)}
                                onDeleteSubCard={() => {
                                  const updated = subCards.filter((s) => s.id !== sub.id);
                                  onUpdateCard({ subCards: updated });
                                }}
                              />
                            ))}
                          </AnimatePresence>
                        </div>
                      </SortableContext>
                    </DndContext>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>

            {/* Checklist Section */}
            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-purple-400" />
                  <span>قائمة التحقق</span>
                  {checklist.length > 0 && (
                    <span className="text-xs font-normal text-gray-400 tabular-nums">
                      ({doneCheckCount}/{checklist.length})
                    </span>
                  )}
                </h3>

                {checklist.length > 0 && (
                  <span className="text-xs font-semibold text-purple-300 tabular-nums">
                    {checkProgress}%
                  </span>
                )}
              </div>

              {checklist.length > 0 && (
                <div className="h-1.5 w-full bg-[#1C1C1C] rounded-full overflow-hidden border border-[#333333]">
                  <div
                    className="h-full bg-purple-500 transition-all duration-300 rounded-full"
                    style={{ width: `${checkProgress}%` }}
                  />
                </div>
              )}

              <div>
                <AnimatePresence initial={false}>
                  {checklist.map((item) => (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, y: -8, height: 0, marginBottom: 0 }}
                      animate={{ opacity: 1, y: 0, height: 'auto', marginBottom: 6 }}
                      exit={{
                        opacity: 0,
                        x: -14,
                        height: 0,
                        marginBottom: 0,
                        transition: { duration: 0.2, ease: SMOOTH_EASE },
                      }}
                      transition={{ duration: 0.24, ease: SMOOTH_EASE }}
                      className="overflow-hidden"
                    >
                      <div className="group min-h-[44px] flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-[#303030] transition-colors">
                        <input
                          type="checkbox"
                          checked={item.done}
                          disabled={!canEdit}
                          onChange={() => toggleCheckItem(item.id)}
                          className="w-4 h-4 accent-purple-600 cursor-pointer rounded shrink-0 disabled:opacity-50"
                        />
                        <span
                          onClick={() => {
                            if (canEdit) toggleCheckItem(item.id);
                          }}
                          className={`flex-1 min-w-0 text-sm leading-relaxed break-words ${
                            canEdit ? 'cursor-pointer' : ''
                          } ${item.done ? 'line-through text-gray-400' : 'text-gray-200'}`}
                        >
                          {item.text}
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => removeCheckItem(item.id)}
                            className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 min-w-[34px] min-h-[34px] flex items-center justify-center hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 rounded-lg transition-all shrink-0"
                            title="حذف"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>

              {/* Add checklist item */}
              {canEdit && (
                <form onSubmit={handleAddCheckItem} className="flex gap-2">
                  <input
                    value={newCheckItem}
                    onChange={(e) => setNewCheckItem(e.target.value)}
                    placeholder="أضف عنصراً جديداً إلى قائمة التحقق..."
                    className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-500"
                  />
                  <button
                    type="submit"
                    disabled={!newCheckItem.trim()}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center bg-purple-600 hover:bg-purple-500 text-white rounded-xl transition-colors disabled:opacity-40 shrink-0"
                    title="إضافة"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </form>
              )}
            </section>

            {/* Enterprise Task Lifecycle Status, Multi-Assignee Progress, Tags, and Shared Comments/@mentions */}
            {!isClients && currentProfile && (
              <TaskLifecycleAndCommentsPanel
                actor={currentProfile}
                boardId={boardId}
                card={card}
                allBoards={allBoards || []}
                allUsers={users}
                onCardUpdated={onUpdateCard}
              />
            )}
          </div>

          {/* Sidebar / Properties Panel (2-column grid on tablets, sticky right rail on desktop) */}
          <aside className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-4 sm:gap-5 lg:sticky lg:top-24 min-w-0">
            {/* Column & Status Card (Desktop only — shown in Quick Properties Strip on mobile/tablet) */}
            <div className="hidden lg:block bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-3.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                القائمة الحالية
              </h4>
              <SmoothDropdown
                value={currentColumnId}
                disabled={!canMove}
                onChange={onMoveToColumn}
                options={allColumns.map((col) => ({
                  value: col.id,
                  label: col.title,
                }))}
              />
            </div>

            {/* Priority Selector (Desktop only — shown in Quick Properties Strip on mobile/tablet) */}
            <div className="hidden lg:block bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                الأولوية
              </h4>
              <div className="grid grid-cols-3 gap-2">
                {(['low', 'medium', 'high'] as const).map((p) => {
                  const active = card.priority === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => onUpdateCard({ priority: active ? undefined : p })}
                      className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl text-xs font-medium border transition-all disabled:opacity-50 ${
                        active
                          ? `${PRIORITY_META[p].className} ring-2 ring-current ring-offset-2 ring-offset-[#262626]`
                          : 'bg-[#1C1C1C] text-gray-300 border-[#444444] hover:bg-[#333333] hover:text-white'
                      }`}
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>{PRIORITY_META[p].label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Due Date (Desktop only — shown in Quick Properties Strip on mobile/tablet) */}
            <div className="hidden lg:block bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                تاريخ الاستحقاق
              </h4>
              <input
                type="date"
                disabled={!canEdit}
                value={card.dueDate ? card.dueDate.slice(0, 10) : ''}
                onChange={(e) =>
                  onUpdateCard({
                    dueDate: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                  })
                }
                dir="ltr"
                className="w-full p-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white focus:outline-none focus:border-blue-500 disabled:opacity-50"
              />

              {canEdit && (
                <div className="flex gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onUpdateCard({ dueDate: new Date().toISOString() })}
                    className="px-2.5 py-1.5 rounded-lg bg-[#333333] hover:bg-[#3D3D3D] text-xs text-gray-200 border border-[#444444]"
                  >
                    اليوم
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateCard({ dueDate: new Date(Date.now() + 86400000).toISOString() })}
                    className="px-2.5 py-1.5 rounded-lg bg-[#333333] hover:bg-[#3D3D3D] text-xs text-gray-200 border border-[#444444]"
                  >
                    غداً
                  </button>
                  {card.dueDate && (
                    <button
                      type="button"
                      onClick={() => onUpdateCard({ dueDate: undefined })}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-xs text-rose-300 border border-rose-500/30"
                    >
                      إزالة
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Admin Multi-Board Presence Sync */}
            {isAdmin && path.length === 1 && allBoards && allBoards.length > 1 && onSyncCardToBoards && (
              <div className="bg-[#262626] border border-blue-500/30 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-blue-300 flex items-center gap-1.5">
                    <SyncIcon className="w-3.5 h-3.5" />
                    <span>الظهور والمزامنة عبر اللوحات</span>
                  </h4>
                  {card.syncId && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-blue-500/15 border border-blue-500/30 text-blue-300">
                      متزامن
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-gray-400 leading-relaxed">
                  اختر لوحة واحدة أو أكثر لإظهار هذا الكارت الأب فيها ومزامنة تعديلاته تلقائياً.
                </p>
                <div className="space-y-1.5 max-h-40 overflow-y-auto scrollbar-thin">
                  {allBoards.map((b) => {
                    const checked = syncBoardIds.includes(b.id);
                    const isCurrent = b.id === boardId;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        disabled={isCurrent}
                        onClick={() =>
                          setSyncBoardIds((prev) =>
                            prev.includes(b.id)
                              ? prev.filter((id) => id !== b.id || id === boardId)
                              : [...prev, b.id]
                          )
                        }
                        className={`w-full min-h-[38px] px-3 py-2 rounded-xl border text-xs flex items-center justify-between transition-colors ${
                          checked
                            ? 'bg-blue-600/15 border-blue-500/50 text-white font-semibold'
                            : 'bg-[#1C1C1C] border-[#363636] text-gray-400 hover:text-white'
                        } ${isCurrent ? 'opacity-80 cursor-default' : ''}`}
                      >
                        <span className="truncate">
                          {b.title} {isCurrent ? '(الحالية)' : ''}
                        </span>
                        {checked && <Check className="w-3.5 h-3.5 text-blue-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={isSyncingBoards}
                  onClick={async () => {
                    setIsSyncingBoards(true);
                    setSyncSavedMsg(false);
                    try {
                      await onSyncCardToBoards(syncBoardIds);
                      setSyncSavedMsg(true);
                      window.setTimeout(() => setSyncSavedMsg(false), 2000);
                    } finally {
                      setIsSyncingBoards(false);
                    }
                  }}
                  className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-blue-600/25 hover:bg-blue-600/35 border border-blue-500/45 text-blue-200 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {isSyncingBoards ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <SyncIcon className="w-3.5 h-3.5" />}
                  <span>{syncSavedMsg ? 'تمت المزامنة بنجاح!' : 'تحديث الظهور في اللوحات'}</span>
                </button>
              </div>
            )}

            {/* Admin Card Visibility Control */}
            {isAdmin && path.length === 1 && onUpdateCardVisibility && (
              <div className="bg-[#262626] border border-purple-500/30 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-purple-300 flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5" />
                    <span>من يرى هذا الكرت</span>
                  </h4>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-[#1C1C1C] border border-[#3C3C3C] text-gray-300">
                    {card.visibilityMode === 'restricted' ? 'مقيّد' : 'على مستوى السيستم'}
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 leading-relaxed">
                  {card.visibilityMode === 'restricted'
                    ? `مسموح لـ ${card.allowedDepartmentIds?.length || 0} أقسام و ${card.allowedUserIds?.length || 0} مستخدمين.`
                    : `يرى الجميع ما عدا ${card.deniedDepartmentIds?.length || 0} أقسام و ${card.deniedUserIds?.length || 0} مستخدمين.`}
                </p>
                <button
                  type="button"
                  onClick={() => setShowVisibilityModal(true)}
                  className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/40 text-purple-200 text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>تحديد من يرى / لا يرى</span>
                </button>
              </div>
            )}

            {/* Image / Cover Options */}
            <div className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                  صورة الغلاف
                </h4>
                {card.imageUrl && canEdit && (
                  <button
                    type="button"
                    onClick={() => onUpdateCard({ imageUrl: undefined })}
                    className="text-xs text-rose-400 hover:text-rose-300 transition-colors"
                  >
                    إزالة
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImageUpload}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading || !canEdit}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 p-2.5 bg-[#1C1C1C] hover:bg-[#333333] border border-[#444444] rounded-xl text-sm text-white transition-colors disabled:opacity-50"
              >
                {isUploading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                ) : (
                  <ImagePlus className="w-4 h-4 text-emerald-400" />
                )}
                <span>رفع صورة من الجهاز</span>
              </button>

              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowPresetCovers(!showPresetCovers)}
                    className="w-full min-h-[38px] flex items-center justify-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 py-1"
                  >
                    <Palette className="w-3.5 h-3.5" />
                    <span>{showPresetCovers ? 'إخفاء الأغلفة الجاهزة' : 'اختر من الأغلفة الجاهزة'}</span>
                  </button>

                  <AnimatePresence initial={false}>
                    {showPresetCovers && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.22, ease: SMOOTH_EASE }}
                        className="overflow-hidden"
                      >
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          {PRESET_COVERS.map((preset) => (
                            <div
                              key={preset.name}
                              onClick={() => {
                                onUpdateCard({ imageUrl: preset.url });
                                setShowPresetCovers(false);
                              }}
                              className="group relative rounded-lg overflow-hidden border border-[#444444] hover:border-blue-500 cursor-pointer h-14 bg-black/40 transition-all hover:scale-105"
                              title={preset.name}
                            >
                              <img
                                src={preset.url}
                                alt={preset.name}
                                className="w-full h-full object-cover"
                                loading="lazy"
                              />
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <button
                    type="button"
                    onClick={() => setShowImageUrlBox(!showImageUrlBox)}
                    className="w-full min-h-[38px] flex items-center justify-center gap-1.5 text-xs text-gray-400 hover:text-white py-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>أو لصق رابط صورة مباشر</span>
                  </button>

                  <AnimatePresence initial={false}>
                    {showImageUrlBox && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2, ease: SMOOTH_EASE }}
                        className="overflow-hidden"
                      >
                        <div className="space-y-2 pt-2 border-t border-[#383838]">
                          <input
                            value={imageUrlInput}
                            onChange={(e) => setImageUrlInput(e.target.value)}
                            placeholder="https://... رابط الصورة"
                            dir="ltr"
                            className="w-full min-h-[40px] px-3 py-2 bg-[#1C1C1C] border border-[#444444] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                          />
                          <button
                            type="button"
                            onClick={handleSaveImageUrl}
                            disabled={!imageUrlInput.trim()}
                            className="w-full min-h-[38px] py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold transition-colors disabled:opacity-40"
                          >
                            تعيين الصورة
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </>
              )}

              {uploadError && (
                <p className="text-xs text-rose-400 leading-relaxed">{uploadError}</p>
              )}
            </div>

            {/* Metadata Info */}
            <div className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-5 space-y-2.5 text-xs text-gray-400">
              <div className="flex items-center justify-between">
                <span>تاريخ الإنشاء</span>
                <span className="tabular-nums text-gray-200">
                  {new Date(card.createdAt).toLocaleDateString('ar', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>الكروت الفرعية بالداخل</span>
                <span className="tabular-nums text-blue-400 font-semibold">{subStats.total}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>حالة المهمة</span>
                <span className={card.completed ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                  {card.completed ? 'مكتملة' : 'قيد العمل'}
                </span>
              </div>
              {!canCreate && !canEdit && (
                <div className="pt-2 border-t border-[#343434] text-[11px] text-amber-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>صلاحيتك لهذه البطاقة: عرض فقط</span>
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>

      {isAdmin && onUpdateCardVisibility && showVisibilityModal && (
        <VisibilityControlModal
          isOpen={true}
          targetType="card"
          targetTitle={card.title}
          boardId={boardId}
          initialVisibility={{
            visibilityMode: card.visibilityMode === 'restricted' ? 'restricted' : 'system',
            allowedDepartmentIds: card.allowedDepartmentIds || [],
            deniedDepartmentIds: card.deniedDepartmentIds || [],
            allowedUserIds: card.allowedUserIds || [],
            deniedUserIds: card.deniedUserIds || [],
          }}
          boardVisibility={boardVisibility}
          columnMeta={columnMeta}
          departments={departments}
          users={users}
          onSave={(nextVis, _colDept, notify) => {
            onUpdateCardVisibility(nextVis, notify);
          }}
          onClose={() => setShowVisibilityModal(false)}
        />
      )}
    </div>
  );
}

// ==========================================
// KANBAN SORTABLE CARD COMPONENT
// ==========================================
function SortableCard({
  card,
  onDelete,
  onMove,
  onUpdateCard,
  onOpenDetails,
  onAddSubCard,
  columnId,
  boards,
  currentBoardId,
  isAnyDragActive,
  isAdmin,
  permissions,
  onOpenVisibility,
  disableDrag = false,
}: {
  card: Card;
  onDelete: (cardId: string, columnId: string) => void;
  onMove: (cardId: string, columnId: string, targetBoardId: string, targetColumnId: string) => void;
  onUpdateCard: (cardId: string, columnId: string, updates: Partial<Card>) => void;
  onOpenDetails: (cardId: string) => void;
  onAddSubCard: (parentId: string, title: string) => void;
  columnId: string;
  boards: Board[];
  currentBoardId: string;
  isAnyDragActive: boolean;
  isAdmin: boolean;
  permissions: UserPermissions;
  onOpenVisibility?: (card: Card, columnId: string) => void;
  disableDrag?: boolean;
}) {
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [quickSubTitle, setQuickSubTitle] = useState('');
  const [showQuickAddSub, setShowQuickAddSub] = useState(false);
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const cardFileInputRef = useRef<HTMLInputElement>(null);

  const isDesignerCardViewer =
    !isAdmin &&
    Boolean(
      (card.assignedDesignerId && card.createdByUid && card.assignedDesignerId !== card.createdByUid) ||
        isDesignersBoard(boards.find((b) => b.id === currentBoardId))
    );

  const canEdit = !isDesignerCardViewer && (isAdmin || permissions.canEditCards);
  const canCreate = !isDesignerCardViewer && (isAdmin || permissions.canCreateCards);
  const canMove = !isDesignerCardViewer && (isAdmin || permissions.canMoveCards);
  const canDelete = !isDesignerCardViewer && (isAdmin || permissions.canDeleteCards);

  const handleCardImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingImage(true);
    try {
      const url = await uploadImageWithFallback(file);
      if (url) {
        onUpdateCard(card.id, columnId, { imageUrl: url });
      }
    } catch {
      // ignore
    } finally {
      setIsUploadingImage(false);
    }
  };

  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);

  const handleCardPointerDown = (e: React.PointerEvent) => {
    pointerDownPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleCardClick = (e: React.MouseEvent) => {
    const start = pointerDownPos.current;
    pointerDownPos.current = null;
    if (start) {
      const dx = Math.abs(e.clientX - start.x);
      const dy = Math.abs(e.clientY - start.y);
      if (dx > 6 || dy > 6) return; // drag movement detected
    }
    onOpenDetails(card.id);
  };

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: card.id,
    disabled: !canMove || disableDrag,
    data: { type: 'card', card, columnId },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.35 : 1,
  };

  const subCards = card.subCards || [];
  const subStats = getSubCardsStats(card);

  const handleAddQuickSub = (e: React.FormEvent) => {
    e.preventDefault();
    if (quickSubTitle.trim()) {
      onAddSubCard(card.id, quickSubTitle.trim());
      setQuickSubTitle('');
      setShowQuickAddSub(false);
      setIsExpanded(true);
    }
  };

  return (
    <>
      <div ref={setNodeRef} style={style}>
        <motion.div
          initial={
            isAnyDragActive
              ? false
              : { opacity: 0, y: -12, scale: 0.94, height: 0, marginBottom: 0 }
          }
          animate={{ opacity: 1, y: 0, scale: 1, height: 'auto', marginBottom: 12 }}
          exit={
            isAnyDragActive
              ? { opacity: 0, transition: { duration: 0 } }
              : {
                  opacity: 0,
                  scale: 0.91,
                  y: -6,
                  height: 0,
                  marginBottom: 0,
                  transition: { duration: 0.24, ease: SMOOTH_EASE },
                }
          }
          transition={{ duration: 0.28, ease: SMOOTH_EASE }}
          className="overflow-hidden pt-0.5 -mt-0.5"
        >
          <div
            className={`board-card p-3.5 group relative cursor-pointer select-none border-r-4 ${
              card.completed
                ? 'border-r-emerald-500/80'
                : card.priority === 'high'
                ? 'border-r-rose-500'
                : card.priority === 'medium'
                ? 'border-r-amber-500'
                : subStats.total > 0
                ? 'border-r-blue-500'
                : 'border-r-[#4A4A4A]'
            } ${
              isFileDragOver ? 'ring-2 ring-blue-500 border-blue-400 bg-[#383838]' : ''
            }`}
            onClick={handleCardClick}
            onPointerDownCapture={handleCardPointerDown}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault();
                e.stopPropagation();
                setIsFileDragOver(true);
              }
            }}
            onDragLeave={() => setIsFileDragOver(false)}
            onDrop={async (e) => {
              if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                const file = e.dataTransfer.files[0];
                if (file.type.startsWith('image/')) {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsFileDragOver(false);
                  setIsUploadingImage(true);
                  try {
                    const url = await uploadImageWithFallback(file);
                    if (url) {
                      onUpdateCard(card.id, columnId, { imageUrl: url });
                    }
                  } finally {
                    setIsUploadingImage(false);
                  }
                }
              }
            }}
            {...attributes}
            {...listeners}
          >
            {/* Visual drop indicator on card */}
            {isFileDragOver && (
              <div className="absolute inset-0 z-30 bg-blue-600/30 backdrop-blur-xs border-2 border-dashed border-blue-400 rounded-xl flex items-center justify-center pointer-events-none">
                <span className="text-xs font-bold text-white bg-[#222222]/95 px-3 py-1.5 rounded-lg flex items-center gap-1.5 border border-blue-500/40">
                  <ImagePlus className="w-3.5 h-3.5 text-blue-400 animate-pulse" />
                  أفلت لتعيين كغلاف
                </span>
              </div>
            )}

            {/* Cover Image (Natural aspect ratio + color-adaptive frosted glass blur + Lightbox on click) */}
            <AnimatePresence initial={false}>
              {card.imageUrl && (
                <motion.div
                  key={`card-img-${card.imageUrl}`}
                  initial={{ opacity: 0, height: 0, marginBottom: 0, scale: 0.96 }}
                  animate={{ opacity: 1, height: 'auto', marginBottom: 10, scale: 1 }}
                  exit={{ opacity: 0, height: 0, marginBottom: 0, scale: 0.95 }}
                  transition={{ duration: 0.26, ease: SMOOTH_EASE }}
                  className="overflow-hidden"
                >
                  <AdaptiveCardImage
                    src={card.imageUrl}
                    alt={card.title}
                    variant="card"
                    canEdit={canEdit}
                    onRemove={() => onUpdateCard(card.id, columnId, { imageUrl: undefined })}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex items-start gap-2">
              <GripVertical className="w-4 h-4 text-gray-500 mt-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />

              {/* Quick Checkbox */}
              <input
                type="checkbox"
                checked={!!card.completed}
                disabled={!canEdit}
                onChange={(e) => {
                  e.stopPropagation();
                  if (!canEdit) return;
                  onUpdateCard(card.id, columnId, { completed: !card.completed });
                }}
                onPointerDown={(e) => e.stopPropagation()}
                className="mt-0.5 w-4 h-4 accent-emerald-500 cursor-pointer rounded flex-shrink-0 disabled:opacity-50"
                title="تعيين كمكتمل"
              />

              <div className="flex-1 min-w-0">
                {/* Main title - High contrast pure white */}
                <p
                  className={`text-sm font-semibold leading-relaxed transition-colors ${
                    card.completed ? 'line-through text-gray-500' : 'text-white group-hover:text-blue-300'
                  }`}
                >
                  {card.title}
                </p>

                {/* Client Code & Phone Badges */}
                {(card.clientCode || card.clientPhone) && (
                  <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                    {card.clientCode && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35">
                        <Hash className="w-2.5 h-2.5" />
                        {card.clientCode}
                      </span>
                    )}
                    {card.clientPhone && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigator.clipboard?.writeText(card.clientPhone || '').catch(() => undefined);
                          setCopiedPhone(true);
                          window.setTimeout(() => setCopiedPhone(false), 1500);
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        title="نسخ رقم التليفون"
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 transition-colors"
                      >
                        <Phone className="w-2.5 h-2.5" />
                        <span dir="ltr">{card.clientPhone}</span>
                        {copiedPhone ? (
                          <Check className="w-2.5 h-2.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-2.5 h-2.5 opacity-70" />
                        )}
                      </button>
                    )}
                  </div>
                )}

                {/* Badges / Metadata Strip */}
                <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                  {isAdmin &&
                    (card.visibilityMode === 'restricted' ||
                      (card.deniedUserIds?.length || 0) > 0 ||
                      (card.deniedDepartmentIds?.length || 0) > 0) && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-purple-500/20 text-purple-300 border-purple-500/40">
                        <Lock className="w-2.5 h-2.5" />
                        صلاحيات مخصصة
                      </span>
                    )}
                  {card.priority && (
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${PRIORITY_META[card.priority].className}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${PRIORITY_META[card.priority].dot}`} />
                      {PRIORITY_META[card.priority].label}
                    </span>
                  )}

                  {card.dueDate && (() => {
                    const overdue =
                      new Date(card.dueDate) < new Date(new Date().toDateString()) && !card.completed;
                    return (
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                          overdue
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                            : 'bg-[#262626] text-gray-300 border-[#444444]'
                        }`}
                      >
                        <CalendarDays className="w-2.5 h-2.5" />
                        {new Date(card.dueDate).toLocaleDateString('ar', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </span>
                    );
                  })()}

                  {card.checklist && card.checklist.length > 0 && (() => {
                    const done = card.checklist.filter((i) => i.done).length;
                    return (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-purple-300 bg-purple-500/20 border border-purple-500/40 px-1.5 py-0.5 rounded">
                        <CheckSquare className="w-2.5 h-2.5" />
                        {done}/{card.checklist.length}
                      </span>
                    );
                  })()}

                  {card.syncId && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-cyan-300 bg-cyan-500/15 border border-cyan-500/35 px-1.5 py-0.5 rounded">
                      <SyncIcon className="w-2.5 h-2.5" />
                      متزامن
                    </span>
                  )}

                  {card.isDefaultInbox && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300 bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 rounded">
                      المهام الواردة
                    </span>
                  )}

                  {card.lifecycleStatus && TASK_LIFECYCLE_META[card.lifecycleStatus] && (
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                        TASK_LIFECYCLE_META[card.lifecycleStatus].badgeClass
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          TASK_LIFECYCLE_META[card.lifecycleStatus].dotClass
                        }`}
                      />
                      {TASK_LIFECYCLE_META[card.lifecycleStatus].label}
                    </span>
                  )}

                  {card.tags &&
                    card.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center text-[10px] font-medium text-blue-200 bg-blue-500/15 border border-blue-500/30 px-1.5 py-0.5 rounded"
                      >
                        #{tag}
                      </span>
                    ))}

                  {card.taskStatus === 'draft' && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-300 bg-blue-500/20 border border-blue-500/40 px-1.5 py-0.5 rounded">
                      مسودة خاصة
                    </span>
                  )}

                  {card.taskStatus === 'sent_to_designer' && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-purple-300 bg-purple-500/20 border border-purple-500/40 px-1.5 py-0.5 rounded">
                      {card.assignedDesignerName ? `للمصمم: ${card.assignedDesignerName}` : 'بانتظار التصميم'}
                    </span>
                  )}

                  {card.taskStatus === 'design_submitted' && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300 bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 rounded">
                      <Check className="w-2.5 h-2.5" />
                      تم إرسال التصميم
                    </span>
                  )}

                  {card.orderSpecs?.size && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-gray-200 bg-[#222222] border border-[#444444] px-1.5 py-0.5 rounded">
                      {card.orderSpecs.size}
                    </span>
                  )}

                  {card.orderSpecs?.quantity && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-200 bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 rounded">
                      {card.orderSpecs.quantity}
                    </span>
                  )}

                  {isDesignerCardViewer && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDetails(card.id);
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="w-full mt-1.5 py-1.5 px-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      <span>{card.designSubmission ? 'تحديث التصميم المرسل' : 'إرسال التصميم (ImgBB)'}</span>
                    </button>
                  )}

                  {/* Sub-cards badge with toggle */}
                  {subStats.total > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsExpanded(!isExpanded);
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-300 bg-blue-500/20 border border-blue-500/40 hover:bg-blue-500/30 px-1.5 py-0.5 rounded transition-colors"
                      title="عرض الكروت الفرعية"
                    >
                      <Layers className="w-2.5 h-2.5" />
                      <span>
                        {subStats.completed}/{subStats.total} كروت فرعية
                      </span>
                      {isExpanded ? (
                        <ChevronDown className="w-2.5 h-2.5" />
                      ) : (
                        <ChevronLeft className="w-2.5 h-2.5 rtl:rotate-0" />
                      )}
                    </button>
                  )}
                </div>

                {/* Progress Bar for Parent Cards with subtasks */}
                {subStats.total > 0 && (
                  <div className="mt-2 h-1.5 w-full bg-[#1C1C1C] rounded-full overflow-hidden border border-[#383838]">
                    <div
                      className={`h-full transition-all duration-300 rounded-full ${
                        subStats.progress === 100 ? 'bg-emerald-500' : 'bg-blue-500'
                      }`}
                      style={{ width: `${subStats.progress}%` }}
                    />
                  </div>
                )}
              </div>

              {/* Quick Action Buttons on Hover / Mobile */}
              <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                {isAdmin && onOpenVisibility && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenVisibility(card, columnId);
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="p-1 hover:bg-purple-500/20 text-gray-300 hover:text-purple-300 rounded-md transition-colors"
                    title="تحديد من يرى الكرت (على مستوى القسم والمستخدم)"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                )}
                {canEdit && (
                  <>
                    <input
                      ref={cardFileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleCardImageUpload}
                    />
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        cardFileInputRef.current?.click();
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      disabled={isUploadingImage}
                      className="p-1 hover:bg-[#444444] text-gray-300 hover:text-emerald-400 rounded-md transition-colors"
                      title="إرفاق صورة للمهمة"
                    >
                      {isUploadingImage ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                      ) : (
                        <ImagePlus className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </>
                )}
                {canCreate && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowQuickAddSub(!showQuickAddSub);
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="p-1 hover:bg-[#444444] text-gray-300 hover:text-white rounded-md transition-colors"
                    title="إضافة كارت فرعي بالداخل"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
                {canMove && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowMoveModal(true);
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="p-1 hover:bg-[#444444] text-gray-300 hover:text-white rounded-md transition-colors"
                    title="نقل إلى قائمة أو لوحة أخرى"
                  >
                    <Layers className="w-3.5 h-3.5" />
                  </button>
                )}
                {canDelete && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(card.id, columnId);
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="p-1 hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 rounded-md transition-colors"
                    title="حذف"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Quick Add Sub-Card Inline Box */}
            <AnimatePresence initial={false}>
              {showQuickAddSub && (
                <motion.form
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: SMOOTH_EASE }}
                  onSubmit={handleAddQuickSub}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="overflow-hidden"
                >
                  <div className="mt-2.5 pt-2 border-t border-[#444444] flex gap-1.5">
                    <input
                      value={quickSubTitle}
                      onChange={(e) => setQuickSubTitle(e.target.value)}
                      placeholder="اسم الكارت الفرعي..."
                      autoFocus
                      className="flex-1 p-1.5 bg-[#1C1C1C] border border-[#555555] rounded-lg text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={!quickSubTitle.trim()}
                      className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-medium"
                    >
                      إضافة
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowQuickAddSub(false)}
                      className="p-1 hover:bg-[#444444] text-gray-400 rounded-lg text-xs"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Expanded Nested Sub-Cards Tree inside Kanban Card */}
            <AnimatePresence initial={false}>
              {isExpanded && subCards.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.22, ease: SMOOTH_EASE }}
                  className="overflow-hidden"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="mt-2.5 pt-2 border-t border-[#444444] space-y-1.5 pr-2 border-r-2 border-blue-500/40">
                    <AnimatePresence initial={false}>
                      {subCards.map((sub) => {
                        const subNestedCount = (sub.subCards || []).length;
                        return (
                          <motion.div
                            key={sub.id}
                            initial={{ opacity: 0, x: 8 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -8, height: 0 }}
                            transition={{ duration: 0.18, ease: SMOOTH_EASE }}
                            onClick={(e) => {
                              e.stopPropagation();
                              const start = pointerDownPos.current;
                              if (start) {
                                const dx = Math.abs(e.clientX - start.x);
                                const dy = Math.abs(e.clientY - start.y);
                                if (dx > 6 || dy > 6) return;
                              }
                              onOpenDetails(sub.id);
                            }}
                            className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-[#3D3D3D] cursor-pointer text-xs group/nested"
                          >
                            <input
                              type="checkbox"
                              checked={!!sub.completed}
                              onPointerDown={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                e.stopPropagation();
                                const updated = subCards.map((s) =>
                                  s.id === sub.id ? { ...s, completed: !s.completed } : s
                                );
                                onUpdateCard(card.id, columnId, { subCards: updated });
                              }}
                              className="w-3.5 h-3.5 accent-emerald-500 cursor-pointer rounded"
                            />
                            <span
                              className={`flex-1 truncate ${
                                sub.completed ? 'line-through text-gray-400' : 'text-gray-100 font-medium'
                              }`}
                            >
                              {sub.title}
                            </span>
                            {subNestedCount > 0 && (
                              <span className="text-[10px] text-blue-300 bg-blue-500/20 px-1 rounded border border-blue-500/30">
                                +{subNestedCount}
                              </span>
                            )}
                            <ChevronLeft className="w-3 h-3 text-gray-400 group-hover/nested:text-blue-300 transition-colors" />
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>

      <MoveCardModal
        isOpen={showMoveModal}
        card={card}
        boards={boards}
        currentBoardId={currentBoardId}
        currentColumnId={columnId}
        onMove={(targetBoardId, targetColumnId) => {
          onMove(card.id, columnId, targetBoardId, targetColumnId);
          setShowMoveModal(false);
        }}
        onClose={() => setShowMoveModal(false)}
      />
    </>
  );
}

// Dragging Card Overlay
function CardOverlay({ card }: { card: Card }) {
  return (
    <div className="board-card p-3.5 drag-overlay select-none" style={{ width: '270px' }}>
      {card.imageUrl && (
        <div className="mb-2">
          <AdaptiveCardImage src={card.imageUrl} alt={card.title} variant="overlay" />
        </div>
      )}
      <p className="text-sm font-semibold text-white">{card.title}</p>
      {(card.clientCode || card.clientPhone) && (
        <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
          {card.clientCode && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35">
              #{card.clientCode}
            </span>
          )}
          {card.clientPhone && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/35" dir="ltr">
              {card.clientPhone}
            </span>
          )}
        </div>
      )}
      {card.priority && (
        <span
          className={`mt-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${PRIORITY_META[card.priority].className}`}
        >
          {PRIORITY_META[card.priority].label}
        </span>
      )}
    </div>
  );
}

// Dragging Column Overlay (بدون ظل)
function ColumnOverlay({ column }: { column: Column }) {
  return (
    <div className="column-container drag-overlay select-none opacity-95">
      <div className="p-3.5 pb-2.5 flex items-center justify-between gap-2 border-b border-[#363636]">
        <div className="flex items-center gap-2 min-w-0">
          <GripVertical className="w-4 h-4 text-blue-400 flex-shrink-0" />
          <h3 className="font-bold text-sm text-white truncate">{column.title}</h3>
        </div>
        <span className="text-xs text-gray-300 bg-[#333333] border border-[#444444] px-2.5 py-0.5 rounded-full font-mono font-medium">
          {column.cards.length}
        </span>
      </div>
      <div className="p-3 space-y-2 max-h-60 overflow-hidden">
        {column.cards.slice(0, 3).map((card) => (
          <div
            key={card.id}
            className="p-2.5 bg-[#303030] border border-[#444444] rounded-xl text-xs font-semibold text-white truncate"
          >
            {card.title}
          </div>
        ))}
        {column.cards.length > 3 && (
          <div className="text-[11px] text-gray-400 text-center pt-1">
            +{column.cards.length - 3} مهام أخرى
          </div>
        )}
        {column.cards.length === 0 && (
          <div className="text-xs text-gray-500 text-center py-4">قائمة فارغة</div>
        )}
      </div>
    </div>
  );
}

// Sortable & Droppable Column Component (قابل للسحب والإفلات بدون ظل)
function DroppableColumn({
  column,
  isClients,
  onAddCard,
  onDeleteCard,
  onMoveCard,
  onUpdateCard,
  onUpdateColumn,
  onDeleteColumn,
  onOpenCardDetails,
  onAddSubCard,
  boards,
  currentBoardId,
  isAnyDragActive,
  isAdmin,
  permissions,
  departments,
  onOpenColumnVisibility,
  onOpenCardVisibility,
  disableCardDrag = false,
  isSales = false,
  onOpenSalesTaskPage,
}: {
  column: Column;
  isClients?: boolean;
  onAddCard: (columnId: string, title: string, clientPhone?: string) => void;
  onDeleteCard: (cardId: string, columnId: string) => void;
  onMoveCard: (cardId: string, columnId: string, targetBoardId: string, targetColumnId: string) => void;
  onUpdateCard: (cardId: string, columnId: string, updates: Partial<Card>) => void;
  onUpdateColumn: (columnId: string, updates: Partial<Column>) => void;
  onDeleteColumn: (columnId: string) => void;
  onOpenCardDetails: (cardId: string) => void;
  onAddSubCard: (parentId: string, title: string) => void;
  boards: Board[];
  currentBoardId: string;
  isAnyDragActive: boolean;
  isAdmin: boolean;
  permissions: UserPermissions;
  departments: DepartmentRecord[];
  onOpenColumnVisibility?: (col: Column) => void;
  onOpenCardVisibility?: (card: Card, columnId: string) => void;
  disableCardDrag?: boolean;
  isSales?: boolean;
  onOpenSalesTaskPage?: (mode: 'create_task' | 'manage_finishings') => void;
}) {
  const [isAdding, setIsAdding] = useState(false);
  const [newCardTitle, setNewCardTitle] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editColumnTitle, setEditColumnTitle] = useState(column.title);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const columnTitleInputRef = useRef<HTMLInputElement>(null);

  const isDesignersOnlyBoard = currentBoardId === FIXED_DESIGNERS_BOARD_ID && !isAdmin;
  const canCreate = !isDesignersOnlyBoard && (isAdmin || permissions.canCreateCards);
  const canMoveColumn = !isDesignersOnlyBoard && (isAdmin || permissions.canMoveCards);
  const linkedDept = column.departmentId
    ? departments.find((d) => d.id === column.departmentId)
    : undefined;

  useEffect(() => {
    if (isEditingTitle && columnTitleInputRef.current) {
      columnTitleInputRef.current.focus();
      columnTitleInputRef.current.select();
    }
  }, [isEditingTitle]);

  useEffect(() => {
    setEditColumnTitle(column.title);
  }, [column.title]);

  const handleSaveColumnTitle = () => {
    if (editColumnTitle.trim()) {
      onUpdateColumn(column.id, { title: editColumnTitle.trim() });
    }
    setIsEditingTitle(false);
  };

  // Sortable for dragging the column itself
  const {
    attributes: colAttributes,
    listeners: colListeners,
    setNodeRef: setColumnNodeRef,
    transform: colTransform,
    transition: colTransition,
    isDragging: isColumnDragging,
  } = useSortable({
    id: column.id,
    disabled: !canMoveColumn,
    data: { type: 'column', column },
  });

  const columnStyle = {
    transform: CSS.Translate.toString(colTransform),
    transition: colTransition,
    opacity: isColumnDragging ? 0.35 : 1,
  };

  // Droppable for dropping task cards inside the column
  const { setNodeRef: setDropNodeRef, isOver } = useDroppable({
    id: `col-drop-${column.id}`,
    data: { type: 'column-drop', columnId: column.id, column },
  });

  useEffect(() => {
    if (isAdding && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isAdding]);

  const handleAddCard = () => {
    if (newCardTitle.trim()) {
      onAddCard(column.id, newCardTitle.trim(), isClients ? newClientPhone.trim() : undefined);
      setNewCardTitle('');
      setNewClientPhone('');
      setIsAdding(false);
    }
  };

  return (
    <div ref={setColumnNodeRef} style={columnStyle} className="shrink-0">
      <motion.div
        initial={isAnyDragActive ? false : { opacity: 0, scale: 0.95, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={
          isAnyDragActive
            ? { opacity: 0, transition: { duration: 0 } }
            : {
                opacity: 0,
                scale: 0.92,
                width: 0,
                minWidth: 0,
                borderWidth: 0,
                overflow: 'hidden',
                transition: { duration: 0.24, ease: SMOOTH_EASE },
              }
        }
        transition={{ duration: 0.26, ease: SMOOTH_EASE }}
        className="column-container group/col"
      >
        {/* Column Header (Drag Handle) */}
        <div
          {...(canMoveColumn ? colAttributes : {})}
          {...(canMoveColumn ? colListeners : {})}
          className={`p-3.5 pb-2.5 flex items-center justify-between gap-2 border-b border-[#363636] select-none ${
            canMoveColumn ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            {canMoveColumn && (
              <GripVertical className="w-4 h-4 text-gray-500 group-hover/col:text-gray-300 transition-colors flex-shrink-0" />
            )}
            {isEditingTitle && isAdmin ? (
              <input
                ref={columnTitleInputRef}
                value={editColumnTitle}
                onChange={(e) => setEditColumnTitle(e.target.value)}
                onBlur={handleSaveColumnTitle}
                onPointerDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveColumnTitle();
                  if (e.key === 'Escape') {
                    setEditColumnTitle(column.title);
                    setIsEditingTitle(false);
                  }
                }}
                className="flex-1 min-w-0 bg-[#1C1C1C] text-white px-2 py-1 rounded-lg text-sm font-bold border border-blue-500 focus:outline-none"
              />
            ) : (
              <div className="min-w-0 flex-1">
                <h3
                  onClick={() => {
                    if (isAdmin) setIsEditingTitle(true);
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`font-bold text-sm text-white px-1 -mx-1 rounded transition-colors truncate ${
                    isAdmin ? 'cursor-pointer hover:text-blue-300' : ''
                  }`}
                  title={isAdmin ? 'انقر لتعديل اسم القائمة' : column.title}
                >
                  {column.title}
                </h3>
                {linkedDept && (
                  <span
                    className={`inline-flex items-center gap-1 mt-1 text-[10px] px-1.5 py-0.2 rounded border ${
                      (DEPT_COLORS[linkedDept.color] || DEPT_COLORS.blue).badge
                    }`}
                  >
                    <Building2 className="w-2.5 h-2.5" />
                    {linkedDept.name}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 flex-shrink-0">
            <span className="text-xs text-gray-300 bg-[#333333] border border-[#444444] px-2.5 py-0.5 rounded-full font-mono font-medium">
              {column.cards.length}
            </span>
            {isAdmin && onOpenColumnVisibility && (
              <button
                type="button"
                onClick={() => onOpenColumnVisibility(column)}
                onPointerDown={(e) => e.stopPropagation()}
                className="p-1 hover:bg-purple-500/20 text-gray-400 hover:text-purple-300 rounded-lg transition-all"
                title="تحديد القسم وصلاحيات رؤية هذه القائمة"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={() => onDeleteColumn(column.id)}
                onPointerDown={(e) => e.stopPropagation()}
                className="opacity-0 group-hover/col:opacity-100 p-1 hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 rounded-lg transition-all"
                title="حذف القائمة"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Cards container */}
        <div
          ref={setDropNodeRef}
          className={`flex-1 overflow-y-auto px-3 pb-2 pt-2.5 scrollbar-thin transition-colors min-h-[60px] ${
            isOver ? 'bg-blue-500/10 rounded-xl' : ''
          }`}
        >
          <SortableContext
            items={column.cards.map((c) => c.id)}
            strategy={verticalListSortingStrategy}
          >
            <AnimatePresence initial={false}>
              {column.cards.map((card) => (
                <SortableCard
                  key={card.id}
                  card={card}
                  columnId={column.id}
                  onDelete={onDeleteCard}
                  onMove={onMoveCard}
                  onUpdateCard={onUpdateCard}
                  onOpenDetails={onOpenCardDetails}
                  onAddSubCard={onAddSubCard}
                  boards={boards}
                  currentBoardId={currentBoardId}
                  isAnyDragActive={isAnyDragActive}
                  isAdmin={isAdmin}
                  permissions={permissions}
                  onOpenVisibility={onOpenCardVisibility}
                  disableDrag={disableCardDrag}
                />
              ))}
            </AnimatePresence>
          </SortableContext>

          <AnimatePresence initial={false}>
            {column.cards.length === 0 && (
              <motion.div
                initial={isAnyDragActive ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={isAnyDragActive ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.2, ease: SMOOTH_EASE }}
                className="text-center py-6 px-3 text-xs text-gray-500 border border-dashed border-[#383838] rounded-xl"
              >
                {isClients ? 'لا يوجد عملاء في هذه القائمة' : 'لا توجد مهام في هذه القائمة'}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Add Card Footer */}
        {canCreate && (
          <div className="p-3 pt-1 border-t border-[#333333]">
            <AnimatePresence mode="wait" initial={false}>
              {isAdding ? (
                <motion.div
                  key="add-card-form"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: SMOOTH_EASE }}
                  className="overflow-hidden"
                >
                  <div className="space-y-2 pt-1">
                    <textarea
                      ref={inputRef}
                      value={newCardTitle}
                      onChange={(e) => setNewCardTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          if (isClients && phoneInputRef.current) {
                            phoneInputRef.current.focus();
                          } else {
                            handleAddCard();
                          }
                        }
                        if (e.key === 'Escape') {
                          setIsAdding(false);
                          setNewCardTitle('');
                          setNewClientPhone('');
                        }
                      }}
                      placeholder={isClients ? 'أدخل اسم العميل...' : 'أدخل عنوان المهمة...'}
                      rows={isClients ? 1 : 2}
                      className="w-full p-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 leading-relaxed resize-none"
                    />
                    {isClients && (
                      <div className="relative">
                        <Phone className="w-3.5 h-3.5 text-amber-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          ref={phoneInputRef}
                          type="tel"
                          value={newClientPhone}
                          onChange={(e) => setNewClientPhone(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddCard();
                            }
                            if (e.key === 'Escape') {
                              setIsAdding(false);
                              setNewCardTitle('');
                              setNewClientPhone('');
                            }
                          }}
                          placeholder="رقم تليفون العميل (مثال: 01012345678)"
                          dir="ltr"
                          className="w-full pr-8 pl-2.5 py-2 bg-[#1C1C1C] border border-[#444444] rounded-xl text-xs text-white font-mono placeholder-gray-500 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleAddCard}
                        disabled={!newCardTitle.trim()}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors text-white disabled:opacity-40 ${
                          isClients
                            ? 'bg-amber-600 hover:bg-amber-500'
                            : 'bg-blue-600 hover:bg-blue-500'
                        }`}
                      >
                        {isClients ? 'إضافة العميل' : 'إضافة المهمة'}
                      </button>
                      <button
                        onClick={() => {
                          setIsAdding(false);
                          setNewCardTitle('');
                          setNewClientPhone('');
                        }}
                        className="p-1.5 hover:bg-[#333333] rounded-xl text-gray-400 hover:text-white transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              ) : (
                <div className="space-y-1.5">
                  {isSales && onOpenSalesTaskPage && (
                    <button
                      type="button"
                      onClick={() => onOpenSalesTaskPage('create_task')}
                      className="w-full flex items-center justify-center gap-2 p-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-xl transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>إنشاء مهمة سيلز / أوردر طباعة</span>
                    </button>
                  )}
                  <motion.button
                    key="add-card-btn"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.14 }}
                    onClick={() => setIsAdding(true)}
                    className="w-full flex items-center gap-2 p-2 text-xs font-medium text-gray-300 hover:text-white hover:bg-[#333333] rounded-xl transition-colors"
                  >
                    {isClients ? (
                      <>
                        <UserPlus className="w-4 h-4 text-amber-400" />
                        <span>إضافة عميل جديد</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4 text-blue-400" />
                        <span>{isSales ? 'إضافة كارت سريع' : 'إضافة مهمة جديدة'}</span>
                      </>
                    )}
                  </motion.button>
                </div>
              )}
            </AnimatePresence>
          </div>
        )}
      </motion.div>
    </div>
  );
}

function toColumnMeta(c: Column): ColumnMeta {
  return {
    id: c.id,
    title: c.title,
    departmentId: c.departmentId,
    visibilityMode: c.visibilityMode || 'system',
    allowedDepartmentIds: c.allowedDepartmentIds || [],
    deniedDepartmentIds: c.deniedDepartmentIds || [],
    allowedUserIds: c.allowedUserIds || [],
    deniedUserIds: c.deniedUserIds || [],
  };
}

// ==========================================
// KANBAN BOARD VIEW (صفحة القسم)
// ==========================================
function BoardView({
  board,
  boards,
  onRenameBoard,
  onUpdateColumns,
  onUpdateBoardVisibility,
  onUpdateCardVisibility,
  onCreateCard,
  onUpdateCard,
  onDeleteCard,
  onReorderCards,
  onMoveCardAcrossBoards,
  onSelectBoard,
  onOpenCardPage,
  onBack,
  isAdmin,
  permissions,
  currentProfile,
  departments,
  users,
  notifications,
  onOpenUsersBoard,
  onOpenFontSelector,
  onOpenParentCardModal,
  onOpenSalesTaskPage,
  onOpenEnterpriseSidebar,
  enterpriseFilters,
  onSignOut,
}: {
  board: Board;
  boards: Board[];
  onRenameBoard: (boardId: string, title: string) => void;
  onUpdateColumns: (boardId: string, columns: ColumnMeta[]) => void;
  onUpdateBoardVisibility: (boardId: string, visibility: VisibilityConfig, notifyUsers?: boolean) => void;
  onUpdateCardVisibility: (boardId: string, cardId: string, visibility: VisibilityConfig, columnId: string, notifyUsers?: boolean) => void;
  onCreateCard: (boardId: string, columnId: string, order: number, card: Card) => void;
  onUpdateCard: (boardId: string, cardId: string, updates: Partial<Card>) => void;
  onDeleteCard: (boardId: string, cardId: string) => void;
  onReorderCards: (boardId: string, items: { cardId: string; columnId: string; order: number }[]) => void;
  onMoveCardAcrossBoards: (sourceBoardId: string, targetBoardId: string, targetColumnId: string, card: Card) => void;
  onSelectBoard: (boardId: string) => void;
  onOpenCardPage: (cardId: string) => void;
  onBack: () => void;
  isAdmin: boolean;
  permissions: UserPermissions;
  currentProfile: ManagedUserRecord;
  departments: DepartmentRecord[];
  users: ManagedUserRecord[];
  notifications: NotificationRecord[];
  onOpenUsersBoard: () => void;
  onOpenFontSelector?: () => void;
  onOpenParentCardModal?: () => void;
  onOpenSalesTaskPage?: (mode: 'create_task' | 'manage_finishings') => void;
  onOpenEnterpriseSidebar?: () => void;
  enterpriseFilters?: EnterpriseFilterState;
  onSignOut: () => void;
}) {
  const [activeCard, setActiveCard] = useState<Card | null>(null);
  const [activeColumn, setActiveColumn] = useState<Column | null>(null);
  const [dragColumns, setDragColumns] = useState<Column[] | null>(null);
  const [isAddingColumn, setIsAddingColumn] = useState(false);
  const [newColumnTitle, setNewColumnTitle] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitle, setEditTitle] = useState(board.title);
  const [clientSearch, setClientSearch] = useState('');
  const [showImgbbSettings, setShowImgbbSettings] = useState(false);
  const [showBoardSwitcher, setShowBoardSwitcher] = useState(false);
  const [visibilityTarget, setVisibilityTarget] = useState<
    | { type: 'board' }
    | { type: 'column'; column: Column }
    | { type: 'card'; card: Card; columnId: string }
    | null
  >(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const boardScrollRef = useRef<HTMLDivElement>(null);
  const dragPointerRef = useRef<{
    x: number;
    y: number;
    lastOppositeRightMoveAt: number;
    lastOppositeLeftMoveAt: number;
  } | null>(null);

  const isClients = isClientsBoard(board);
  const isFixed = Boolean(board.isFixed || isClients);

  const baseColumns = dragColumns ?? board.columns;
  const visibleColumns = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return baseColumns;
    return baseColumns.map((col) => ({
      ...col,
      cards: col.cards.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.clientPhone || '').toLowerCase().includes(q) ||
          (c.clientCode || '').toLowerCase().includes(q)
      ),
    }));
  }, [baseColumns, clientSearch]);

  const isAnyDragActive = Boolean(activeCard || activeColumn);
  const hasMultipleParentItems = useMemo(() => {
    if (visibleColumns.length > 1) return true;
    const totalRootCards = visibleColumns.reduce((sum, col) => sum + col.cards.length, 0);
    return totalRootCards > 1 && visibleColumns.length > 1;
  }, [visibleColumns]);

  // Horizontal edge auto-scroll in the right third or left third of the screen while dragging
  useEffect(() => {
    if (!isAnyDragActive || !hasMultipleParentItems) {
      dragPointerRef.current = null;
      return;
    }

    const updatePointerPosition = (clientX: number, clientY: number) => {
      const prev = dragPointerRef.current;
      const now = performance.now();
      const dx = prev ? clientX - prev.x : 0;
      dragPointerRef.current = {
        x: clientX,
        y: clientY,
        lastOppositeRightMoveAt: dx < -2.5 ? now : prev?.lastOppositeRightMoveAt ?? 0,
        lastOppositeLeftMoveAt: dx > 2.5 ? now : prev?.lastOppositeLeftMoveAt ?? 0,
      };
    };

    const handlePointerMove = (e: PointerEvent) => {
      updatePointerPosition(e.clientX, e.clientY);
    };

    const handleMouseMove = (e: MouseEvent) => {
      updatePointerPosition(e.clientX, e.clientY);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches && e.touches.length > 0) {
        updatePointerPosition(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });

    let rafId = 0;
    const tick = () => {
      const container = boardScrollRef.current;
      const ptr = dragPointerRef.current;
      if (container && ptr && visibleColumns.length > 1) {
        const viewportW = window.innerWidth || container.clientWidth;
        const leftThirdBoundary = viewportW / 3;
        const rightThirdBoundary = (viewportW * 2) / 3;
        const now = performance.now();

        if (ptr.x >= rightThirdBoundary && now - ptr.lastOppositeRightMoveAt > 90) {
          // Pointer is in the right third of the screen (right half) -> scroll right
          const ratio = Math.min(
            1,
            Math.max(0, (ptr.x - rightThirdBoundary) / Math.max(1, viewportW - rightThirdBoundary))
          );
          const speed = 7 + ratio * 18;
          container.scrollLeft += speed;
        } else if (ptr.x <= leftThirdBoundary && now - ptr.lastOppositeLeftMoveAt > 90) {
          // Pointer is in the left third of the screen -> scroll left
          const ratio = Math.min(
            1,
            Math.max(0, (leftThirdBoundary - ptr.x) / Math.max(1, leftThirdBoundary))
          );
          const speed = 7 + ratio * 18;
          container.scrollLeft -= speed;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('touchmove', handleTouchMove);
      window.cancelAnimationFrame(rafId);
    };
  }, [isAnyDragActive, hasMultipleParentItems, visibleColumns.length]);

  useEffect(() => {
    setEditTitle(board.title);
  }, [board.id, board.title]);

  useEffect(() => {
    setDragColumns(null);
    setClientSearch('');
  }, [board.id]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  );

  useEffect(() => {
    if (isEditingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [isEditingTitle]);

  const findTopCardIn = (cols: Column[], cardId: string): { card: Card; columnId: string } | null => {
    for (const column of cols) {
      const card = column.cards.find((c) => c.id === cardId);
      if (card) {
        return { card, columnId: column.id };
      }
    }
    return null;
  };

  const collisionDetectionStrategy: CollisionDetection = (args) => {
    const activeType = args.active.data.current?.type;
    if (activeType === 'column') {
      return closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter(
          (container) => container.data.current?.type === 'column'
        ),
      });
    }
    return closestCorners({
      ...args,
      droppableContainers: args.droppableContainers.filter(
        (container) => container.data.current?.type !== 'column'
      ),
    });
  };

  const handleDragStart = (event: DragStartEvent) => {
    const { active, activatorEvent } = event;
    if (activatorEvent) {
      if ('clientX' in activatorEvent && typeof (activatorEvent as MouseEvent).clientX === 'number') {
        const me = activatorEvent as MouseEvent;
        dragPointerRef.current = {
          x: me.clientX,
          y: me.clientY,
          lastOppositeRightMoveAt: 0,
          lastOppositeLeftMoveAt: 0,
        };
      } else if ('touches' in activatorEvent && (activatorEvent as TouchEvent).touches?.length > 0) {
        const te = activatorEvent as TouchEvent;
        dragPointerRef.current = {
          x: te.touches[0].clientX,
          y: te.touches[0].clientY,
          lastOppositeRightMoveAt: 0,
          lastOppositeLeftMoveAt: 0,
        };
      }
    }
    const type = active.data.current?.type;
    setDragColumns(board.columns);
    if (type === 'column') {
      const col = board.columns.find((c) => c.id === active.id);
      if (col) setActiveColumn(col);
      return;
    }
    const cardInfo = findTopCardIn(board.columns, active.id as string);
    if (cardInfo) {
      setActiveCard(cardInfo.card);
    }
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;
    if (active.data.current?.type === 'column') return;

    const currentCols = dragColumns ?? board.columns;
    const activeId = active.id as string;
    const overId = over.id as string;

    const activeCardInfo = findTopCardIn(currentCols, activeId);
    if (!activeCardInfo) return;

    const overData = over.data.current;
    if (overData?.type === 'column-drop' && overData.columnId !== activeCardInfo.columnId) {
      const targetColumnId = overData.columnId as string;
      const newColumns = currentCols.map((col) => {
        if (col.id === activeCardInfo.columnId) {
          return {
            ...col,
            cards: col.cards.filter((c) => c.id !== activeId),
          };
        }
        if (col.id === targetColumnId) {
          return {
            ...col,
            cards: [...col.cards, activeCardInfo.card],
          };
        }
        return col;
      });
      setDragColumns(newColumns);
      return;
    }

    const overCardInfo = findTopCardIn(currentCols, overId);
    if (overCardInfo && overCardInfo.columnId !== activeCardInfo.columnId) {
      const newColumns = currentCols.map((col) => {
        if (col.id === activeCardInfo.columnId) {
          return {
            ...col,
            cards: col.cards.filter((c) => c.id !== activeId),
          };
        }
        if (col.id === overCardInfo.columnId) {
          const overIndex = col.cards.findIndex((c) => c.id === overId);
          const newCards = [...col.cards];
          newCards.splice(overIndex, 0, activeCardInfo.card);
          return { ...col, cards: newCards };
        }
        return col;
      });
      setDragColumns(newColumns);
    }
  };

  const commitCardPositions = (finalCols: Column[]) => {
    const prevPositions = new Map<string, { columnId: string; order: number }>();
    board.columns.forEach((col) => {
      col.cards.forEach((c, idx) => {
        prevPositions.set(c.id, { columnId: col.id, order: idx });
      });
    });

    const changed: { cardId: string; columnId: string; order: number }[] = [];
    finalCols.forEach((col) => {
      col.cards.forEach((c, idx) => {
        const prev = prevPositions.get(c.id);
        if (!prev || prev.columnId !== col.id || prev.order !== idx) {
          changed.push({ cardId: c.id, columnId: col.id, order: idx });
        }
      });
    });

    if (changed.length > 0) {
      onReorderCards(board.id, changed);
    }

    if (isAdmin) {
      const prevColOrder = board.columns.map((c) => c.id).join('|');
      const nextColOrder = finalCols.map((c) => c.id).join('|');
      if (prevColOrder !== nextColOrder) {
        onUpdateColumns(board.id, finalCols.map(toColumnMeta));
      }
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const activeType = active.data.current?.type;
    const currentCols = dragColumns ?? board.columns;
    setActiveCard(null);
    setActiveColumn(null);
    setDragColumns(null);

    if (!over) {
      if (activeType !== 'column') {
        commitCardPositions(sortColumnsEmptyLast(currentCols));
      }
      return;
    }

    const activeId = active.id as string;
    const overId = over.id as string;

    if (activeType === 'column') {
      if (isAdmin && activeId !== overId) {
        const oldIndex = currentCols.findIndex((c) => c.id === activeId);
        const newIndex = currentCols.findIndex((c) => c.id === overId);
        if (oldIndex !== -1 && newIndex !== -1) {
          const reordered = sortColumnsEmptyLast(arrayMove(currentCols, oldIndex, newIndex));
          onUpdateColumns(board.id, reordered.map(toColumnMeta));
        }
      }
      return;
    }

    const activeCardInfo = findTopCardIn(currentCols, activeId);
    const overCardInfo = findTopCardIn(currentCols, overId);

    if (!activeCardInfo) {
      commitCardPositions(sortColumnsEmptyLast(currentCols));
      return;
    }

    let finalColumns = currentCols;
    if (activeId !== overId && overCardInfo && activeCardInfo.columnId === overCardInfo.columnId) {
      const column = currentCols.find((col) => col.id === activeCardInfo.columnId);
      if (column) {
        const oldIndex = column.cards.findIndex((c) => c.id === activeId);
        const newIndex = column.cards.findIndex((c) => c.id === overId);
        const newCards = arrayMove(column.cards, oldIndex, newIndex);
        finalColumns = currentCols.map((col) =>
          col.id === activeCardInfo.columnId ? { ...col, cards: newCards } : col
        );
      }
    }

    commitCardPositions(sortColumnsEmptyLast(finalColumns));
  };

  const handleAddCard = (columnId: string, title: string, clientPhone?: string) => {
    const col = board.columns.find((c) => c.id === columnId);
    const nextOrder = col ? col.cards.length : 0;
    const allExistingCards = board.columns.flatMap((c) => c.cards);
    const newCard: Card = {
      id: uuidv4(),
      title,
      ...(isClients
        ? {
            clientCode: generateNextClientCode(allExistingCards),
            ...(clientPhone?.trim() ? { clientPhone: clientPhone.trim() } : {}),
          }
        : {}),
      subCards: [],
      checklist: [],
      completed: false,
      visibilityMode: 'system',
      allowedDepartmentIds: [],
      deniedDepartmentIds: [],
      allowedUserIds: [],
      deniedUserIds: [],
      createdAt: new Date().toISOString(),
    };
    onCreateCard(board.id, columnId, nextOrder, newCard);

    if (isAdmin && col && col.cards.length === 0) {
      const simulated = board.columns.map((c) =>
        c.id === columnId ? { ...c, cards: [newCard] } : c
      );
      const sorted = sortColumnsEmptyLast(simulated);
      const prevIds = board.columns.map((c) => c.id).join('|');
      const nextIds = sorted.map((c) => c.id).join('|');
      if (prevIds !== nextIds) {
        onUpdateColumns(board.id, sorted.map(toColumnMeta));
      }
    }
  };

  const handleDeleteCard = (cardId: string, columnId: string) => {
    onDeleteCard(board.id, cardId);
    const col = board.columns.find((c) => c.id === columnId);
    if (isAdmin && col && col.cards.length <= 1) {
      const simulated = board.columns.map((c) =>
        c.id === columnId ? { ...c, cards: [] } : c
      );
      const sorted = sortColumnsEmptyLast(simulated);
      const prevIds = board.columns.map((c) => c.id).join('|');
      const nextIds = sorted.map((c) => c.id).join('|');
      if (prevIds !== nextIds) {
        onUpdateColumns(board.id, sorted.map(toColumnMeta));
      }
    }
  };

  const handleUpdateCard = (cardId: string, _colId: string, updates: Partial<Card>) => {
    onUpdateCard(board.id, cardId, updates);
  };

  const handleAddSubCard = (parentId: string, title: string) => {
    const loc = findCardInBoard(board, parentId);
    if (!loc) return;
    const newSub: Card = {
      id: uuidv4(),
      title,
      subCards: [],
      checklist: [],
      completed: false,
      createdAt: new Date().toISOString(),
    };
    const rootCard = loc.path[0];
    const updatedRoot = addSubCardToCards([rootCard], parentId, newSub)[0];
    onUpdateCard(board.id, rootCard.id, { subCards: updatedRoot.subCards || [] });
  };

  const handleUpdateColumn = (columnId: string, updates: Partial<Column>) => {
    const newColumns = board.columns.map((col) =>
      col.id === columnId ? toColumnMeta({ ...col, ...updates }) : toColumnMeta(col)
    );
    onUpdateColumns(board.id, newColumns);
  };

  const handleMoveCard = (
    cardId: string,
    currentColId: string,
    targetBoardId: string,
    targetColumnId: string
  ) => {
    const location = findCardInBoard(board, cardId);
    if (!location) return;

    if (targetBoardId === board.id) {
      const targetCol = board.columns.find((c) => c.id === targetColumnId);
      const nextOrder = targetCol ? targetCol.cards.length : 0;
      onReorderCards(board.id, [{ cardId, columnId: targetColumnId, order: nextOrder }]);
      const simulated = board.columns.map((col) => {
        if (col.id === currentColId) {
          return { ...col, cards: col.cards.filter((c) => c.id !== cardId) };
        }
        if (col.id === targetColumnId) {
          return { ...col, cards: [...col.cards, location.card] };
        }
        return col;
      });
      const sorted = sortColumnsEmptyLast(simulated);
      const prevIds = board.columns.map((c) => c.id).join('|');
      const nextIds = sorted.map((c) => c.id).join('|');
      if (isAdmin && prevIds !== nextIds) {
        onUpdateColumns(board.id, sorted.map(toColumnMeta));
      }
    } else {
      onMoveCardAcrossBoards(board.id, targetBoardId, targetColumnId, location.card);
    }
  };

  const handleAddColumn = () => {
    if (newColumnTitle.trim()) {
      const newColumn: Column = {
        id: uuidv4(),
        title: newColumnTitle.trim(),
        visibilityMode: 'system',
        allowedDepartmentIds: [],
        deniedDepartmentIds: [],
        allowedUserIds: [],
        deniedUserIds: [],
        cards: [],
      };
      const sorted = sortColumnsEmptyLast([...board.columns, newColumn]);
      onUpdateColumns(board.id, sorted.map(toColumnMeta));
      setNewColumnTitle('');
      setIsAddingColumn(false);
    }
  };

  const handleDeleteColumn = (columnId: string) => {
    const col = board.columns.find((c) => c.id === columnId);
    if (col) {
      col.cards.forEach((card) => {
        onDeleteCard(board.id, card.id);
      });
    }
    const remaining = board.columns.filter((c) => c.id !== columnId).map(toColumnMeta);
    onUpdateColumns(board.id, remaining);
  };

  const handleSaveTitle = () => {
    if (editTitle.trim() && editTitle.trim() !== board.title) {
      onRenameBoard(board.id, editTitle.trim());
    }
    setIsEditingTitle(false);
  };

  const boardVisibility: VisibilityConfig = {
    visibilityMode: board.visibilityMode || 'system',
    allowedDepartmentIds: board.allowedDepartmentIds || [],
    deniedDepartmentIds: board.deniedDepartmentIds || [],
    allowedUserIds: board.allowedUserIds || [],
    deniedUserIds: board.deniedUserIds || [],
  };

  return (
    <div className="h-screen flex flex-col trello-board-bg overflow-hidden text-white">
      {/* Top Header (Desktop/Tablet only - Mobile relies on bottom navigation) */}
      <header className="hidden md:flex bg-[#141414] border-b border-[#2A2A2A] px-4 sm:px-5 py-3 items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onOpenEnterpriseSidebar && enterpriseFilters && (
            <EnterpriseSidebarTriggerButton
              filters={enterpriseFilters}
              onOpenSidebar={onOpenEnterpriseSidebar}
            />
          )}
          <button
            onClick={onBack}
            className="flex items-center gap-2 p-1.5 pr-1.5 pl-2.5 rounded-xl text-gray-200 hover:text-white bg-[#303030] hover:bg-[#383838] border border-[#444444] transition-colors flex-shrink-0"
            title="إدارة مهام شوشة - العودة للصفحة الرئيسية"
          >
            <img
              src="/assets/aistudio/image_da75e260.png"
              alt="إدارة مهام شوشة"
              className="w-7 h-7 rounded-lg object-cover border border-[#4A4A4A]"
            />
            <Home className="w-4 h-4 text-blue-400" />
          </button>

          {isEditingTitle && isAdmin && !isFixed ? (
            <input
              ref={titleInputRef}
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              onBlur={handleSaveTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveTitle();
                if (e.key === 'Escape') {
                  setEditTitle(board.title);
                  setIsEditingTitle(false);
                }
              }}
              className="bg-[#1C1C1C] text-white px-3 py-1 rounded-xl text-lg font-bold border border-blue-500 focus:outline-none"
            />
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <h1
                className={`text-white text-lg font-bold px-2 py-1 rounded-lg transition-colors truncate ${
                  isAdmin && !isFixed ? 'cursor-pointer hover:text-blue-300' : ''
                }`}
                onClick={() => {
                  if (isAdmin && !isFixed) setIsEditingTitle(true);
                }}
                title={isAdmin && !isFixed ? 'انقر لتعديل اسم اللوحة' : board.title}
              >
                {board.title}
              </h1>
              {isClients && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/35 flex-shrink-0">
                  <Pin className="w-3 h-3" />
                  بورد ثابت
                </span>
              )}
            </div>
          )}

          {isClients && (
            <div className="relative hidden sm:block w-56 md:w-64">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="بحث بالاسم، التليفون، أو الكود..."
                className="w-full pr-8 pl-7 py-1.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-amber-500"
              />
              {clientSearch && (
                <button
                  type="button"
                  onClick={() => setClientSearch('')}
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {(isAdmin || isSalesBoard(board) || isUserInSales(currentProfile, isAdmin, departments)) &&
            onOpenSalesTaskPage && (
              <button
                type="button"
                onClick={() => onOpenSalesTaskPage('create_task')}
                className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 px-3.5 py-1.5 rounded-xl shadow-sm transition-colors cursor-pointer"
                title="إنشاء مهمة سيلز / طلب طباعة جديد وإرسالها لمصمم أو حفظها كمسودة"
              >
                <Plus className="w-4 h-4" />
                <span>مهمة سيلز / أوردر جديد</span>
              </button>
            )}

          {isAdmin && onOpenSalesTaskPage && (
            <button
              type="button"
              onClick={() => onOpenSalesTaskPage('manage_finishings')}
              className="flex items-center gap-1.5 text-xs sm:text-sm text-amber-200 hover:text-white bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 px-3 py-1.5 rounded-xl transition-colors cursor-pointer"
              title="إدارة التشطيبات (للمدير فقط)"
            >
              <Settings className="w-4 h-4 text-amber-300" />
              <span className="hidden lg:inline">إدارة التشطيبات</span>
            </button>
          )}

          {isAdmin && (
            <button
              onClick={() => setVisibilityTarget({ type: 'board' })}
              className="flex items-center gap-1.5 text-xs sm:text-sm text-purple-200 hover:text-white bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/40 px-3 py-1.5 rounded-xl transition-colors"
              title="صلاحيات رؤية هذا البورد"
            >
              <Eye className="w-4 h-4 text-purple-300" />
              <span className="hidden md:inline">صلاحيات البورد</span>
            </button>
          )}

          <button
            onClick={() => setShowBoardSwitcher(true)}
            className="hidden sm:flex items-center gap-2 text-xs sm:text-sm text-gray-200 hover:text-white bg-[#303030] hover:bg-[#383838] border border-[#444444] px-3 py-1.5 rounded-xl transition-colors"
            title="التنقل بين البوردات"
          >
            <ArrowLeftRight className="w-4 h-4 text-blue-400" />
            <span className="hidden lg:inline">البوردات</span>
          </button>

          <button
            onClick={() => setShowImgbbSettings(true)}
            className="hidden sm:flex items-center gap-2 text-xs sm:text-sm text-gray-200 hover:text-white bg-[#303030] hover:bg-[#383838] border border-[#444444] px-3 py-1.5 rounded-xl transition-colors"
            title="إعدادات رفع الصور"
          >
            <ImagePlus className="w-4 h-4 text-emerald-400" />
          </button>

          <NotificationsBell
            notifications={notifications}
            isAdmin={isAdmin}
            users={users}
            departments={departments}
          />
          <UserHeaderBadge
            profile={currentProfile}
            isAdmin={isAdmin}
            departments={departments}
            onSignOut={onSignOut}
          />
        </div>
      </header>

      {/* Board Columns Area */}
      <div
        ref={boardScrollRef}
        className="flex-1 overflow-x-auto p-4 sm:p-6 md:pl-20 pb-24 md:pb-6"
      >
        {(isClients || isAdmin || isSalesBoard(board) || isUserInSales(currentProfile, isAdmin, departments)) && (
          <div className="md:hidden mb-3 flex flex-wrap items-center gap-2">
            {(isAdmin || isSalesBoard(board) || isUserInSales(currentProfile, isAdmin, departments)) &&
              onOpenSalesTaskPage && (
                <button
                  type="button"
                  onClick={() => onOpenSalesTaskPage('create_task')}
                  className="flex items-center gap-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 px-3.5 py-2 rounded-xl shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>مهمة سيلز جديدة</span>
                </button>
              )}
            {isAdmin && onOpenSalesTaskPage && (
              <button
                type="button"
                onClick={() => onOpenSalesTaskPage('manage_finishings')}
                className="flex items-center gap-1.5 text-xs font-bold text-amber-200 bg-amber-500/15 border border-amber-500/40 px-3 py-2 rounded-xl shrink-0"
              >
                <Settings className="w-3.5 h-3.5 text-amber-300" />
                <span>التشطيبات</span>
              </button>
            )}
            {isClients && (
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  placeholder="بحث بالاسم، التليفون، أو الكود..."
                  className="w-full pr-8 pl-7 py-2 bg-[#1F1F1F] border border-[#3E3E3E] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-amber-500"
                />
                {clientSearch && (
                  <button
                    type="button"
                    onClick={() => setClientSearch('')}
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={() => setVisibilityTarget({ type: 'board' })}
                className="flex items-center gap-1.5 text-xs text-purple-200 bg-purple-500/15 border border-purple-500/40 px-3 py-2 rounded-xl shrink-0"
              >
                <Eye className="w-3.5 h-3.5 text-purple-300" />
                <span>صلاحيات البورد</span>
              </button>
            )}
          </div>
        )}
        <DndContext
          sensors={sensors}
          autoScroll={{ threshold: { x: 0, y: 0.2 } }}
          collisionDetection={collisionDetectionStrategy}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={() => {
            setDragColumns(null);
            setActiveCard(null);
            setActiveColumn(null);
            dragPointerRef.current = null;
          }}
        >
          <div className="flex gap-4 h-full items-start min-w-max">
            <SortableContext
              items={visibleColumns.map((c) => c.id)}
              strategy={horizontalListSortingStrategy}
            >
              <AnimatePresence initial={false}>
                {visibleColumns.map((column) => (
                  <DroppableColumn
                    key={column.id}
                    column={column}
                    isClients={isClients}
                    onAddCard={handleAddCard}
                    onDeleteCard={handleDeleteCard}
                    onMoveCard={handleMoveCard}
                    onUpdateCard={handleUpdateCard}
                    onUpdateColumn={handleUpdateColumn}
                    onDeleteColumn={handleDeleteColumn}
                    onOpenCardDetails={onOpenCardPage}
                    onAddSubCard={handleAddSubCard}
                    boards={boards}
                    currentBoardId={board.id}
                    isAnyDragActive={Boolean(activeCard || activeColumn)}
                    isAdmin={isAdmin}
                    permissions={permissions}
                    departments={departments}
                    onOpenColumnVisibility={(col) => setVisibilityTarget({ type: 'column', column: col })}
                    disableCardDrag={Boolean(clientSearch.trim())}
                    onOpenCardVisibility={(card, colId) =>
                      setVisibilityTarget({ type: 'card', card, columnId: colId })
                    }
                    isSales={isSalesBoard(board)}
                    onOpenSalesTaskPage={onOpenSalesTaskPage}
                  />
                ))}
              </AnimatePresence>
            </SortableContext>

            {/* Add Column Box (Admin Only) */}
            {isAdmin && (
              <div className="min-w-[290px] max-w-[290px]">
                <AnimatePresence mode="wait" initial={false}>
                  {isAddingColumn ? (
                    <motion.div
                      key="add-col-form"
                      initial={{ opacity: 0, scale: 0.96, y: -6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96, y: -4 }}
                      transition={{ duration: 0.2, ease: SMOOTH_EASE }}
                      className="bg-[#262626] border border-[#383838] rounded-2xl p-3.5 space-y-2.5"
                    >
                      <input
                        value={newColumnTitle}
                        onChange={(e) => setNewColumnTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddColumn();
                          if (e.key === 'Escape') {
                            setIsAddingColumn(false);
                            setNewColumnTitle('');
                          }
                        }}
                        placeholder="أدخل عنوان القائمة..."
                        className="w-full p-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                        autoFocus
                      />
                      <div className="flex items-center gap-2">
                        <button
                          onClick={handleAddColumn}
                          className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-xl text-xs font-medium transition-colors"
                        >
                          إضافة قائمة
                        </button>
                        <button
                          onClick={() => {
                            setIsAddingColumn(false);
                            setNewColumnTitle('');
                          }}
                          className="p-2 hover:bg-[#333333] text-gray-400 hover:text-white rounded-xl transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.button
                      key="add-col-btn"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.15 }}
                      onClick={() => setIsAddingColumn(true)}
                      className="w-full flex items-center justify-center gap-2 p-3.5 bg-[#262626] hover:bg-[#2C2C2C] border border-dashed border-[#444444] hover:border-blue-500/60 text-gray-200 hover:text-white rounded-2xl transition-all"
                    >
                      <Plus className="w-4 h-4 text-blue-400" />
                      <span className="font-medium text-sm">إضافة قائمة جديدة</span>
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
            )}

            {visibleColumns.length > 1 && (
              <div className="shrink-0 w-[18vw] pointer-events-none" aria-hidden="true" />
            )}
          </div>

          <DragOverlay>
            {activeCard ? (
              <CardOverlay card={activeCard} />
            ) : activeColumn ? (
              <ColumnOverlay column={activeColumn} />
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>

      <ImgbbSettingsModal
        isOpen={showImgbbSettings}
        onClose={() => setShowImgbbSettings(false)}
      />

      <BoardSwitcherModal
        isOpen={showBoardSwitcher}
        boards={boards}
        currentBoardId={board.id}
        onSelectBoard={onSelectBoard}
        onGoHome={onBack}
        onClose={() => setShowBoardSwitcher(false)}
      />

      {isAdmin && visibilityTarget && (
        <VisibilityControlModal
          isOpen={true}
          targetType={visibilityTarget.type}
          targetTitle={
            visibilityTarget.type === 'board'
              ? board.title
              : visibilityTarget.type === 'column'
              ? visibilityTarget.column.title
              : visibilityTarget.card.title
          }
          boardId={board.id}
          initialVisibility={
            visibilityTarget.type === 'board'
              ? boardVisibility
              : visibilityTarget.type === 'column'
              ? {
                  visibilityMode: visibilityTarget.column.visibilityMode || 'system',
                  allowedDepartmentIds: visibilityTarget.column.allowedDepartmentIds || [],
                  deniedDepartmentIds: visibilityTarget.column.deniedDepartmentIds || [],
                  allowedUserIds: visibilityTarget.column.allowedUserIds || [],
                  deniedUserIds: visibilityTarget.column.deniedUserIds || [],
                }
              : {
                  visibilityMode: visibilityTarget.card.visibilityMode || 'system',
                  allowedDepartmentIds: visibilityTarget.card.allowedDepartmentIds || [],
                  deniedDepartmentIds: visibilityTarget.card.deniedDepartmentIds || [],
                  allowedUserIds: visibilityTarget.card.allowedUserIds || [],
                  deniedUserIds: visibilityTarget.card.deniedUserIds || [],
                }
          }
          initialColumnDepartmentId={
            visibilityTarget.type === 'column' ? visibilityTarget.column.departmentId : undefined
          }
          boardVisibility={boardVisibility}
          columnMeta={
            visibilityTarget.type === 'card'
              ? (() => {
                  const col = board.columns.find((c) => c.id === visibilityTarget.columnId);
                  return col ? toColumnMeta(col) : undefined;
                })()
              : undefined
          }
          departments={departments}
          users={users}
          onSave={(nextVis, colDeptId, notify) => {
            if (visibilityTarget.type === 'board') {
              onUpdateBoardVisibility(board.id, nextVis, notify);
            } else if (visibilityTarget.type === 'column') {
              handleUpdateColumn(visibilityTarget.column.id, {
                departmentId: colDeptId,
                visibilityMode: nextVis.visibilityMode,
                allowedDepartmentIds: nextVis.allowedDepartmentIds,
                deniedDepartmentIds: nextVis.deniedDepartmentIds,
                allowedUserIds: nextVis.allowedUserIds,
                deniedUserIds: nextVis.deniedUserIds,
              });
            } else {
              onUpdateCardVisibility(
                board.id,
                visibilityTarget.card.id,
                nextVis,
                visibilityTarget.columnId,
                notify
              );
            }
            setVisibilityTarget(null);
          }}
          onClose={() => setVisibilityTarget(null)}
        />
      )}
    </div>
  );
}

// ==========================================
// HOME SCREEN (بدون ظل + خلفية منقطة)
// ==========================================
function HomeScreen({
  boards,
  boardCardCounts,
  hasLocalBoardsToImport,
  isImportingLocal,
  onImportLocalBoards,
  onDismissLocalImport,
  onCreateStarterBoard,
  onSelectBoard,
  onCreateBoard,
  onDeleteBoard,
  isAdmin,
  currentProfile,
  departments,
  users,
  notifications,
  onOpenUsersBoard,
  onOpenFontSelector,
  onOpenParentCardModal,
  onOpenSalesTaskPage,
  onOpenEnterpriseSidebar,
  enterpriseFilters,
  onPurgeExceptClients,
  onSignOut,
}: {
  boards: Board[];
  boardCardCounts: Record<string, number>;
  hasLocalBoardsToImport: boolean;
  isImportingLocal: boolean;
  onImportLocalBoards: () => void;
  onDismissLocalImport: () => void;
  onCreateStarterBoard: () => void;
  onSelectBoard: (boardId: string) => void;
  onCreateBoard: (title: string) => void;
  onDeleteBoard: (boardId: string) => void;
  isAdmin: boolean;
  currentProfile: ManagedUserRecord;
  departments: DepartmentRecord[];
  users: ManagedUserRecord[];
  notifications: NotificationRecord[];
  onOpenUsersBoard: () => void;
  onOpenFontSelector: () => void;
  onOpenParentCardModal?: () => void;
  onOpenSalesTaskPage?: (mode: 'create_task' | 'manage_finishings') => void;
  onOpenEnterpriseSidebar?: () => void;
  enterpriseFilters?: EnterpriseFilterState;
  onPurgeExceptClients?: () => Promise<void>;
  onSignOut: () => void;
}) {
  const [isCreating, setIsCreating] = useState(false);
  const [newBoardTitle, setNewBoardTitle] = useState('');
  const [showPurgeConfirm, setShowPurgeConfirm] = useState(false);
  const [isPurging, setIsPurging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isCreating && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isCreating]);

  const handleCreate = () => {
    if (newBoardTitle.trim()) {
      onCreateBoard(newBoardTitle.trim());
      setNewBoardTitle('');
      setIsCreating(false);
    }
  };

  const hasExtraBoards = boards.some((b) => !isClientsBoard(b));
  const canCreateSalesTask = isAdmin || isUserInSales(currentProfile, isAdmin, departments);

  if (showPurgeConfirm && onPurgeExceptClients) {
    return (
      <PurgeBoardsPage
        boards={boards}
        initialMode="exceptClients"
        onExecute={async () => {
          await onPurgeExceptClients();
        }}
        onBack={() => setShowPurgeConfirm(false)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-transparent text-white">
      {/* Header (Responsive across Mobile, Tablet, and Desktop) */}
      <header className="bg-[#141414] border-b border-[#2A2A2A]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onOpenEnterpriseSidebar && enterpriseFilters && (
              <EnterpriseSidebarTriggerButton
                filters={enterpriseFilters}
                onOpenSidebar={onOpenEnterpriseSidebar}
              />
            )}
            <img
              src="/assets/aistudio/image_da75e260.png"
              alt="إدارة مهام شوشة"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl object-cover border border-[#444444] flex-shrink-0 shadow-sm"
            />
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-bold text-white tracking-tight truncate">
                إدارة مهام شوشة
              </h1>
              <p className="text-[11px] sm:text-xs text-gray-400 truncate">
                {isAdmin
                  ? 'حسام شوشة بيت المطبوعات · لوحة تحكم المدير'
                  : 'حسام شوشة بيت المطبوعات · مساحة العمل والمهام'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {canCreateSalesTask && onOpenSalesTaskPage && (
              <button
                type="button"
                onClick={() => onOpenSalesTaskPage('create_task')}
                className="hidden md:flex bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>مهمة سيلز / أوردر جديد</span>
              </button>
            )}
            {isAdmin && onOpenSalesTaskPage && (
              <button
                type="button"
                onClick={() => onOpenSalesTaskPage('manage_finishings')}
                className="hidden md:flex bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 hover:text-white px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors items-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-4 h-4 text-amber-300" />
                <span>إدارة التشطيبات</span>
              </button>
            )}
            {isAdmin && (
              <button
                onClick={() => setIsCreating(true)}
                className="hidden md:flex bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-white px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors items-center gap-2"
              >
                <Plus className="w-4 h-4 text-blue-400" />
                <span>لوحة جديدة</span>
              </button>
            )}
            <NotificationsBell
              notifications={notifications}
              isAdmin={isAdmin}
              users={users}
              departments={departments}
            />
            <UserHeaderBadge
              profile={currentProfile}
              isAdmin={isAdmin}
              departments={departments}
              onSignOut={onSignOut}
            />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 md:pl-20 py-6 sm:py-8 pb-24 md:pb-8">
        {(isAdmin || (canCreateSalesTask && onOpenSalesTaskPage)) && (
          <div className="md:hidden flex flex-wrap items-center gap-2 mb-5">
            {canCreateSalesTask && onOpenSalesTaskPage && (
              <button
                type="button"
                onClick={() => onOpenSalesTaskPage('create_task')}
                className="flex-1 bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>مهمة سيلز جديدة</span>
              </button>
            )}
            {isAdmin && onOpenSalesTaskPage && (
              <button
                type="button"
                onClick={() => onOpenSalesTaskPage('manage_finishings')}
                className="flex-1 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 px-3 py-2.5 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                <Settings className="w-4 h-4 text-amber-300" />
                <span>إدارة التشطيبات</span>
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={() => setIsCreating(true)}
                className="flex-1 bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-white px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4 text-blue-400" />
                <span>لوحة جديدة</span>
              </button>
            )}
            {isAdmin && hasExtraBoards && onPurgeExceptClients && (
              <button
                type="button"
                onClick={() => setShowPurgeConfirm(true)}
                className="flex-1 bg-rose-950/60 hover:bg-rose-900/75 border border-rose-500/40 text-rose-300 px-3 py-2.5 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-4 h-4 text-rose-400" />
                <span>حذف اللوحات ما عدا العملاء</span>
              </button>
            )}
          </div>
        )}
        {/* Optional One-Click Import Banner for Pre-existing Local Boards (Admin Only) */}
        <AnimatePresence initial={false}>
          {isAdmin && hasLocalBoardsToImport && (
            <motion.div
              initial={{ opacity: 0, height: 0, marginBottom: 0 }}
              animate={{ opacity: 1, height: 'auto', marginBottom: 24 }}
              exit={{ opacity: 0, height: 0, marginBottom: 0 }}
              transition={{ duration: 0.24, ease: SMOOTH_EASE }}
              className="overflow-hidden"
            >
              <div className="bg-[#262626] border border-blue-500/40 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-blue-500/15 border border-blue-500/30 rounded-xl text-blue-400 flex-shrink-0">
                    <Cloud className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      تم العثور على لوحات مهام محفوظة محلياً
                    </h3>
                    <p className="text-xs text-gray-400 mt-0.5">
                      يمكنك رفعها إلى قاعدة بيانات Firebase الخاصة بحسابك لمزامنتها والاحتفاظ بها.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={onImportLocalBoards}
                    disabled={isImportingLocal}
                    className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-xl text-xs font-medium transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {isImportingLocal ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>استيراد إلى Firebase</span>
                  </button>
                  <button
                    onClick={onDismissLocalImport}
                    className="px-3 py-2 border border-[#444444] hover:bg-[#333333] text-gray-300 rounded-xl text-xs transition-colors"
                  >
                    تجاهل
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Create Board Inline */}
        <AnimatePresence initial={false}>
          {isAdmin && isCreating && (
            <motion.div
              initial={{ opacity: 0, height: 0, marginBottom: 0 }}
              animate={{ opacity: 1, height: 'auto', marginBottom: 32 }}
              exit={{ opacity: 0, height: 0, marginBottom: 0 }}
              transition={{ duration: 0.24, ease: SMOOTH_EASE }}
              className="overflow-hidden"
            >
              <div className="bg-[#262626] rounded-2xl p-4 sm:p-5 border border-[#383838]">
                <div className="flex items-center gap-3">
                  <input
                    ref={inputRef}
                    value={newBoardTitle}
                    onChange={(e) => setNewBoardTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreate();
                      if (e.key === 'Escape') {
                        setIsCreating(false);
                        setNewBoardTitle('');
                      }
                    }}
                    placeholder="أدخل اسم لوحة العمل الجديدة..."
                    className="flex-1 p-3 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                  />
                  <button
                    onClick={handleCreate}
                    disabled={!newBoardTitle.trim()}
                    className="bg-blue-600 hover:bg-blue-500 text-white px-5 py-3 rounded-xl text-sm font-medium transition-colors disabled:opacity-40"
                  >
                    إنشاء
                  </button>
                  <button
                    onClick={() => {
                      setIsCreating(false);
                      setNewBoardTitle('');
                    }}
                    className="p-2.5 hover:bg-[#333333] rounded-xl text-gray-400 hover:text-white transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Boards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <AnimatePresence initial={false}>
            {isAdmin && (
              <motion.div
                layout
                key="system-users-board-card"
                initial={{ opacity: 0, scale: 0.93, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 8 }}
                transition={{ duration: 0.24, ease: SMOOTH_EASE }}
                whileHover={{ y: -4 }}
                onClick={onOpenUsersBoard}
                className="group relative bg-[#262626] hover:bg-[#2C2C2C] rounded-2xl p-5 cursor-pointer transition-colors duration-200 border border-blue-500/40 hover:border-blue-400/80"
              >
                <div className="flex items-center gap-2.5 mb-4">
                  <div className="w-3 h-3 rounded-full flex-shrink-0 bg-blue-500" />
                  <h3 className="text-lg font-bold text-white group-hover:text-blue-300 transition-colors truncate">
                    بورد المستخدمين والأقسام
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/35 flex-shrink-0">
                    <Shield className="w-2.5 h-2.5" />
                    بورد النظام
                  </span>
                </div>

                <div className="flex items-center gap-4 text-xs text-gray-400 border-t border-[#333333] pt-3">
                  <span className="flex items-center gap-1.5 text-gray-300">
                    <Building2 className="w-3.5 h-3.5 text-purple-400" />
                    {departments.length} أقسام
                  </span>
                  <span>·</span>
                  <span className="flex items-center gap-1.5 text-gray-300">
                    <Users className="w-3.5 h-3.5 text-blue-400" />
                    {users.length} مستخدمين
                  </span>
                </div>
              </motion.div>
            )}

            {boards.map((b) => {
              const totalCards =
                boardCardCounts[b.id] ??
                b.columns.reduce((acc, col) => acc + col.cards.length, 0);
              const isClients = isClientsBoard(b);
              const isFixed = Boolean(b.isFixed || isClients);
              return (
                <motion.div
                  layout
                  key={b.id}
                  initial={{ opacity: 0, scale: 0.93, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: 8 }}
                  transition={{ duration: 0.24, ease: SMOOTH_EASE }}
                  whileHover={{ y: -4 }}
                  onClick={() => onSelectBoard(b.id)}
                  className={`group relative bg-[#262626] hover:bg-[#2C2C2C] rounded-2xl p-5 cursor-pointer transition-colors duration-200 border ${
                    isClients
                      ? 'border-amber-500/40 hover:border-amber-400/70'
                      : 'border-[#383838] hover:border-blue-500/50'
                  }`}
                >
                  {isAdmin && !isFixed && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteBoard(b.id);
                      }}
                      className="absolute top-3 left-3 opacity-100 sm:opacity-80 sm:group-hover:opacity-100 p-1.5 bg-[#1C1C1C]/80 hover:bg-rose-500/20 border border-[#383838] hover:border-rose-500/40 text-gray-300 hover:text-rose-400 rounded-lg transition-all"
                      title="حذف اللوحة نهائياً"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}

                  <div className="flex items-center gap-2.5 mb-4">
                    <div
                      className={`w-3 h-3 rounded-full flex-shrink-0 ${
                        isClients ? 'bg-amber-400' : 'bg-blue-500'
                      }`}
                    />
                    <h3
                      className={`text-lg font-bold text-white transition-colors truncate ${
                        isClients ? 'group-hover:text-amber-300' : 'group-hover:text-blue-300'
                      }`}
                    >
                      {b.title}
                    </h3>
                    {isClients && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/35 flex-shrink-0">
                        <Pin className="w-2.5 h-2.5" />
                        بورد ثابت
                      </span>
                    )}
                    {b.visibilityMode === 'restricted' && (
                      <Lock className="w-3.5 h-3.5 text-purple-300 flex-shrink-0" />
                    )}
                  </div>

                  <div className="flex items-center gap-4 text-xs text-gray-400 border-t border-[#333333] pt-3">
                    <span className="flex items-center gap-1.5 text-gray-300">
                      <Layers className={`w-3.5 h-3.5 ${isClients ? 'text-amber-400' : 'text-blue-400'}`} />
                      {b.columns.length} قوائم
                    </span>
                    <span>·</span>
                    <span className="flex items-center gap-1.5 text-gray-300">
                      {isClients ? (
                        <UserCheck className="w-3.5 h-3.5 text-amber-400" />
                      ) : (
                        <CheckSquare className="w-3.5 h-3.5 text-purple-400" />
                      )}
                      {isClients ? `${totalCards} عملاء` : `${totalCards} مهام رئيسية`}
                    </span>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>

        <AnimatePresence>
          {boards.length === 0 && !isCreating && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.24, ease: SMOOTH_EASE }}
              className="text-center py-16 bg-[#262626]/60 border border-dashed border-[#444444] rounded-2xl px-4"
            >
              <BoardIcon className="w-12 h-12 text-gray-500 mx-auto mb-3" />
              <h3 className="text-lg font-bold text-white mb-1">
                {isAdmin ? 'لا توجد لوحات عمل بعد' : 'لا توجد لوحات مهام مصرح بها حالياً'}
              </h3>
              <p className="text-sm text-gray-400 mb-5">
                {isAdmin
                  ? 'أنشئ لوحة جديدة أو ابدأ بلوحة نموذجية جاهزة'
                  : 'تواصل مع المدير لمنحك صلاحية الوصول لأقسام أو لوحات العمل'}
              </p>
              {isAdmin && (
                <div className="flex items-center justify-center gap-3 flex-wrap">
                  <button
                    onClick={() => setIsCreating(true)}
                    className="bg-blue-600 hover:bg-blue-500 text-white px-5 py-2.5 rounded-xl text-sm font-medium transition-colors inline-flex items-center gap-2"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إنشاء لوحة أولى</span>
                  </button>
                  <button
                    onClick={onCreateStarterBoard}
                    className="bg-[#303030] hover:bg-[#3A3A3A] border border-[#444444] text-gray-200 hover:text-white px-5 py-2.5 rounded-xl text-sm font-medium transition-colors inline-flex items-center gap-2"
                  >
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <span>إضافة لوحة نموذجية</span>
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

// ==========================================
// REACT ERROR BOUNDARY FOR FIRESTORE ERRORS
// ==========================================
interface ErrorBoundaryState {
  error: Error | null;
}

class FirebaseErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      let parsedMsg = this.state.error.message;
      try {
        const json = JSON.parse(this.state.error.message);
        if (json?.error) parsedMsg = json.error;
      } catch {
        // use raw message
      }
      return (
        <div className="min-h-screen flex items-center justify-center p-4 text-white">
          <div className="bg-[#262626] border border-rose-500/40 rounded-2xl p-6 max-w-md w-full text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold">حدث خطأ في الاتصال بقاعدة البيانات</h2>
            <p className="text-xs text-gray-300 leading-relaxed break-words" dir="ltr">
              {parsedMsg}
            </p>
            <button
              onClick={() => this.setState({ error: null })}
              className="w-full bg-blue-600 hover:bg-blue-500 text-white py-2.5 rounded-xl text-sm font-medium transition-colors inline-flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>إعادة المحاولة</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ==========================================
// MAIN APP ROOT (FIREBASE AUTH + RBAC + VISIBILITY)
// ==========================================
function TaskFlowApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [session, setSession] = useState<WorkspaceSession | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);

  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [managedUsers, setManagedUsers] = useState<ManagedUserRecord[]>([]);
  const [managedUsersLoaded, setManagedUsersLoaded] = useState(false);
  const [userInvites, setUserInvites] = useState<UserInviteRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  const [firestoreBoards, setFirestoreBoards] = useState<FirestoreBoardRecord[]>([]);
  const [boardsLoaded, setBoardsLoaded] = useState(false);
  const ensuringClientsBoardRef = useRef(false);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [activeBoardCards, setActiveBoardCards] = useState<FirestoreCardRecord[]>([]);
  const [boardCardCounts, setBoardCardCounts] = useState<Record<string, number>>({});
  const [activeCardPath, setActiveCardPath] = useState<string[]>([]);
  const [showUsersBoard, setShowUsersBoard] = useState(false);

  const [currentFontId, setCurrentFontId] = useState<string>(() => getUserFontPreference());
  const [showFontModal, setShowFontModal] = useState(false);
  const [showParentCardModal, setShowParentCardModal] = useState(false);
  const [showMobileBoardsModal, setShowMobileBoardsModal] = useState(false);
  const [showGlobalPurgeConfirm, setShowGlobalPurgeConfirm] = useState(false);
  const [showNotificationsPage, setShowNotificationsPage] = useState(false);
  const [salesTaskPageMode, setSalesTaskPageMode] = useState<'create_task' | 'manage_finishings' | null>(null);
  const [finishingCategories, setFinishingCategories] = useState<FinishingCategoryRecord[]>(
    DEFAULT_FINISHING_CATEGORIES
  );
  const [clientsBoardCards, setClientsBoardCards] = useState<FirestoreCardRecord[]>([]);

  const [hasLocalBoardsToImport, setHasLocalBoardsToImport] = useState(false);
  const [isImportingLocal, setIsImportingLocal] = useState(false);
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  // Enterprise System States (View-As, Permissions Matrix, Task Routing, Dashboard, Web Push, Filter, Sidebar)
  const [viewAsUser, setViewAsUser] = useState<ManagedUserRecord | null>(null);
  const [showEnterpriseSidebar, setShowEnterpriseSidebar] = useState(false);
  const [showPermissionsMatrix, setShowPermissionsMatrix] = useState(false);
  const [showEnterpriseTaskRouting, setShowEnterpriseTaskRouting] = useState(false);
  const [showEnterpriseDashboard, setShowEnterpriseDashboard] = useState(false);
  const [showNotificationSettings, setShowNotificationSettings] = useState(false);
  const [enterpriseFilter, setEnterpriseFilter] = useState<EnterpriseFilterState>(DEFAULT_ENTERPRISE_FILTERS);
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const initialNotifsLoadedRef = useRef(false);

  useEffect(() => {
    document.documentElement.removeAttribute('data-shosha-theme');
    localStorage.removeItem('shosha_theme_mode');
  }, []);

  if (asyncError && !isTransientFirestoreConnectionError(asyncError)) {
    throw asyncError;
  }

  const reportFirestoreError = (err: unknown) => {
    if (isTransientFirestoreConnectionError(err)) {
      return;
    }
    setAsyncError(err instanceof Error ? err : new Error(String(err)));
  };

  const runFirestoreOp = (promise: Promise<unknown>) => {
    void promise.catch((err) => {
      reportFirestoreError(err);
    });
  };

  const sessionReqIdRef = useRef(0);

  const refreshSession = async (user: User | null, forceReload = false) => {
    const reqId = ++sessionReqIdRef.current;
    if (!user) {
      setSession(null);
      setSessionLoading(false);
      setBoardsLoaded(false);
      setFirestoreBoards([]);
      setActiveBoardId(null);
      setActiveBoardCards([]);
      setActiveCardPath([]);
      return;
    }
    setSessionLoading(true);
    try {
      if (forceReload) {
        await user.reload().catch(() => undefined);
      }
      const resolved = await resolveWorkspaceSession(user);
      if (reqId === sessionReqIdRef.current) {
        setSession(resolved);
      }
    } catch (err) {
      if (reqId === sessionReqIdRef.current) {
        reportFirestoreError(err);
      }
    } finally {
      if (reqId === sessionReqIdRef.current) {
        setSessionLoading(false);
      }
    }
  };

  // 0. Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      void refreshSession(user, false);
    });
    return unsub;
  }, []);

  const rawCurrentProfile = session?.profile || null;
  const realIsAdmin = Boolean(session?.isAdmin);
  // Live profile sync from managedUsers so disabling a user or changing their role/matrix takes effect immediately
  const liveSyncedProfile = useMemo(() => {
    if (!rawCurrentProfile) return null;
    const found = managedUsers.find((u) => u.uid === rawCurrentProfile.uid);
    return found || rawCurrentProfile;
  }, [rawCurrentProfile, managedUsers]);

  // Immediate session termination when an account is disabled by Admin
  useEffect(() => {
    if (firebaseUser && liveSyncedProfile && liveSyncedProfile.active === false && !realIsAdmin) {
      void signOutUser();
    }
  }, [firebaseUser, liveSyncedProfile, realIsAdmin]);

  const effectiveProfile = viewAsUser || liveSyncedProfile;
  const isViewAsReadOnly = Boolean(viewAsUser);
  const currentProfile = effectiveProfile;
  const isAdmin = isViewAsReadOnly ? effectiveProfile?.role === 'admin' : realIsAdmin;
  const isActiveMember = Boolean(firebaseUser && liveSyncedProfile && liveSyncedProfile.active);

  // Listen to Service Worker notification clicks to jump directly to the task
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'SHOSHA_OPEN_TASK_FROM_NOTIFICATION') {
        const bId = event.data.boardId as string | undefined;
        const cId = event.data.cardId as string | undefined;
        if (bId) {
          setActiveBoardId(bId);
          setShowUsersBoard(false);
          setShowNotificationsPage(false);
          if (cId) {
            setActiveCardPath([cId]);
          }
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', handler);
    return () => navigator.serviceWorker.removeEventListener('message', handler);
  }, []);

  // 0b. Apply per-user font preference whenever the logged-in user changes
  useEffect(() => {
    const pref = getUserFontPreference(firebaseUser?.uid);
    setCurrentFontId(pref);
    applyFontToDOM(pref);
  }, [firebaseUser?.uid]);

  // 1. Check for pre-existing local boards on mount
  useEffect(() => {
    const migrated = localStorage.getItem('taskflow-migrated-workspace');
    const localSaved = readSavedLocalBoards();
    setHasLocalBoardsToImport(!migrated && localSaved.length > 0);
  }, []);

  // 2. Subscribe to Workspace Metadata (Departments, Notifications, Finishing Categories, Managed Users)
  useEffect(() => {
    if (!firebaseUser || !isActiveMember) return;
    const unsubs: (() => void)[] = [];
    unsubs.push(
      subscribeDepartments(setDepartments, (err) => reportFirestoreError(err)),
      subscribeUserNotifications(
        firebaseUser.uid,
        (notifs) => {
          setNotifications(notifs);
          if (!initialNotifsLoadedRef.current) {
            notifs.forEach((n) => seenNotificationIdsRef.current.add(n.id));
            initialNotifsLoadedRef.current = true;
          } else {
            for (const n of notifs) {
              if (!seenNotificationIdsRef.current.has(n.id)) {
                seenNotificationIdsRef.current.add(n.id);
                if (!n.read) {
                  playNotificationChimeIfEnabled(firebaseUser.uid);
                  void triggerDesktopNotificationViaServiceWorker(firebaseUser.uid, {
                    title: n.title,
                    body: n.message,
                    relatedBoardId: n.relatedBoardId,
                    relatedCardId: n.relatedCardId,
                  });
                }
              }
            }
          }
        },
        (err) => reportFirestoreError(err)
      ),
      subscribeFinishingCategories(realIsAdmin, setFinishingCategories),
      subscribeManagedUsers(
        (usersList) => {
          setManagedUsers(usersList);
          setManagedUsersLoaded(true);
        },
        () => {
          // non-fatal if non-admin before rules deploy
          setManagedUsersLoaded(true);
        }
      )
    );
    if (realIsAdmin) {
      unsubs.push(subscribeUserInvites(setUserInvites, (err) => reportFirestoreError(err)));
    } else {
      setUserInvites([]);
    }
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, isActiveMember, realIsAdmin]);

  // 2b. Subscribe to Clients board cards so SalesTaskPage always has the live clients list with codes
  useEffect(() => {
    if (!firebaseUser || !isActiveMember) return;
    const clientsBoard = firestoreBoards.find((b) => isClientsBoard(b));
    if (!clientsBoard) return;
    const unsub = subscribeBoardCards(
      firebaseUser.uid,
      realIsAdmin,
      clientsBoard.id,
      (cards) => setClientsBoardCards(cards),
      () => undefined
    );
    return unsub;
  }, [firebaseUser, isActiveMember, realIsAdmin, firestoreBoards]);

  // 3. Subscribe to Boards (Admin sees all; users see boards where visibleTo contains uid)
  useEffect(() => {
    if (!firebaseUser || !isActiveMember) return;
    const unsub = subscribeBoards(
      firebaseUser.uid,
      realIsAdmin,
      (records) => {
        setFirestoreBoards(records);
        setBoardsLoaded(true);
      },
      (err) => reportFirestoreError(err)
    );
    return unsub;
  }, [firebaseUser, isActiveMember, realIsAdmin]);

  // 3b. Auto-ensure fixed Clients board ("العملاء"), Sales board ("بورد السيلز"), and Designers board ("بورد المصممين") exist
  useEffect(() => {
    if (!firebaseUser || !isActiveMember || !realIsAdmin || !boardsLoaded || !managedUsersLoaded) return;
    const hasClientsBoard = firestoreBoards.some((b) => isClientsBoard(b));
    const hasSalesBoard = firestoreBoards.some((b) => isSalesBoard(b));
    const hasDesignersBoard = firestoreBoards.some((b) => isDesignersBoard(b));
    if ((hasClientsBoard && hasSalesBoard && hasDesignersBoard) || ensuringClientsBoardRef.current) return;
    ensuringClientsBoardRef.current = true;
    void ensureFixedClientsBoardInFirestore(managedUsers)
      .catch((err) => reportFirestoreError(err))
      .finally(() => {
        ensuringClientsBoardRef.current = false;
      });
  }, [firebaseUser, isActiveMember, realIsAdmin, boardsLoaded, managedUsersLoaded, firestoreBoards, managedUsers]);

  // 4. Fetch board card counts via getCountFromServer for HomeScreen
  useEffect(() => {
    if (!firebaseUser || !isActiveMember || firestoreBoards.length === 0) return;
    let cancelled = false;
    Promise.all(
      firestoreBoards.map(async (b) => {
        const count = await getBoardCardsCount(firebaseUser.uid, realIsAdmin, b.id);
        return [b.id, count] as const;
      })
    )
      .then((entries) => {
        if (!cancelled) {
          setBoardCardCounts(Object.fromEntries(entries));
        }
      })
      .catch(() => {
        // handled if critical
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, isActiveMember, realIsAdmin, firestoreBoards]);

  // 5. Subscribe to Active Board's Cards + check deadlines
  useEffect(() => {
    setActiveBoardCards([]);
    if (!firebaseUser || !isActiveMember || !activeBoardId) {
      return;
    }
    const unsub = subscribeBoardCards(
      firebaseUser.uid,
      realIsAdmin,
      activeBoardId,
      (cards) => {
        setActiveBoardCards(cards);
        setBoardCardCounts((prev) => ({ ...prev, [activeBoardId]: cards.length }));
        void checkDeadlinesAndDispatchAlerts({
          cardsByBoard: { [activeBoardId]: cards },
          adminUids: managedUsers.filter((u) => u.role === 'admin').map((u) => u.uid),
        });
      },
      (err) => reportFirestoreError(err)
    );
    return unsub;
  }, [firebaseUser, isActiveMember, realIsAdmin, activeBoardId, managedUsers]);

  // Combine Firestore board records with active board's live cards, enforce strict visibility & enterprise filters
  const boards: Board[] = useMemo(() => {
    const visibleFirestoreBoards = firestoreBoards.filter((fb) => {
      if (!currentProfile || isAdmin) return true;
      return canUserSeeBoard(
        currentProfile,
        {
          visibilityMode: fb.visibilityMode,
          allowedDepartmentIds: fb.allowedDepartmentIds,
          deniedDepartmentIds: fb.deniedDepartmentIds,
          allowedUserIds: fb.allowedUserIds,
          deniedUserIds: fb.deniedUserIds,
        },
        fb.id
      );
    });

    return visibleFirestoreBoards.map((fb) => {
      const isSelected = fb.id === activeBoardId;
      const visibleColMetas = currentProfile && !isAdmin
        ? fb.columns.filter((c) => canUserSeeColumn(currentProfile, c))
        : fb.columns;

      const cols: Column[] = visibleColMetas.map((c) => {
        const colRecords = isSelected
          ? activeBoardCards
              .filter((r) => r.columnId === c.id)
              .sort((a, b) => a.order - b.order)
          : [];
        const visibleRecords =
          isSelected && currentProfile
            ? filterCardsForStrictVisibility(colRecords, currentProfile, fb.id)
            : colRecords;
        let colCards: Card[] = visibleRecords.map((r) => r.card as Card);

        // Apply Enterprise Search & Filter Bar criteria
        if (isSelected) {
          if (enterpriseFilter.lifecycleStatus && enterpriseFilter.lifecycleStatus !== 'all') {
            colCards = colCards.filter(
              (card) =>
                card.lifecycleStatus === enterpriseFilter.lifecycleStatus ||
                (card.subCards || []).some((s) => s.lifecycleStatus === enterpriseFilter.lifecycleStatus)
            );
          }
          if (enterpriseFilter.priority && enterpriseFilter.priority !== 'all') {
            colCards = colCards.filter(
              (card) =>
                card.priority === enterpriseFilter.priority ||
                (card.subCards || []).some((s) => s.priority === enterpriseFilter.priority)
            );
          }
          if (enterpriseFilter.employeeUid && enterpriseFilter.employeeUid !== 'all') {
            const empUid = enterpriseFilter.employeeUid;
            colCards = colCards.filter(
              (card) =>
                card.assignedDesignerId === empUid ||
                card.createdByUid === empUid ||
                (card.assignments || []).some((a) => a.assigneeUid === empUid) ||
                (card.subCards || []).some(
                  (s) =>
                    s.assignedDesignerId === empUid ||
                    s.createdByUid === empUid ||
                    (s.assignments || []).some((a) => a.assigneeUid === empUid)
                )
            );
          }
          if (enterpriseFilter.departmentId && enterpriseFilter.departmentId !== 'all') {
            const deptUsers = new Set(
              managedUsers
                .filter((u) => u.departmentIds.includes(enterpriseFilter.departmentId))
                .map((u) => u.uid)
            );
            colCards = colCards.filter(
              (card) =>
                (card.assignedDesignerId && deptUsers.has(card.assignedDesignerId)) ||
                (card.assignments || []).some((a) => deptUsers.has(a.assigneeUid)) ||
                (card.subCards || []).some(
                  (s) =>
                    (s.assignedDesignerId && deptUsers.has(s.assignedDesignerId)) ||
                    (s.assignments || []).some((a) => deptUsers.has(a.assigneeUid))
                )
            );
          }
          if (enterpriseFilter.deadlineFilter && enterpriseFilter.deadlineFilter !== 'all') {
            const nowMs = Date.now();
            const checkDue = (d?: string, done?: boolean) => {
              if (!d || done) return false;
              const diff = new Date(d).getTime() - nowMs;
              if (enterpriseFilter.deadlineFilter === 'overdue') return diff < 0;
              if (enterpriseFilter.deadlineFilter === 'upcoming_24h') return diff >= 0 && diff <= 24 * 3600 * 1000;
              return false;
            };
            colCards = colCards.filter(
              (card) =>
                checkDue(card.dueDate, card.completed) ||
                (card.subCards || []).some((s) => checkDue(s.dueDate, s.completed))
            );
          }
        }

        return {
          id: c.id,
          title: c.title,
          departmentId: c.departmentId,
          visibilityMode: c.visibilityMode,
          allowedDepartmentIds: c.allowedDepartmentIds,
          deniedDepartmentIds: c.deniedDepartmentIds,
          allowedUserIds: c.allowedUserIds,
          deniedUserIds: c.deniedUserIds,
          cards: colCards,
        };
      });
      return {
        id: fb.id,
        title: fb.title,
        boardKind: fb.boardKind,
        isFixed: fb.isFixed,
        columns: isSelected ? sortColumnsEmptyLast(cols) : cols,
        visibilityMode: fb.visibilityMode,
        allowedDepartmentIds: fb.allowedDepartmentIds,
        deniedDepartmentIds: fb.deniedDepartmentIds,
        allowedUserIds: fb.allowedUserIds,
        deniedUserIds: fb.deniedUserIds,
        visibleTo: fb.visibleTo,
        createdAt: fb.createdAt,
      };
    });
  }, [
    firestoreBoards,
    activeBoardId,
    activeBoardCards,
    currentProfile,
    isAdmin,
    enterpriseFilter,
    managedUsers,
  ]);

  const activeBoard = boards.find((b) => b.id === activeBoardId);
  const activeFirestoreBoard = firestoreBoards.find((b) => b.id === activeBoardId);

  useEffect(() => {
    if (activeBoard && activeCardPath.length > 0) {
      const currentCardId = activeCardPath[activeCardPath.length - 1];
      const loc = findCardInBoard(activeBoard, currentCardId);
      if (!loc && activeBoardCards.length > 0) {
        setActiveCardPath([]);
      }
    }
  }, [activeBoard, activeCardPath, activeBoardCards.length]);

  const handleImportLocalBoards = async () => {
    const localBoards = readSavedLocalBoards();
    if (localBoards.length === 0) {
      setHasLocalBoardsToImport(false);
      return;
    }
    setIsImportingLocal(true);
    try {
      await importLocalBoardsToFirestore(localBoards, managedUsers);
      localStorage.setItem('taskflow-migrated-workspace', '1');
      setHasLocalBoardsToImport(false);
    } finally {
      setIsImportingLocal(false);
    }
  };

  const handleDismissLocalImport = () => {
    localStorage.setItem('taskflow-migrated-workspace', 'dismissed');
    setHasLocalBoardsToImport(false);
  };

  const handleCreateBoard = async (title: string) => {
    const newId = uuidv4();
    const defaultCols: ColumnMeta[] = [
      { id: uuidv4(), title: 'قائمة المهام', visibilityMode: 'system', allowedDepartmentIds: [], deniedDepartmentIds: [], allowedUserIds: [], deniedUserIds: [] },
      { id: uuidv4(), title: 'قيد التنفيذ', visibilityMode: 'system', allowedDepartmentIds: [], deniedDepartmentIds: [], allowedUserIds: [], deniedUserIds: [] },
      { id: uuidv4(), title: 'مكتمل', visibilityMode: 'system', allowedDepartmentIds: [], deniedDepartmentIds: [], allowedUserIds: [], deniedUserIds: [] },
    ];
    await createBoardInFirestore(newId, title, defaultCols, managedUsers, EMPTY_VISIBILITY);
    setActiveBoardId(newId);
  };

  const handleCreateStarterBoard = async () => {
    const starter = createStarterBoardTemplate();
    await importLocalBoardsToFirestore([starter], managedUsers);
    setActiveBoardId(starter.id);
  };

  const handleDeleteBoard = async (boardId: string) => {
    if (activeBoardId === boardId) {
      setActiveBoardId(null);
      setActiveCardPath([]);
    }
    await deleteBoardFromFirestore(boardId);
  };

  const handleCreateCardWithVisibility = (
    boardId: string,
    columnId: string,
    order: number,
    card: Card
  ) => {
    const fb = firestoreBoards.find((b) => b.id === boardId);
    const boardVis: VisibilityConfig = fb
      ? {
          visibilityMode: fb.visibilityMode,
          allowedDepartmentIds: fb.allowedDepartmentIds,
          deniedDepartmentIds: fb.deniedDepartmentIds,
          allowedUserIds: fb.allowedUserIds,
          deniedUserIds: fb.deniedUserIds,
        }
      : EMPTY_VISIBILITY;
    const colMeta = fb?.columns.find((c) => c.id === columnId);
    const cardVis: VisibilityConfig = {
      visibilityMode: card.visibilityMode || 'system',
      allowedDepartmentIds: card.allowedDepartmentIds || [],
      deniedDepartmentIds: card.deniedDepartmentIds || [],
      allowedUserIds: card.allowedUserIds || [],
      deniedUserIds: card.deniedUserIds || [],
    };
    const visibleTo = computeCardVisibleTo(
      boardVis,
      colMeta,
      cardVis,
      managedUsers,
      firebaseUser?.uid,
      boardId
    );
    runFirestoreOp(createCardInFirestore(boardId, columnId, order, card, visibleTo));
  };

  const handleCreateParentCardSubmit = async (data: ParentCardModalData) => {
    const now = new Date().toISOString();
    const subCards: Card[] = data.subTasks.map((t) => ({
      id: uuidv4(),
      title: t,
      subCards: [],
      checklist: [],
      completed: false,
      createdAt: now,
    }));

    const existingClientsCards =
      activeBoard && isClientsBoard(activeBoard)
        ? activeBoard.columns.flatMap((c) => c.cards)
        : [];
    const includesClients = data.targetBoardIds.includes(FIXED_CLIENTS_BOARD_ID);

    const parentCard: Card = {
      id: uuidv4(),
      title: data.title,
      description: data.description || undefined,
      priority: data.priority,
      ...(includesClients
        ? {
            clientCode: generateNextClientCode(existingClientsCards),
            ...(data.clientPhone ? { clientPhone: data.clientPhone } : {}),
          }
        : {}),
      subCards,
      checklist: [],
      completed: false,
      visibilityMode: data.visibilityMode,
      allowedDepartmentIds: data.allowedDepartmentIds,
      deniedDepartmentIds: [],
      allowedUserIds: data.allowedUserIds,
      deniedUserIds: data.deniedUserIds,
      createdAt: now,
    };

    await createCardWithMultiBoardSync(
      data.targetBoardIds,
      parentCard,
      firestoreBoards,
      managedUsers
    );
  };

  const handleUpdateCardVisibility = async (
    boardId: string,
    cardId: string,
    nextVis: VisibilityConfig,
    columnId: string,
    notifyUsers?: boolean
  ) => {
    const fb = firestoreBoards.find((b) => b.id === boardId);
    const boardVis: VisibilityConfig = fb
      ? {
          visibilityMode: fb.visibilityMode,
          allowedDepartmentIds: fb.allowedDepartmentIds,
          deniedDepartmentIds: fb.deniedDepartmentIds,
          allowedUserIds: fb.allowedUserIds,
          deniedUserIds: fb.deniedUserIds,
        }
      : EMPTY_VISIBILITY;
    const colMeta = fb?.columns.find((c) => c.id === columnId);
    const visibleTo = computeCardVisibleTo(
      boardVis,
      colMeta,
      nextVis,
      managedUsers,
      firebaseUser?.uid,
      boardId
    );
    await updateCardVisibilityInFirestore(boardId, cardId, nextVis, visibleTo);

    if (notifyUsers) {
      const targetUids = visibleTo.filter((uid) => uid !== firebaseUser?.uid);
      await Promise.all(
        targetUids.map((uid) =>
          sendNotificationInFirestore(uid, {
            title: 'تحديث صلاحية كرت عمل',
            message: 'أصبحت تملك صلاحية الوصول لأحد كروت المهام المحددة لك من قبل المدير.',
            type: 'card',
            relatedBoardId: boardId,
            relatedCardId: cardId,
          })
        )
      );
    }
  };

  const handleUpdateBoardVisibility = async (
    boardId: string,
    nextVis: VisibilityConfig,
    notifyUsers?: boolean
  ) => {
    const fb = firestoreBoards.find((b) => b.id === boardId);
    await updateBoardMetaInFirestore(boardId, { visibility: nextVis }, managedUsers, fb);
    if (notifyUsers) {
      const allowed = computeBoardVisibleToSimple(nextVis, managedUsers, firebaseUser?.uid);
      await Promise.all(
        allowed.map((uid) =>
          sendNotificationInFirestore(uid, {
            title: 'تحديث صلاحية لوحة عمل',
            message: `تم تحديث صلاحيات الوصول إلى لوحة "${fb?.title || 'لوحة العمل'}".`,
            type: 'permission',
            relatedBoardId: boardId,
          })
        )
      );
    }
  };

  const computeBoardVisibleToSimple = (
    vis: VisibilityConfig,
    allUsers: ManagedUserRecord[],
    excludeUid?: string
  ) => {
    return allUsers
      .filter((u) => {
        if (!u.active || u.uid === excludeUid) return false;
        if (vis.deniedUserIds.includes(u.uid)) return false;
        if (u.departmentIds.some((d) => vis.deniedDepartmentIds.includes(d))) return false;
        if (vis.visibilityMode === 'restricted') {
          return (
            vis.allowedUserIds.includes(u.uid) ||
            u.departmentIds.some((d) => vis.allowedDepartmentIds.includes(d))
          );
        }
        return true;
      })
      .map((u) => u.uid);
  };

  const handleSignOut = () => {
    void signOutUser();
  };

  const renderContent = () => {
    if (!authReady || sessionLoading) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4 text-white">
          <div className="bg-[#262626] border border-[#3E3E3E] rounded-2xl px-6 py-5 flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
            <span className="text-sm font-medium">جاري التحقق من الحساب والصلاحيات...</span>
          </div>
        </div>
      );
    }

    if (!firebaseUser) {
      return <AuthScreen onSessionUpdated={() => void refreshSession(auth.currentUser, false)} />;
    }

    if (session?.needsEmailVerificationForAdmin) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4 text-white">
          <div className="bg-[#262626] border border-amber-500/40 rounded-2xl p-6 max-w-md w-full text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
              <Shield className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold">مطلوب تأكيد بريد المدير</h2>
            <p className="text-xs text-gray-300 leading-relaxed">
              تم تسجيل الدخول ببريد المدير (<span className="font-mono text-white" dir="ltr">{firebaseUser.email}</span>)، يرجى تأكيد البريد الإلكتروني لتفعيل حساب المدير.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => void refreshSession(auth.currentUser, true)}
                className="w-full bg-amber-600 hover:bg-amber-500 text-white py-2.5 rounded-xl text-sm font-bold transition-colors"
              >
                تحقّقت من البريد — متابعة
              </button>
              <button
                onClick={handleSignOut}
                className="w-full bg-[#303030] hover:bg-[#3A3A3A] border border-[#444444] text-gray-200 py-2.5 rounded-xl text-xs transition-colors flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>العودة لصفحة الدخول</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (!currentProfile || !currentProfile.active) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4 text-white">
          <div className="bg-[#262626] border border-[#3E3E3E] rounded-2xl p-6 max-w-md w-full text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold">
              {currentProfile && !currentProfile.active
                ? 'تم إيقاف الحساب مؤقتاً'
                : 'بانتظار تفعيل الحساب من قِبل المدير'}
            </h2>
            <p className="text-xs text-gray-300 leading-relaxed">
              البريد المسجل: <span className="font-mono text-white" dir="ltr">{firebaseUser.email}</span>
              <br />
              {currentProfile && !currentProfile.active
                ? 'تواصل مع مدير النظام لإعادة تفعيل حسابك.'
                : `يرجى الطلب من المدير (${BOOTSTRAP_ADMIN_EMAIL}) إضافتك في بورد المستخدمين وتحديد قسمك وصلاحياتك.`}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => void refreshSession(auth.currentUser, true)}
                className="flex-1 bg-blue-600 hover:bg-blue-500 text-white py-2.5 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>تحديث الحالة</span>
              </button>
              <button
                onClick={handleSignOut}
                className="flex-1 bg-[#303030] hover:bg-[#3A3A3A] border border-[#444444] text-gray-200 py-2.5 rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (!boardsLoaded) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4 text-white">
          <div className="bg-[#262626] border border-[#3E3E3E] rounded-2xl px-6 py-5 flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
            <span className="text-sm font-medium">جاري تحميل البوردات والأقسام...</span>
          </div>
        </div>
      );
    }

    if (showGlobalPurgeConfirm && isAdmin) {
      return (
        <PurgeBoardsPage
          boards={firestoreBoards}
          initialMode="exceptClients"
          onExecute={async (mode) => {
            if (mode === 'all') {
              await purgeAllWorkspaceBoards(managedUsers);
            } else {
              await purgeAllBoardsExceptClients(managedUsers);
            }
            setActiveBoardId(null);
            setActiveCardPath([]);
          }}
          onBack={() => setShowGlobalPurgeConfirm(false)}
        />
      );
    }

    if (showFontModal) {
      return (
        <FontSelectorModal
          isOpen={true}
          onClose={() => setShowFontModal(false)}
          currentFontId={currentFontId}
          userUid={firebaseUser?.uid}
          onFontChanged={(fontId) => setCurrentFontId(fontId)}
        />
      );
    }

    if (showParentCardModal && isAdmin && firestoreBoards.length > 0) {
      return (
        <ParentCardModal
          isOpen={true}
          onClose={() => setShowParentCardModal(false)}
          currentBoardId={activeBoard?.id}
          boards={firestoreBoards}
          users={managedUsers}
          departments={departments}
          isClients={activeBoard ? isClientsBoard(activeBoard) : false}
          onSubmit={handleCreateParentCardSubmit}
        />
      );
    }

    if (showMobileBoardsModal) {
      return (
        <BoardSwitcherModal
          isOpen={true}
          boards={boards}
          currentBoardId={activeBoard?.id || ''}
          onSelectBoard={(id) => {
            setActiveBoardId(id);
            setActiveCardPath([]);
          }}
          onGoHome={() => {
            setActiveBoardId(null);
            setActiveCardPath([]);
          }}
          onClose={() => setShowMobileBoardsModal(false)}
        />
      );
    }

    if (showNotificationsPage) {
      return (
        <NotificationsPage
          notifications={notifications}
          isAdmin={isAdmin}
          users={managedUsers}
          departments={departments}
          onBack={() => setShowNotificationsPage(false)}
        />
      );
    }

    if (salesTaskPageMode && currentProfile) {
      const salesBoard =
        (activeBoard && !isClientsBoard(activeBoard) && !isDesignersBoard(activeBoard)
          ? activeBoard
          : null) ||
        boards.find((b) => isSalesBoard(b)) ||
        boards.find((b) => !isClientsBoard(b)) ||
        boards[0];
      const targetSalesBoardId = salesBoard?.id || FIXED_SALES_BOARD_ID;
      const targetSalesColId = salesBoard?.columns[0]?.id || 'sales-col-drafts';

      return (
        <SalesTaskPage
          isOpen={true}
          initialMode={salesTaskPageMode}
          onClose={() => setSalesTaskPageMode(null)}
          isAdmin={isAdmin}
          currentUserUid={currentProfile.uid}
          currentUserName={currentProfile.displayName}
          clientsList={clientsBoardCards.map((r) => r.card)}
          finishingCategories={finishingCategories}
          managedUsers={managedUsers}
          departments={departments}
          boards={firestoreBoards}
          onSaveDraft={async (draftCard) => {
            await createCardInFirestore(targetSalesBoardId, targetSalesColId, 0, draftCard, [
              currentProfile.uid,
            ]);
            setActiveBoardId(targetSalesBoardId);
          }}
          onSendToDesigner={async (taskCard, designer) => {
            await dispatchSalesTaskToDesignerInFirestore({
              card: taskCard,
              salesBoardId: targetSalesBoardId,
              designer,
              sender: { uid: currentProfile.uid, displayName: currentProfile.displayName },
              allBoards: firestoreBoards,
            });
            setActiveBoardId(targetSalesBoardId);
          }}
        />
      );
    }

    if (showUsersBoard && realIsAdmin && liveSyncedProfile) {
      return (
        <UsersManagementPage
          currentAdminUid={liveSyncedProfile.uid}
          departments={departments}
          users={managedUsers}
          invites={userInvites}
          boards={firestoreBoards}
          onSyncVisibility={async (nextUsers: ManagedUserRecord[], targetBoards?: FirestoreBoardRecord[]) => {
            await syncWorkspaceVisibility(nextUsers, targetBoards ?? firestoreBoards);
          }}
          onBack={() => setShowUsersBoard(false)}
          onOpenPermissionsMatrix={() => setShowPermissionsMatrix(true)}
          onViewAsUser={(u) => {
            setViewAsUser(u);
            setShowUsersBoard(false);
          }}
        />
      );
    }

    const activeBoardPerm = activeBoard ? getUserBoardPermission(currentProfile, activeBoard.id) : 'none';
    const activePermissions: UserPermissions = isViewAsReadOnly
      ? { canCreateCards: false, canEditCards: false, canMoveCards: false, canDeleteCards: false }
      : isAdmin
      ? currentProfile.permissions
      : activeBoardPerm === 'view' || (activeBoard && activeBoardPerm === 'none')
      ? { canCreateCards: false, canEditCards: false, canMoveCards: false, canDeleteCards: false }
      : {
          ...currentProfile.permissions,
          canCreateCards:
            currentProfile.permissions.canCreateCards &&
            canUserCreateTask(currentProfile, activeBoard?.id),
        };

    // If a card is open in the dedicated page:
    if (activeBoard && activeCardPath.length > 0) {
      const currentCardId = activeCardPath[activeCardPath.length - 1];
      const loc = findCardInBoard(activeBoard, currentCardId);

      if (loc) {
        const allColumnsList = activeBoard.columns.map((c) => ({ id: c.id, title: c.title }));
        const rootCard = loc.path[0];
        const isRootCard = loc.card.id === rootCard.id;
        const boardVis: VisibilityConfig = activeFirestoreBoard
          ? {
              visibilityMode: activeFirestoreBoard.visibilityMode,
              allowedDepartmentIds: activeFirestoreBoard.allowedDepartmentIds,
              deniedDepartmentIds: activeFirestoreBoard.deniedDepartmentIds,
              allowedUserIds: activeFirestoreBoard.allowedUserIds,
              deniedUserIds: activeFirestoreBoard.deniedUserIds,
            }
          : EMPTY_VISIBILITY;
        const colMeta = activeFirestoreBoard?.columns.find((c) => c.id === loc.columnId);

        const persistRootUpdate = (updates: Partial<Card>) => {
          if (rootCard.syncId) {
            runFirestoreOp(
              updateCardAndSyncSiblingsInFirestore(
                activeBoard.id,
                rootCard.id,
                updates,
                rootCard,
                firestoreBoards
              )
            );
          } else {
            runFirestoreOp(updateCardInFirestore(activeBoard.id, rootCard.id, updates));
          }
        };

        return (
          <TaskDetailsPage
            card={loc.card}
            boardId={activeBoard.id}
            boardTitle={activeBoard.title}
            isClients={isClientsBoard(activeBoard)}
            columnTitle={loc.columnTitle}
            path={loc.path}
            onUpdateCard={(updates) => {
              if (isRootCard) {
                persistRootUpdate(updates);
              } else {
                const updatedRoot = updateCardInCards([rootCard], loc.card.id, updates)[0];
                persistRootUpdate({ subCards: updatedRoot.subCards || [] });
              }
            }}
            onAddSubCard={(parentId, title) => {
              const newSub: Card = {
                id: uuidv4(),
                title,
                subCards: [],
                checklist: [],
                completed: false,
                createdAt: new Date().toISOString(),
              };
              const updatedRoot = addSubCardToCards([rootCard], parentId, newSub)[0];
              persistRootUpdate({ subCards: updatedRoot.subCards || [] });
            }}
            onDeleteCard={() => {
              if (isRootCard) {
                runFirestoreOp(deleteCardFromFirestore(activeBoard.id, rootCard.id));
              } else {
                const updatedRoot = deleteCardFromCards([rootCard], loc.card.id)[0];
                persistRootUpdate({ subCards: updatedRoot.subCards || [] });
              }
              setActiveCardPath((prev) => prev.slice(0, -1));
            }}
            onOpenCard={(cardId) => {
              const targetLoc = findCardInBoard(activeBoard, cardId);
              if (targetLoc) {
                setActiveCardPath(targetLoc.path.map((c) => c.id));
              } else {
                setActiveCardPath((prev) => [...prev, cardId]);
              }
            }}
            onBack={() => {
              setActiveCardPath((prev) => prev.slice(0, -1));
            }}
            allColumns={allColumnsList}
            onMoveToColumn={(targetColumnId) => {
              if (targetColumnId === loc.columnId) return;
              const targetCol = activeBoard.columns.find((c) => c.id === targetColumnId);
              const nextOrder = targetCol ? targetCol.cards.length : 0;
              runFirestoreOp(
                updateCardsOrderInFirestore(activeBoard.id, [
                  { cardId: rootCard.id, columnId: targetColumnId, order: nextOrder },
                ])
              );
            }}
            isAdmin={isAdmin}
            permissions={activePermissions}
            currentProfile={currentProfile}
            departments={departments}
            users={managedUsers}
            notifications={notifications}
            boardVisibility={boardVis}
            columnMeta={colMeta}
            allBoards={firestoreBoards}
            onSyncCardToBoards={async (desiredBoardIds) => {
              await syncCardToBoards(
                rootCard,
                activeBoard.id,
                desiredBoardIds,
                firestoreBoards,
                managedUsers
              );
            }}
            onDispatchDraftToDesigner={async (designer) => {
              await dispatchSalesTaskToDesignerInFirestore({
                card: rootCard,
                salesBoardId: activeBoard.id,
                designer,
                sender: { uid: currentProfile.uid, displayName: currentProfile.displayName },
                allBoards: firestoreBoards,
              });
            }}
            onSubmitDesignerDesign={async (submission) => {
              await submitDesignerDesignInFirestore({
                boardId: activeBoard.id,
                cardId: rootCard.id,
                currentCard: rootCard,
                submission,
                allBoards: firestoreBoards,
              });
            }}
            onOpenNotifications={() => setShowNotificationsPage(true)}
            onUpdateCardVisibility={(nextVis, notify) =>
              runFirestoreOp(
                handleUpdateCardVisibility(activeBoard.id, rootCard.id, nextVis, loc.columnId, notify)
              )
            }
            onSignOut={handleSignOut}
          />
        );
      }
    }

    // If a board is selected:
    if (activeBoard) {
      return (
        <BoardView
          board={activeBoard}
          boards={boards}
          onRenameBoard={(boardId, title) => {
            runFirestoreOp(updateBoardMetaInFirestore(boardId, { title }));
          }}
          onUpdateColumns={(boardId, columns) => {
            const fb = firestoreBoards.find((b) => b.id === boardId);
            runFirestoreOp(updateBoardMetaInFirestore(boardId, { columns }, managedUsers, fb));
          }}
          onUpdateBoardVisibility={(boardId, vis, notify) => {
            runFirestoreOp(handleUpdateBoardVisibility(boardId, vis, notify));
          }}
          onUpdateCardVisibility={(boardId, cardId, vis, colId, notify) => {
            runFirestoreOp(handleUpdateCardVisibility(boardId, cardId, vis, colId, notify));
          }}
          onCreateCard={handleCreateCardWithVisibility}
          onUpdateCard={(boardId, cardId, updates) => {
            const existingLoc = findCardInBoard(activeBoard, cardId);
            const targetCard = existingLoc?.card;
            if (targetCard?.syncId) {
              runFirestoreOp(
                updateCardAndSyncSiblingsInFirestore(
                  boardId,
                  cardId,
                  updates,
                  targetCard,
                  firestoreBoards
                )
              );
            } else {
              runFirestoreOp(updateCardInFirestore(boardId, cardId, updates));
            }
          }}
          onDeleteCard={(boardId, cardId) => {
            runFirestoreOp(deleteCardFromFirestore(boardId, cardId));
          }}
          onReorderCards={(boardId, items) => {
            runFirestoreOp(updateCardsOrderInFirestore(boardId, items));
          }}
          onMoveCardAcrossBoards={(sourceBoardId, targetBoardId, targetColumnId, card) => {
            const targetFb = firestoreBoards.find((b) => b.id === targetBoardId);
            const targetBoardVis: VisibilityConfig = targetFb
              ? {
                  visibilityMode: targetFb.visibilityMode,
                  allowedDepartmentIds: targetFb.allowedDepartmentIds,
                  deniedDepartmentIds: targetFb.deniedDepartmentIds,
                  allowedUserIds: targetFb.allowedUserIds,
                  deniedUserIds: targetFb.deniedUserIds,
                }
              : EMPTY_VISIBILITY;
            const targetCol = targetFb?.columns.find((c) => c.id === targetColumnId);
            const cardVis: VisibilityConfig = {
              visibilityMode: card.visibilityMode || 'system',
              allowedDepartmentIds: card.allowedDepartmentIds || [],
              deniedDepartmentIds: card.deniedDepartmentIds || [],
              allowedUserIds: card.allowedUserIds || [],
              deniedUserIds: card.deniedUserIds || [],
            };
            const visibleTo = computeCardVisibleTo(
              targetBoardVis,
              targetCol,
              cardVis,
              managedUsers,
              firebaseUser.uid,
              targetBoardId
            );
            runFirestoreOp(
              moveCardAcrossBoardsInFirestore(
                sourceBoardId,
                targetBoardId,
                targetColumnId,
                999,
                card,
                visibleTo
              )
            );
          }}
          onSelectBoard={(id) => {
            setActiveBoardId(id);
            setActiveCardPath([]);
          }}
          onOpenCardPage={(cardId) => {
            setActiveCardPath([cardId]);
          }}
          onBack={() => {
            setActiveBoardId(null);
            setActiveCardPath([]);
          }}
          isAdmin={isAdmin}
          permissions={activePermissions}
          currentProfile={currentProfile}
          departments={departments}
          users={managedUsers}
          notifications={notifications}
          onOpenUsersBoard={() => setShowUsersBoard(true)}
          onOpenFontSelector={() => setShowFontModal(true)}
          onOpenParentCardModal={() => setShowParentCardModal(true)}
          onOpenSalesTaskPage={(mode) => setSalesTaskPageMode(mode)}
          onOpenEnterpriseSidebar={() => setShowEnterpriseSidebar(true)}
          enterpriseFilters={enterpriseFilter}
          onSignOut={handleSignOut}
        />
      );
    }

    // Home Screen
    return (
      <HomeScreen
        boards={boards}
        boardCardCounts={boardCardCounts}
        hasLocalBoardsToImport={hasLocalBoardsToImport}
        isImportingLocal={isImportingLocal}
        onImportLocalBoards={() => runFirestoreOp(handleImportLocalBoards())}
        onDismissLocalImport={handleDismissLocalImport}
        onCreateStarterBoard={() => runFirestoreOp(handleCreateStarterBoard())}
        onSelectBoard={(id) => {
          setActiveBoardId(id);
          setActiveCardPath([]);
        }}
        onCreateBoard={(title) => runFirestoreOp(handleCreateBoard(title))}
        onDeleteBoard={(id) => runFirestoreOp(handleDeleteBoard(id))}
        isAdmin={isAdmin}
        currentProfile={currentProfile}
        departments={departments}
        users={managedUsers}
        notifications={notifications}
        onOpenUsersBoard={() => setShowUsersBoard(true)}
        onOpenFontSelector={() => setShowFontModal(true)}
        onOpenParentCardModal={() => setShowParentCardModal(true)}
        onOpenSalesTaskPage={(mode) => setSalesTaskPageMode(mode)}
        onOpenEnterpriseSidebar={() => setShowEnterpriseSidebar(true)}
        enterpriseFilters={enterpriseFilter}
        onPurgeExceptClients={async () => {
          await purgeAllBoardsExceptClients(managedUsers);
          setActiveBoardId(null);
          setActiveCardPath([]);
        }}
        onSignOut={handleSignOut}
      />
    );
  };

  const activeTaskLoc =
    activeBoard && activeCardPath.length > 0
      ? findCardInBoard(activeBoard, activeCardPath[activeCardPath.length - 1])
      : null;

  const viewKey = !authReady || sessionLoading
    ? 'auth-loading'
    : !firebaseUser
    ? 'auth-login'
    : !isActiveMember
    ? 'auth-pending'
    : !boardsLoaded
    ? 'loading'
    : showGlobalPurgeConfirm
    ? 'page-purge'
    : showFontModal
    ? 'page-font'
    : showParentCardModal
    ? 'page-parent-card'
    : salesTaskPageMode
    ? `page-sales-task-${salesTaskPageMode}`
    : showMobileBoardsModal
    ? 'page-board-switcher'
    : showNotificationsPage
    ? 'page-notifications'
    : showUsersBoard
    ? 'page-users'
    : activeTaskLoc
    ? `task-${activeTaskLoc.card.id}`
    : activeBoard
    ? `board-${activeBoard.id}`
    : 'home';

  const currentNavView: 'home' | 'board' | 'task' | 'users' = showUsersBoard
    ? 'users'
    : activeTaskLoc
    ? 'task'
    : activeBoard
    ? 'board'
    : 'home';

  return (
    <>
      <div className="fixed inset-0 z-0 pointer-events-none uiverse-dot-pattern-bg" />
      <div className="relative z-10 min-h-screen flex flex-col">
        {/* Read-only View-As User Banner for Admin */}
        {viewAsUser && (
          <ViewAsUserBanner
            targetUser={viewAsUser}
            departments={departments}
            onExitViewAs={() => setViewAsUser(null)}
          />
        )}

        {/* Enterprise Global Command & Search/Filter Sidebar Drawer */}
        {firebaseUser && isActiveMember && boardsLoaded && currentProfile && (
          <EnterpriseSearchFilterBar
            isOpen={showEnterpriseSidebar}
            onClose={() => setShowEnterpriseSidebar(false)}
            filters={enterpriseFilter}
            onChangeFilters={setEnterpriseFilter}
            departments={departments}
            users={managedUsers}
            isAdmin={realIsAdmin}
            canRouteTask={!isViewAsReadOnly && canUserCreateTask(currentProfile, activeBoard?.id)}
            onOpenRouteTaskModal={() => setShowEnterpriseTaskRouting(true)}
            onOpenPermissionsMatrix={() => setShowPermissionsMatrix(true)}
            onOpenEnterpriseDashboard={() => setShowEnterpriseDashboard(true)}
            onOpenNotificationSettings={() => setShowNotificationSettings(true)}
          />
        )}

        <div className="flex-1">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={viewKey}
              initial={{ opacity: 0, y: 10, scale: 0.992 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.992 }}
              transition={{ duration: 0.24, ease: SMOOTH_EASE }}
            >
              {renderContent()}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Force Password Change Modal on First Login */}
        {firebaseUser && isActiveMember && liveSyncedProfile && liveSyncedProfile.mustChangePassword && (
          <ForcePasswordChangeModal
            user={liveSyncedProfile}
            onPasswordChanged={() => {
              void refreshSession(auth.currentUser, true);
            }}
            onSignOut={handleSignOut}
          />
        )}

        {/* Enterprise Modals: Permissions Matrix, Task Routing, Web Push Settings, Admin Dashboard */}
        {firebaseUser && isActiveMember && liveSyncedProfile && (
          <>
            {showPermissionsMatrix && (
              <PermissionsMatrixModal
                onClose={() => setShowPermissionsMatrix(false)}
                users={managedUsers}
                boards={firestoreBoards}
                departments={departments}
                allCardsByBoard={
                  activeBoardId ? { [activeBoardId]: activeBoardCards } : {}
                }
                onSelectViewAsUser={(u) => setViewAsUser(u)}
                onSyncVisibility={async () => {
                  await syncWorkspaceVisibility(managedUsers, firestoreBoards);
                }}
              />
            )}

            {showEnterpriseTaskRouting && (
              <EnterpriseTaskRoutingModal
                onClose={() => setShowEnterpriseTaskRouting(false)}
                actor={currentProfile || liveSyncedProfile}
                sourceBoardId={activeBoard?.id || firestoreBoards[0]?.id || 'board-sales-fixed'}
                users={managedUsers}
                departments={departments}
                boards={firestoreBoards}
                allCardsByBoard={
                  activeBoardId ? { [activeBoardId]: activeBoardCards } : {}
                }
                onRoutedSuccess={() => {
                  // Real-time Firestore listener updates cards automatically
                }}
              />
            )}

            {showNotificationSettings && (
              <NotificationSettingsAndWebPushModal
                onClose={() => setShowNotificationSettings(false)}
                user={liveSyncedProfile}
              />
            )}

            {realIsAdmin && showEnterpriseDashboard && (
              <AdminEnterpriseDashboardModal
                onClose={() => setShowEnterpriseDashboard(false)}
                actor={liveSyncedProfile}
                users={managedUsers}
                departments={departments}
                boards={firestoreBoards}
                allCardsByBoard={
                  activeBoardId ? { [activeBoardId]: activeBoardCards } : {}
                }
              />
            )}
          </>
        )}

        {firebaseUser && isActiveMember && boardsLoaded && (
          <>
            {/* Vertical Center-Left Floating Icon Dock with Hover-Only Popovers */}
            <aside
              aria-label="أدوات التحكم السريعة"
              className="fixed left-3 sm:left-4 top-1/2 -translate-y-1/2 z-[65] hidden md:flex flex-col items-center gap-2.5 p-2 rounded-2xl bg-[#1E1E1E]/95 backdrop-blur-md border border-[#383838] shadow-2xl"
            >
              {/* 1. بورد المستخدمين والأقسام */}
              {isAdmin && (
                <div className="relative group">
                  <button
                    type="button"
                    onClick={() => {
                      setShowFontModal(false);
                      setShowParentCardModal(false);
                      setShowMobileBoardsModal(false);
                      setShowGlobalPurgeConfirm(false);
                      setShowNotificationsPage(false);
                      setShowUsersBoard((prev) => !prev);
                    }}
                    aria-label="بورد المستخدمين والأقسام"
                    className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-150 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      showUsersBoard
                        ? 'bg-blue-600 text-white border-blue-400 shadow-lg shadow-blue-600/25'
                        : 'bg-[#2A2A2A] hover:bg-blue-600/20 text-blue-400 hover:text-blue-300 border-[#3E3E3E] hover:border-blue-500/50'
                    }`}
                  >
                    <Users className="w-5 h-5" />
                  </button>
                  {/* Hover-Only Popover */}
                  <div
                    role="tooltip"
                    className="invisible pointer-events-none opacity-0 -translate-x-2 scale-95 group-hover:visible group-hover:opacity-100 group-hover:translate-x-0 group-hover:scale-100 transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] absolute left-full ml-3 top-1/2 -translate-y-1/2 z-[75] bg-[#222222] border border-[#444444] rounded-xl px-3.5 py-2.5 shadow-2xl whitespace-nowrap text-right"
                  >
                    <span className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 rotate-45 bg-[#222222] border-l border-b border-[#444444]" />
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-blue-400" />
                      <span>بورد المستخدمين والأقسام</span>
                    </div>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                      عرض المستخدمين وإدارة الصلاحيات والبوردات الخاصة بهم
                    </p>
                  </div>
                </div>
              )}

              {/* 2. إضافة كارت أب */}
              {isAdmin && firestoreBoards.length > 0 && (
                <div className="relative group">
                  <button
                    type="button"
                    onClick={() => {
                      setShowUsersBoard(false);
                      setShowFontModal(false);
                      setShowMobileBoardsModal(false);
                      setShowGlobalPurgeConfirm(false);
                      setShowNotificationsPage(false);
                      setShowParentCardModal((prev) => !prev);
                    }}
                    aria-label="إضافة كارت أب"
                    className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-150 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                      showParentCardModal
                        ? 'bg-emerald-600 text-white border-emerald-400 shadow-lg shadow-emerald-600/25'
                        : 'bg-[#2A2A2A] hover:bg-emerald-600/20 text-emerald-400 hover:text-emerald-300 border-[#3E3E3E] hover:border-emerald-500/50'
                    }`}
                  >
                    <FolderTree className="w-5 h-5" />
                  </button>
                  {/* Hover-Only Popover */}
                  <div
                    role="tooltip"
                    className="invisible pointer-events-none opacity-0 -translate-x-2 scale-95 group-hover:visible group-hover:opacity-100 group-hover:translate-x-0 group-hover:scale-100 transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] absolute left-full ml-3 top-1/2 -translate-y-1/2 z-[75] bg-[#222222] border border-[#444444] rounded-xl px-3.5 py-2.5 shadow-2xl whitespace-nowrap text-right"
                  >
                    <span className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 rotate-45 bg-[#222222] border-l border-b border-[#444444]" />
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <FolderTree className="w-3.5 h-3.5 text-emerald-400" />
                      <span>إضافة كارت أب</span>
                    </div>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                      إنشاء كارت رئيسي بمهام فرعية وتحديده للبوردات والمستخدمين
                    </p>
                  </div>
                </div>
              )}

              {/* 3. تغيير خط الموقع */}
              <div className="relative group">
                <button
                  type="button"
                  onClick={() => {
                    setShowUsersBoard(false);
                    setShowParentCardModal(false);
                    setShowMobileBoardsModal(false);
                    setShowGlobalPurgeConfirm(false);
                    setShowNotificationsPage(false);
                    setShowFontModal((prev) => !prev);
                  }}
                  aria-label="تغيير خط الموقع"
                  className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-150 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                    showFontModal
                      ? 'bg-amber-600 text-white border-amber-400 shadow-lg shadow-amber-600/25'
                      : 'bg-[#2A2A2A] hover:bg-amber-600/20 text-amber-400 hover:text-amber-300 border-[#3E3E3E] hover:border-amber-500/50'
                  }`}
                >
                  <Type className="w-5 h-5" />
                </button>
                {/* Hover-Only Popover */}
                <div
                  role="tooltip"
                  className="invisible pointer-events-none opacity-0 -translate-x-2 scale-95 group-hover:visible group-hover:opacity-100 group-hover:translate-x-0 group-hover:scale-100 transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] absolute left-full ml-3 top-1/2 -translate-y-1/2 z-[75] bg-[#222222] border border-[#444444] rounded-xl px-3.5 py-2.5 shadow-2xl whitespace-nowrap text-right"
                >
                  <span className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 rotate-45 bg-[#222222] border-l border-b border-[#444444]" />
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Type className="w-3.5 h-3.5 text-amber-400" />
                    <span>تغيير خط الموقع</span>
                  </div>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    تغيير خط الواجهة لحسابك الخاص فقط
                  </p>
                </div>
              </div>

              {/* 4. حذف كل اللوحات ما عدا العملاء */}
              {isAdmin && (
                <>
                  <div className="w-6 h-px bg-[#383838] my-0.5" />
                  <div className="relative group">
                    <button
                      type="button"
                      onClick={() => {
                        setShowUsersBoard(false);
                        setShowParentCardModal(false);
                        setShowFontModal(false);
                        setShowMobileBoardsModal(false);
                        setShowNotificationsPage(false);
                        setShowGlobalPurgeConfirm((prev) => !prev);
                      }}
                      aria-label="حذف كل اللوحات ما عدا العملاء"
                      className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-150 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                        showGlobalPurgeConfirm
                          ? 'bg-rose-600 text-white border-rose-400 shadow-lg shadow-rose-600/25'
                          : 'bg-[#2A2A2A] hover:bg-rose-600/20 text-rose-400 hover:text-rose-300 border-[#3E3E3E] hover:border-rose-500/50'
                      }`}
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                    {/* Hover-Only Popover */}
                    <div
                      role="tooltip"
                      className="invisible pointer-events-none opacity-0 -translate-x-2 scale-95 group-hover:visible group-hover:opacity-100 group-hover:translate-x-0 group-hover:scale-100 transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] absolute left-full ml-3 top-1/2 -translate-y-1/2 z-[75] bg-[#222222] border border-[#444444] rounded-xl px-3.5 py-2.5 shadow-2xl whitespace-nowrap text-right"
                    >
                      <span className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 rotate-45 bg-[#222222] border-l border-b border-[#444444]" />
                      <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                        <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                        <span>حذف كل اللوحات ما عدا العملاء</span>
                      </div>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        حذف كافة اللوحات الإضافية والإبقاء على لوحة العملاء فقط
                      </p>
                    </div>
                  </div>
                </>
              )}
            </aside>

            <MobileBottomNav
              currentView={currentNavView}
              onNavigateHome={() => {
                setShowUsersBoard(false);
                setShowMobileBoardsModal(false);
                setShowFontModal(false);
                setShowParentCardModal(false);
                setShowGlobalPurgeConfirm(false);
                setShowNotificationsPage(false);
                setActiveBoardId(null);
                setActiveCardPath([]);
              }}
              onOpenBoardsSwitcher={() => {
                setShowUsersBoard(false);
                setShowFontModal(false);
                setShowParentCardModal(false);
                setShowGlobalPurgeConfirm(false);
                setShowNotificationsPage(false);
                setShowMobileBoardsModal(true);
              }}
              onOpenAddParentCard={
                isAdmin && firestoreBoards.length > 0
                  ? () => {
                      setShowUsersBoard(false);
                      setShowFontModal(false);
                      setShowMobileBoardsModal(false);
                      setShowGlobalPurgeConfirm(false);
                      setShowNotificationsPage(false);
                      setShowParentCardModal(true);
                    }
                  : undefined
              }
              onOpenFontSelector={() => {
                setShowUsersBoard(false);
                setShowParentCardModal(false);
                setShowMobileBoardsModal(false);
                setShowGlobalPurgeConfirm(false);
                setShowNotificationsPage(false);
                setShowFontModal(true);
              }}
              onOpenUsersBoard={
                isAdmin
                  ? () => {
                      setShowMobileBoardsModal(false);
                      setShowFontModal(false);
                      setShowParentCardModal(false);
                      setShowGlobalPurgeConfirm(false);
                      setShowNotificationsPage(false);
                      setShowUsersBoard((prev) => !prev);
                    }
                  : undefined
              }
              onBackFromTask={
                activeTaskLoc
                  ? () => setActiveCardPath((prev) => prev.slice(0, -1))
                  : undefined
              }
              onSignOut={handleSignOut}
              isAdmin={isAdmin}
              activeBoardTitle={activeBoard?.title}
            />
          </>
        )}
      </div>
    </>
  );
}

export default function App() {
  return (
    <FirebaseErrorBoundary>
      <TaskFlowApp />
    </FirebaseErrorBoundary>
  );
}
