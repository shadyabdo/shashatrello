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
  LogOut,
  LogIn,
  Cloud,
  AlertTriangle,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { v4 as uuidv4 } from 'uuid';
import confetti from 'canvas-confetti';
import {
  auth,
  signInWithGoogle,
  signOutUser,
  upsertPrivateUserProfile,
  subscribeUserBoards,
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
  type FirestoreBoardRecord,
  type FirestoreCardRecord,
} from './firebase';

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

// Settings modal for configuring Image options & optional ImgBB API key (Tuned for #1F1F1F)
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
    }, 600);
  };

  const handleClear = () => {
    setStoredImgbbApiKey('');
    setKey('');
    setSavedSuccess(true);
    setTimeout(() => {
      onClose();
    }, 600);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.22, ease: SMOOTH_EASE }}
            className="bg-[#262626] border border-[#3E3E3E] rounded-2xl p-6 w-[440px] max-w-[92vw] text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-blue-400" />
                إعدادات رفع وحفظ الصور
              </h3>
              <button
                onClick={onClose}
                className="p-1 hover:bg-[#333333] rounded-lg text-gray-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#1C1C1C] border border-emerald-500/30 rounded-xl p-3.5 mb-4 text-xs text-gray-300 space-y-1.5">
              <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                <Check className="w-4 h-4" />
                <span>الحفظ المباشر الذكي مفعل تلقائياً</span>
              </div>
              <p className="text-gray-400 leading-relaxed">
                يمكنك رفع الصور من جهازك، سحبها وإفلاتها مباشرة، أو لصقها عبر (Ctrl+V) بدون الحاجة لأي مفاتيح أو إعدادات خارجية.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  مفتاح ImgBB السحابي (اختياري فقط)
                </label>
                <p className="text-xs text-gray-400 mb-2 leading-relaxed">
                  إذا أردت رفع الصور إلى سحابة ImgBB الخارجية بدلاً من الحفظ المدمج، ضع المفتاح هنا. يمكنك تركه فارغاً.
                </p>
                <input
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="اتركه فارغاً للاعتماد على الرفع المباشر الفوري..."
                  dir="ltr"
                  className="w-full p-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-xs focus:outline-none focus:border-blue-500 font-mono text-white placeholder-gray-500"
                />
              </div>
            </div>

            <AnimatePresence>
              {savedSuccess && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="mt-3 text-xs text-emerald-400 font-medium flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>تم حفظ الإعدادات بنجاح!</span>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex gap-2.5 mt-5">
              <button
                onClick={handleSave}
                className="flex-1 bg-blue-600 hover:bg-blue-500 text-white py-2.5 rounded-xl font-medium text-sm transition-colors"
              >
                حفظ
              </button>
              {key && (
                <button
                  onClick={handleClear}
                  className="px-3 py-2.5 border border-rose-500/40 text-rose-300 hover:bg-rose-500/15 rounded-xl text-xs font-medium transition-colors"
                  title="مسح المفتاح والاعتماد على الرفع المباشر"
                >
                  مسح المفتاح
                </button>
              )}
              <button
                onClick={onClose}
                className="px-4 py-2.5 border border-[#444444] rounded-xl text-gray-300 hover:bg-[#333333] text-sm transition-colors"
              >
                إغلاق
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// Data Types
export interface Card {
  id: string;
  title: string;
  description?: string;
  imageUrl?: string;
  dueDate?: string;
  priority?: 'low' | 'medium' | 'high';
  checklist?: { id: string; text: string; done: boolean }[];
  subCards?: Card[]; // Recursive nested cards! Supports cards inside cards inside cards
  completed?: boolean;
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
  cards: Card[];
}

export interface Board {
  id: string;
  title: string;
  columns: Column[];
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

// Smooth Board Switcher Popup Modal (بدون ظل)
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
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="bg-[#262626] border border-[#3E3E3E] rounded-2xl p-5 sm:p-6 w-[440px] max-w-[94vw] text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400">
                  <ArrowLeftRight className="w-4 h-4" />
                </div>
                <span>التنقل بين البوردات</span>
              </h3>
              <button
                onClick={onClose}
                className="p-1.5 hover:bg-[#333333] rounded-xl text-gray-400 hover:text-white transition-colors"
                title="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-gray-400 mb-3.5">
              اختر البورد المستهدف للانتقال إليه مباشرة
            </p>

            <div className="space-y-2 max-h-[55vh] overflow-y-auto scrollbar-thin pl-1">
              {boards.map((b) => {
                const isCurrent = b.id === currentBoardId;
                const totalCards = b.columns.reduce((acc, col) => acc + col.cards.length, 0);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      onSelectBoard(b.id);
                      onClose();
                    }}
                    className={`w-full text-right p-3.5 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                      isCurrent
                        ? 'bg-blue-600/15 border-blue-500/50 text-white'
                        : 'bg-[#1F1F1F] hover:bg-[#303030] border-[#383838] hover:border-[#555555] text-gray-200'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                          isCurrent ? 'bg-blue-400' : 'bg-gray-500'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-sm truncate">{b.title}</div>
                        <div className="text-[11px] text-gray-400 flex items-center gap-2 mt-0.5">
                          <span>{b.columns.length} قوائم</span>
                          <span>·</span>
                          <span>{totalCards} مهام</span>
                        </div>
                      </div>
                    </div>

                    {isCurrent ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-blue-500/20 text-blue-300 border border-blue-500/40 flex-shrink-0">
                        <Check className="w-3 h-3" />
                        الحالي
                      </span>
                    ) : (
                      <ArrowLeft className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2.5 mt-5 pt-4 border-t border-[#363636]">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoHome();
                }}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 bg-[#303030] hover:bg-[#3A3A3A] border border-[#444444] rounded-xl text-xs font-medium text-gray-200 hover:text-white transition-colors"
              >
                <Home className="w-3.5 h-3.5" />
                <span>عرض كل البوردات</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 border border-[#444444] rounded-xl text-xs text-gray-300 hover:bg-[#333333] transition-colors"
              >
                إغلاق
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// Move Card Modal (بدون ظل)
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
    }
  }, [selectedBoardId, boards, currentBoardId, currentColumnId, selectedColumnId]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.22, ease: SMOOTH_EASE }}
            className="bg-[#262626] border border-[#3E3E3E] rounded-2xl p-6 w-96 max-w-[92vw] text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Layers className="w-5 h-5 text-blue-400" />
                نقل المهمة
              </h3>
              <button
                onClick={onClose}
                className="p-1 hover:bg-[#333333] rounded-lg text-gray-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-gray-300 mb-4 truncate">نقل: «{card.title}»</p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-gray-400 mb-1.5">
                  اختر اللوحة
                </label>
                <select
                  value={selectedBoardId}
                  onChange={(e) => {
                    setSelectedBoardId(e.target.value);
                    setSelectedColumnId('');
                  }}
                  className="w-full p-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
                >
                  {boards.map((b) => (
                    <option key={b.id} value={b.id} className="bg-[#262626]">
                      {b.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-gray-400 mb-1.5">
                  اختر القائمة
                </label>
                <select
                  value={selectedColumnId}
                  onChange={(e) => setSelectedColumnId(e.target.value)}
                  className="w-full p-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
                >
                  {availableColumns.map((c) => (
                    <option key={c.id} value={c.id} className="bg-[#262626]">
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-2.5 mt-6">
              <button
                onClick={() => {
                  if (selectedColumnId) {
                    onMove(selectedBoardId, selectedColumnId);
                  }
                }}
                disabled={!selectedColumnId}
                className="flex-1 bg-blue-600 hover:bg-blue-500 text-white py-2.5 rounded-xl font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                نقل
              </button>
              <button
                onClick={onClose}
                className="px-4 py-2.5 border border-[#444444] rounded-xl text-gray-300 hover:bg-[#333333] transition-colors"
              >
                إلغاء
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// Sortable Sub-Card Item for TaskDetailsPage
function SortableSubCardItem({
  sub,
  onToggleComplete,
  onOpenCard,
  onDeleteSubCard,
}: {
  sub: Card;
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
        <div className="group flex items-center gap-3 p-3.5 bg-[#333333] hover:bg-[#3B3B3B] border border-[#444444] rounded-xl transition-colors">
          <button
            type="button"
            {...attributes}
            {...listeners}
            className="p-1 text-gray-400 hover:text-white cursor-grab active:cursor-grabbing flex-shrink-0"
            title="سحب لإعادة الترتيب"
          >
            <GripVertical className="w-4 h-4" />
          </button>

          {/* Checkbox to toggle done */}
          <input
            type="checkbox"
            checked={!!sub.completed}
            onChange={onToggleComplete}
            className="w-4 h-4 accent-emerald-500 cursor-pointer rounded flex-shrink-0"
          />

          {/* Title and metadata */}
          <div
            onClick={onOpenCard}
            className="flex-1 min-w-0 cursor-pointer"
          >
            <p
              className={`text-sm font-semibold transition-colors group-hover:text-blue-300 ${
                sub.completed ? 'line-through text-gray-400' : 'text-white'
              }`}
            >
              {sub.title}
            </p>

            <div className="mt-1 flex items-center gap-2 flex-wrap text-xs text-gray-300">
              {sub.priority && (
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${PRIORITY_META[sub.priority].className}`}
                >
                  {PRIORITY_META[sub.priority].label}
                </span>
              )}
              {nestedStats.total > 0 && (
                <span className="inline-flex items-center gap-1 text-[10px] text-blue-300 bg-blue-500/20 px-1.5 py-0.5 rounded border border-blue-500/30">
                  <Layers className="w-2.5 h-2.5" />
                  {nestedStats.total} كروت بالداخل
                </span>
              )}
              {sub.checklist && sub.checklist.length > 0 && (
                <span className="inline-flex items-center gap-1 text-[10px] text-purple-300 bg-purple-500/20 px-1.5 py-0.5 rounded border border-purple-500/30">
                  <CheckSquare className="w-2.5 h-2.5" />
                  {sub.checklist.filter((i) => i.done).length}/{sub.checklist.length}
                </span>
              )}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={onOpenCard}
              className="px-2.5 py-1.5 bg-[#262626] hover:bg-blue-600 text-gray-200 hover:text-white rounded-lg text-xs font-medium flex items-center gap-1 transition-colors border border-[#444444]"
              title="فتح صفحة هذا الكارت الفرعي"
            >
              <span>فتح</span>
              <ArrowLeft className="w-3 h-3 rtl:rotate-0" />
            </button>

            <button
              onClick={onDeleteSubCard}
              className="p-1.5 hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 rounded-lg transition-colors"
              title="حذف الكارت الفرعي"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

// ==========================================
// DEDICATED FULL PAGE FOR TASK DETAILS
// (صفحة مخصصة للمهمة بدلاً من popup بألوان #1F1F1F)
// ==========================================
function TaskDetailsPage({
  card,
  boardTitle,
  columnTitle,
  path,
  onUpdateCard,
  onAddSubCard,
  onDeleteCard,
  onOpenCard,
  onBack,
  allColumns,
  onMoveToColumn,
}: {
  card: Card;
  boardTitle: string;
  columnTitle: string;
  path: Card[];
  onUpdateCard: (updates: Partial<Card>) => void;
  onAddSubCard: (parentCardId: string, title: string) => void;
  onDeleteCard: () => void;
  onOpenCard: (cardId: string) => void;
  onBack: () => void;
  allColumns: { id: string; title: string }[];
  onMoveToColumn: (targetColumnId: string) => void;
}) {
  const [editTitle, setEditTitle] = useState(card.title);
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

  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const subCardSensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6,
      },
    })
  );

  useEffect(() => {
    setEditTitle(card.title);
    setEditDesc(card.description || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [card.id]);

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
    if (imageUrlInput.trim()) {
      onUpdateCard({ imageUrl: imageUrlInput.trim() });
      setImageUrlInput('');
      setShowImageUrlBox(false);
    }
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

  return (
    <div
      className={`min-h-screen bg-transparent text-white flex flex-col relative transition-colors ${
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
      {/* Visual drag-over banner */}
      <AnimatePresence>
        {isPageDragOver && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm border-4 border-dashed border-blue-400 flex flex-col items-center justify-center pointer-events-none p-4"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              transition={{ duration: 0.2, ease: SMOOTH_EASE }}
              className="bg-[#262626] border border-[#555555] px-8 py-6 rounded-2xl flex flex-col items-center gap-3 text-white text-center max-w-md"
            >
              <ImagePlus className="w-12 h-12 text-blue-400 animate-bounce" />
              <h3 className="text-lg font-bold">أفلت الصورة هنا لتعيينها كغلاف لهذه المهمة</h3>
              <p className="text-xs text-gray-400">سيتم ضغط الصورة وحفظها فورياً بجودة عالية</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Bar with Breadcrumbs & Actions */}
      <header className="sticky top-0 z-40 bg-[#252525] border-b border-[#363636] px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
        {/* Left: Back button & Breadcrumb path */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium text-gray-200 hover:text-white bg-[#303030] hover:bg-[#3A3A3A] border border-[#444444] transition-colors flex-shrink-0"
            title="الرجوع للوحة أو الكارت الأب"
          >
            <ArrowRight className="w-4 h-4 rtl:rotate-0" />
            <span className="hidden sm:inline">رجوع</span>
          </button>

          <nav className="flex items-center gap-1.5 text-xs sm:text-sm text-gray-400 overflow-x-auto scrollbar-thin py-1">
            <span className="text-gray-400 hidden sm:inline">{boardTitle}</span>
            <span className="text-gray-500 hidden sm:inline">/</span>
            <span className="text-gray-300 font-medium">{columnTitle}</span>

            {path.map((item) => {
              const isCurrent = item.id === card.id;
              return (
                <div key={item.id} className="flex items-center gap-1.5 flex-shrink-0">
                  <span className="text-gray-500">/</span>
                  {isCurrent ? (
                    <span className="font-semibold text-blue-400 max-w-[150px] sm:max-w-[200px] truncate">
                      {item.title}
                    </span>
                  ) : (
                    <button
                      onClick={() => onOpenCard(item.id)}
                      className="hover:text-white text-gray-300 transition-colors max-w-[120px] truncate"
                    >
                      {item.title}
                    </button>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Right: Quick State Actions */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleToggleComplete}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium transition-all ${
              card.completed
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
                : 'bg-[#303030] text-gray-200 hover:text-white border border-[#444444] hover:bg-[#3A3A3A]'
            }`}
          >
            <Check className={`w-4 h-4 ${card.completed ? 'text-emerald-400' : 'text-gray-400'}`} />
            <span>{card.completed ? 'مكتملة بنجاح' : 'تعيين كمكتملة'}</span>
          </button>

          <button
            onClick={onDeleteCard}
            className="p-2 rounded-xl text-rose-400 hover:text-rose-300 hover:bg-rose-500/15 border border-rose-500/30 transition-colors"
            title="حذف المهمة"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Page Workspace */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-8 items-start">
          {/* Main Content Area */}
          <div className="space-y-6">
            {/* Cover Image Area */}
            <AnimatePresence mode="wait" initial={false}>
              {card.imageUrl ? (
                <motion.div
                  key="cover-image"
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.22, ease: SMOOTH_EASE }}
                  className="relative rounded-2xl overflow-hidden bg-[#262626] border border-[#3A3A3A] group max-h-80"
                >
                  <img
                    src={card.imageUrl}
                    alt={card.title}
                    className="w-full h-64 sm:h-80 object-cover"
                  />
                  <div className="absolute top-3 left-3 flex items-center gap-2">
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-black/75 hover:bg-black text-white text-xs font-medium rounded-xl backdrop-blur-sm transition-colors border border-white/10"
                      title="تغيير الصورة"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-blue-400" />
                      <span>تغيير</span>
                    </button>
                    <button
                      onClick={() => onUpdateCard({ imageUrl: undefined })}
                      className="p-1.5 bg-black/75 hover:bg-rose-600 text-white rounded-xl backdrop-blur-sm transition-colors border border-white/10"
                      title="إزالة الصورة"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="cover-empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  onClick={() => fileInputRef.current?.click()}
                  className="group border border-dashed border-[#444444] hover:border-blue-500/70 bg-[#262626]/70 hover:bg-[#262626] rounded-2xl p-6 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-2"
                >
                  <div className="p-3 bg-[#333333] group-hover:bg-blue-600/20 text-gray-400 group-hover:text-blue-400 rounded-xl transition-colors">
                    <ImagePlus className="w-6 h-6" />
                  </div>
                  <div className="text-sm font-semibold text-gray-200 group-hover:text-white">
                    إضافة صورة غلاف للمهمة
                  </div>
                  <p className="text-xs text-gray-400">
                    انقر للاختيار من جهازك، أو اسحب الصورة هنا، أو الصقها بالحافظة (Ctrl+V)
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Title Section */}
            <div className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6">
              <div className="flex items-center gap-2 mb-2 text-xs font-semibold text-gray-400">
                <span className="px-2 py-0.5 rounded-md bg-[#333333] border border-[#444444] text-gray-200">
                  {columnTitle}
                </span>
                {path.length > 1 && (
                  <span className="text-blue-400 flex items-center gap-1 font-medium">
                    <FolderTree className="w-3.5 h-3.5" />
                    كارت فرعي مستوى {path.length}
                  </span>
                )}
                {card.completed && (
                  <span className="text-emerald-400 flex items-center gap-1 mr-auto font-medium">
                    <Sparkles className="w-3.5 h-3.5" />
                    مكتمل
                  </span>
                )}
              </div>

              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={!!card.completed}
                  onChange={handleToggleComplete}
                  className="mt-2 w-5 h-5 accent-emerald-500 cursor-pointer rounded"
                />
                <div className="flex-1">
                  <input
                    ref={titleInputRef}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onBlur={saveTitle}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        saveTitle();
                        titleInputRef.current?.blur();
                      }
                    }}
                    placeholder="عنوان المهمة..."
                    className={`w-full text-xl sm:text-2xl font-bold bg-transparent text-white border-b border-transparent focus:border-blue-500 focus:outline-none transition-colors py-1 ${
                      card.completed ? 'line-through text-gray-400' : ''
                    }`}
                  />
                </div>
              </div>
            </div>

            {/* Description Section */}
            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-400" />
                  الوصف
                </h3>
                {!descEditing && (
                  <button
                    onClick={() => setDescEditing(true)}
                    className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 font-medium"
                  >
                    <Edit3 className="w-3 h-3" />
                    تعديل
                  </button>
                )}
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {descEditing ? (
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
                      rows={4}
                      placeholder="أضف وصفاً تفصيلياً لهذه المهمة..."
                      autoFocus
                      className="w-full p-3 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-gray-100 placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 leading-relaxed"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        onClick={saveDesc}
                        className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-xl text-sm font-medium transition-colors"
                      >
                        حفظ الوصف
                      </button>
                      <button
                        onClick={() => {
                          setEditDesc(card.description || '');
                          setDescEditing(false);
                        }}
                        className="px-3 py-2 text-sm text-gray-400 hover:text-white transition-colors"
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
                    onClick={() => setDescEditing(true)}
                    className={`min-h-[70px] p-4 rounded-xl text-sm leading-relaxed cursor-pointer transition-colors ${
                      card.description
                        ? 'bg-[#1C1C1C] text-gray-200 hover:bg-[#222222] border border-[#333333] whitespace-pre-wrap'
                        : 'bg-[#1C1C1C]/60 text-gray-400 hover:bg-[#202020] hover:text-gray-300 border border-dashed border-[#444444]'
                    }`}
                  >
                    {card.description || 'انقر هنا لإضافة تفاصيل ووصف لهذه المهمة...'}
                  </motion.div>
                )}
              </AnimatePresence>
            </section>

            {/* ======================================================== */}
            {/* SUB-CARDS SECTION (كروت داخل كروت داخل كروت) */}
            {/* ======================================================== */}
            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-blue-500/20 rounded-lg text-blue-400 border border-blue-500/30">
                    <Layers className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">
                      الكروت والمهام الفرعية
                    </h3>
                    <p className="text-xs text-gray-400">
                      يمكنك إنشاء كروت فرعية متداخلة لأي عمق والتنقل بداخلها
                    </p>
                  </div>
                </div>

                {subStats.total > 0 && (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/40 font-mono">
                    {subStats.completed}/{subStats.total} مكتمل ({subStats.progress}%)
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

              {/* Add Sub-Card Input Form */}
              <form onSubmit={handleAddSubCard} className="flex gap-2">
                <input
                  value={newSubCardTitle}
                  onChange={(e) => setNewSubCardTitle(e.target.value)}
                  placeholder="أدخل عنوان كارت فرعي جديد ثم اضغط Enter..."
                  className="flex-1 p-3 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  disabled={!newSubCardTitle.trim()}
                  className="px-4 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 flex-shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة كارت</span>
                </button>
              </form>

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
            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-purple-400" />
                  قائمة التحقق
                  {checklist.length > 0 && (
                    <span className="text-xs font-normal text-gray-400 font-mono">
                      ({doneCheckCount}/{checklist.length})
                    </span>
                  )}
                </h3>

                {checklist.length > 0 && (
                  <span className="text-xs font-medium text-purple-300 font-mono">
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
                      <div className="group flex items-center gap-2.5 p-2 rounded-xl hover:bg-[#303030] transition-colors">
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={() => toggleCheckItem(item.id)}
                          className="w-4 h-4 accent-purple-600 cursor-pointer rounded flex-shrink-0"
                        />
                        <span
                          onClick={() => toggleCheckItem(item.id)}
                          className={`flex-1 text-sm cursor-pointer leading-relaxed ${
                            item.done ? 'line-through text-gray-400' : 'text-gray-200'
                          }`}
                        >
                          {item.text}
                        </span>
                        <button
                          onClick={() => removeCheckItem(item.id)}
                          className="opacity-0 group-hover:opacity-100 p-1 hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 rounded-lg transition-all"
                          title="حذف"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>

              {/* Add checklist item */}
              <form onSubmit={handleAddCheckItem} className="flex gap-2">
                <input
                  value={newCheckItem}
                  onChange={(e) => setNewCheckItem(e.target.value)}
                  placeholder="أضف عنصراً جديداً إلى قائمة التحقق..."
                  className="flex-1 p-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:border-purple-500"
                />
                <button
                  type="submit"
                  disabled={!newCheckItem.trim()}
                  className="p-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl transition-colors disabled:opacity-40"
                  title="إضافة"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>
            </section>
          </div>

          {/* Sidebar / Properties Panel */}
          <aside className="space-y-5">
            {/* Column & Status Card */}
            <div className="bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                القائمة الحالية
              </h4>
              <select
                value={allColumns.find((c) => c.title === columnTitle)?.id || ''}
                onChange={(e) => onMoveToColumn(e.target.value)}
                className="w-full p-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
              >
                {allColumns.map((col) => (
                  <option key={col.id} value={col.id} className="bg-[#262626]">
                    {col.title}
                  </option>
                ))}
              </select>
            </div>

            {/* Priority Selector */}
            <div className="bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                الأولوية
              </h4>
              <div className="grid grid-cols-3 gap-2">
                {(['low', 'medium', 'high'] as const).map((p) => {
                  const active = card.priority === p;
                  return (
                    <button
                      key={p}
                      onClick={() => onUpdateCard({ priority: active ? undefined : p })}
                      className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl text-xs font-medium border transition-all ${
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

            {/* Due Date */}
            <div className="bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                تاريخ الاستحقاق
              </h4>
              <input
                type="date"
                value={card.dueDate ? card.dueDate.slice(0, 10) : ''}
                onChange={(e) =>
                  onUpdateCard({
                    dueDate: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                  })
                }
                dir="ltr"
                className="w-full p-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
              />

              <div className="flex gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    const today = new Date().toISOString();
                    onUpdateCard({ dueDate: today });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#333333] hover:bg-[#3D3D3D] text-xs text-gray-200 border border-[#444444]"
                >
                  اليوم
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tomorrow = new Date(Date.now() + 86400000).toISOString();
                    onUpdateCard({ dueDate: tomorrow });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#333333] hover:bg-[#3D3D3D] text-xs text-gray-200 border border-[#444444]"
                >
                  غداً
                </button>
                {card.dueDate && (
                  <button
                    type="button"
                    onClick={() => onUpdateCard({ dueDate: undefined })}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-xs text-rose-300 border border-rose-500/30"
                  >
                    إزالة
                  </button>
                )}
              </div>
            </div>

            {/* Image / Cover Options */}
            <div className="bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                  صورة الغلاف
                </h4>
                {card.imageUrl && (
                  <button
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
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="w-full flex items-center justify-center gap-2 p-2.5 bg-[#1C1C1C] hover:bg-[#333333] border border-[#444444] rounded-xl text-sm text-white transition-colors disabled:opacity-50"
              >
                {isUploading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                ) : (
                  <ImagePlus className="w-4 h-4 text-emerald-400" />
                )}
                <span>رفع صورة من الجهاز</span>
              </button>

              <button
                type="button"
                onClick={() => setShowPresetCovers(!showPresetCovers)}
                className="w-full flex items-center justify-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 py-1"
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
                className="w-full flex items-center justify-center gap-1.5 text-xs text-gray-400 hover:text-white py-1"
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
                        className="w-full p-2 bg-[#1C1C1C] border border-[#444444] rounded-lg text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                      />
                      <button
                        onClick={handleSaveImageUrl}
                        disabled={!imageUrlInput.trim()}
                        className="w-full py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-40"
                      >
                        تعيين الصورة
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="text-[11px] text-gray-400 bg-[#1C1C1C] p-2.5 rounded-xl border border-[#333333] space-y-1">
                <div className="flex items-center gap-1.5 text-emerald-400 font-medium">
                  <Check className="w-3 h-3" />
                  <span>يدعم اللصق المباشر (Ctrl+V)</span>
                </div>
                <p className="text-gray-400">
                  يمكنك أيضاً سحب وإفلات أي صورة في أي مكان داخل الصفحة لتعيينها مباشرة.
                </p>
              </div>

              {uploadError && (
                <p className="text-xs text-rose-400 leading-relaxed">{uploadError}</p>
              )}
            </div>

            {/* Metadata Info */}
            <div className="bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-2 text-xs text-gray-400">
              <div className="flex items-center justify-between">
                <span>تاريخ الإنشاء</span>
                <span className="font-mono text-gray-200">
                  {new Date(card.createdAt).toLocaleDateString('ar', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>الكروت الفرعية بالداخل</span>
                <span className="font-mono text-blue-400 font-semibold">{subStats.total}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>حالة المهمة</span>
                <span className={card.completed ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                  {card.completed ? 'مكتملة' : 'قيد العمل'}
                </span>
              </div>
            </div>
          </aside>
        </div>
      </main>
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
}) {
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [quickSubTitle, setQuickSubTitle] = useState('');
  const [showQuickAddSub, setShowQuickAddSub] = useState(false);
  const [isFileDragOver, setIsFileDragOver] = useState(false);

  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const cardFileInputRef = useRef<HTMLInputElement>(null);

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
            className={`board-card p-3.5 group relative cursor-pointer select-none ${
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

            {/* Cover Image */}
            <AnimatePresence initial={false}>
              {card.imageUrl && (
                <motion.div
                  initial={{ opacity: 0, height: 0, marginBottom: 0 }}
                  animate={{ opacity: 1, height: 'auto', marginBottom: 10 }}
                  exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                  transition={{ duration: 0.22, ease: SMOOTH_EASE }}
                  className="relative rounded-lg overflow-hidden bg-black/40"
                >
                  <img
                    src={card.imageUrl}
                    alt={card.title}
                    className="w-full max-h-36 object-cover rounded-lg"
                    loading="lazy"
                  />
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateCard(card.id, columnId, { imageUrl: undefined });
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute top-1 left-1 p-1 bg-black/70 hover:bg-rose-600 rounded-full transition-colors text-white"
                    title="إزالة الصورة"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex items-start gap-2">
              <GripVertical className="w-4 h-4 text-gray-500 mt-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />

              {/* Quick Checkbox */}
              <input
                type="checkbox"
                checked={!!card.completed}
                onChange={(e) => {
                  e.stopPropagation();
                  onUpdateCard(card.id, columnId, { completed: !card.completed });
                }}
                onPointerDown={(e) => e.stopPropagation()}
                className="mt-0.5 w-4 h-4 accent-emerald-500 cursor-pointer rounded flex-shrink-0"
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

                {/* Badges / Metadata Strip */}
                <div className="mt-2 flex items-center gap-1.5 flex-wrap">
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
              </div>

              {/* Quick Action Buttons on Hover */}
              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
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
                  onPointerDown={(e) => e.stopPropagation()}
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
                            onClick={() => onOpenDetails(sub.id)}
                            className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-[#3D3D3D] cursor-pointer text-xs group/nested"
                          >
                            <input
                              type="checkbox"
                              checked={!!sub.completed}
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
        <img
          src={card.imageUrl}
          alt={card.title}
          className="w-full max-h-36 object-cover rounded-lg mb-2"
        />
      )}
      <p className="text-sm font-semibold text-white">{card.title}</p>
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
}: {
  column: Column;
  onAddCard: (columnId: string, title: string) => void;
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
}) {
  const [isAdding, setIsAdding] = useState(false);
  const [newCardTitle, setNewCardTitle] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editColumnTitle, setEditColumnTitle] = useState(column.title);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const columnTitleInputRef = useRef<HTMLInputElement>(null);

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
      onAddCard(column.id, newCardTitle.trim());
      setNewCardTitle('');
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
          {...colAttributes}
          {...colListeners}
          className="p-3.5 pb-2.5 flex items-center justify-between gap-2 border-b border-[#363636] cursor-grab active:cursor-grabbing select-none"
        >
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <GripVertical className="w-4 h-4 text-gray-500 group-hover/col:text-gray-300 transition-colors flex-shrink-0" />
            {isEditingTitle ? (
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
              <h3
                onClick={() => setIsEditingTitle(true)}
                onPointerDown={(e) => e.stopPropagation()}
                className="font-bold text-sm text-white cursor-pointer hover:text-blue-300 px-1 -mx-1 rounded transition-colors truncate"
                title="انقر لتعديل اسم القائمة"
              >
                {column.title}
              </h3>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <span className="text-xs text-gray-300 bg-[#333333] border border-[#444444] px-2.5 py-0.5 rounded-full font-mono font-medium">
              {column.cards.length}
            </span>
            <button
              type="button"
              onClick={() => onDeleteColumn(column.id)}
              onPointerDown={(e) => e.stopPropagation()}
              className="opacity-0 group-hover/col:opacity-100 p-1 hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 rounded-lg transition-all"
              title="حذف القائمة"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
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
                لا توجد مهام في هذه القائمة
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Add Card Footer */}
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
                        handleAddCard();
                      }
                      if (e.key === 'Escape') {
                        setIsAdding(false);
                        setNewCardTitle('');
                      }
                    }}
                    placeholder="أدخل عنوان المهمة..."
                    rows={2}
                    className="w-full p-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 leading-relaxed resize-none"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleAddCard}
                      className="bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors"
                    >
                      إضافة المهمة
                    </button>
                    <button
                      onClick={() => {
                        setIsAdding(false);
                        setNewCardTitle('');
                      }}
                      className="p-1.5 hover:bg-[#333333] rounded-xl text-gray-400 hover:text-white transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.button
                key="add-card-btn"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
                onClick={() => setIsAdding(true)}
                className="w-full flex items-center gap-2 p-2 text-xs font-medium text-gray-300 hover:text-white hover:bg-[#333333] rounded-xl transition-colors"
              >
                <Plus className="w-4 h-4 text-blue-400" />
                <span>إضافة مهمة جديدة</span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}

// ==========================================
// KANBAN BOARD VIEW (صفحة القسم)
// ==========================================
function BoardView({
  board,
  boards,
  user,
  onSignOut,
  onRenameBoard,
  onUpdateColumns,
  onCreateCard,
  onUpdateCard,
  onDeleteCard,
  onReorderCards,
  onMoveCardAcrossBoards,
  onSelectBoard,
  onOpenCardPage,
  onBack,
}: {
  board: Board;
  boards: Board[];
  user: User;
  onSignOut: () => void;
  onRenameBoard: (boardId: string, title: string) => void;
  onUpdateColumns: (boardId: string, columns: { id: string; title: string }[]) => void;
  onCreateCard: (boardId: string, columnId: string, order: number, card: Card) => void;
  onUpdateCard: (boardId: string, cardId: string, updates: Partial<Card>) => void;
  onDeleteCard: (boardId: string, cardId: string) => void;
  onReorderCards: (boardId: string, items: { cardId: string; columnId: string; order: number }[]) => void;
  onMoveCardAcrossBoards: (sourceBoardId: string, targetBoardId: string, targetColumnId: string, card: Card) => void;
  onSelectBoard: (boardId: string) => void;
  onOpenCardPage: (cardId: string) => void;
  onBack: () => void;
}) {
  const [activeCard, setActiveCard] = useState<Card | null>(null);
  const [activeColumn, setActiveColumn] = useState<Column | null>(null);
  const [dragColumns, setDragColumns] = useState<Column[] | null>(null);
  const [isAddingColumn, setIsAddingColumn] = useState(false);
  const [newColumnTitle, setNewColumnTitle] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitle, setEditTitle] = useState(board.title);
  const [showImgbbSettings, setShowImgbbSettings] = useState(false);
  const [showBoardSwitcher, setShowBoardSwitcher] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const visibleColumns = dragColumns ?? board.columns;

  useEffect(() => {
    setEditTitle(board.title);
  }, [board.id, board.title]);

  useEffect(() => {
    setDragColumns(null);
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
    const { active } = event;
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

    // Check if dropping over a column drop zone (local state only during drag)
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

    // Check if dropping over another card in different column (local state only during drag)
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

    const prevColOrder = board.columns.map((c) => c.id).join('|');
    const nextColOrder = finalCols.map((c) => c.id).join('|');
    if (prevColOrder !== nextColOrder) {
      onUpdateColumns(
        board.id,
        finalCols.map((c) => ({ id: c.id, title: c.title }))
      );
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

    // Column reordering
    if (activeType === 'column') {
      if (activeId !== overId) {
        const oldIndex = currentCols.findIndex((c) => c.id === activeId);
        const newIndex = currentCols.findIndex((c) => c.id === overId);
        if (oldIndex !== -1 && newIndex !== -1) {
          const reordered = sortColumnsEmptyLast(arrayMove(currentCols, oldIndex, newIndex));
          onUpdateColumns(
            board.id,
            reordered.map((c) => ({ id: c.id, title: c.title }))
          );
        }
      }
      return;
    }

    // Card reordering within same column + ensure empty columns appear at the end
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

  const handleAddCard = (columnId: string, title: string) => {
    const col = board.columns.find((c) => c.id === columnId);
    const nextOrder = col ? col.cards.length : 0;
    const newCard: Card = {
      id: uuidv4(),
      title,
      subCards: [],
      checklist: [],
      completed: false,
      createdAt: new Date().toISOString(),
    };
    onCreateCard(board.id, columnId, nextOrder, newCard);

    // If this column was previously empty, reorder columns so empty ones stay at the end
    if (col && col.cards.length === 0) {
      const simulated = board.columns.map((c) =>
        c.id === columnId ? { ...c, cards: [newCard] } : c
      );
      const sorted = sortColumnsEmptyLast(simulated);
      const prevIds = board.columns.map((c) => c.id).join('|');
      const nextIds = sorted.map((c) => c.id).join('|');
      if (prevIds !== nextIds) {
        onUpdateColumns(
          board.id,
          sorted.map((c) => ({ id: c.id, title: c.title }))
        );
      }
    }
  };

  const handleDeleteCard = (cardId: string, columnId: string) => {
    onDeleteCard(board.id, cardId);
    const col = board.columns.find((c) => c.id === columnId);
    if (col && col.cards.length <= 1) {
      const simulated = board.columns.map((c) =>
        c.id === columnId ? { ...c, cards: [] } : c
      );
      const sorted = sortColumnsEmptyLast(simulated);
      const prevIds = board.columns.map((c) => c.id).join('|');
      const nextIds = sorted.map((c) => c.id).join('|');
      if (prevIds !== nextIds) {
        onUpdateColumns(
          board.id,
          sorted.map((c) => ({ id: c.id, title: c.title }))
        );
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
      col.id === columnId ? { id: col.id, title: updates.title ?? col.title } : { id: col.id, title: col.title }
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
      if (prevIds !== nextIds) {
        onUpdateColumns(
          board.id,
          sorted.map((c) => ({ id: c.id, title: c.title }))
        );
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
        cards: [],
      };
      const sorted = sortColumnsEmptyLast([...board.columns, newColumn]);
      onUpdateColumns(
        board.id,
        sorted.map((c) => ({ id: c.id, title: c.title }))
      );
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
    const remaining = board.columns
      .filter((c) => c.id !== columnId)
      .map((c) => ({ id: c.id, title: c.title }));
    onUpdateColumns(board.id, remaining);
  };

  const handleSaveTitle = () => {
    if (editTitle.trim() && editTitle.trim() !== board.title) {
      onRenameBoard(board.id, editTitle.trim());
    }
    setIsEditingTitle(false);
  };

  return (
    <div className="h-screen flex flex-col trello-board-bg overflow-hidden text-white">
      {/* Top Header */}
      <div className="bg-[#242424] border-b border-[#333333] px-5 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="flex items-center gap-2 p-2 rounded-xl text-gray-300 hover:text-white bg-[#303030] hover:bg-[#383838] border border-[#444444] transition-colors flex-shrink-0"
            title="العودة للصفحة الرئيسية"
          >
            <Home className="w-4 h-4" />
          </button>

          {isEditingTitle ? (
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
            <h1
              className="text-white text-lg font-bold cursor-pointer hover:text-blue-300 px-2 py-1 rounded-lg transition-colors truncate"
              onClick={() => setIsEditingTitle(true)}
              title="انقر لتعديل اسم اللوحة"
            >
              {board.title}
            </h1>
          )}
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={() => setShowBoardSwitcher(true)}
            className="flex items-center gap-2 text-xs sm:text-sm text-gray-200 hover:text-white bg-[#303030] hover:bg-[#383838] border border-[#444444] px-3.5 py-1.5 rounded-xl transition-colors"
            title="التنقل بين البوردات"
          >
            <ArrowLeftRight className="w-4 h-4 text-blue-400" />
            <span className="hidden sm:inline">التنقل بين البوردات</span>
          </button>

          <button
            onClick={() => setShowImgbbSettings(true)}
            className="flex items-center gap-2 text-xs sm:text-sm text-gray-200 hover:text-white bg-[#303030] hover:bg-[#383838] border border-[#444444] px-3.5 py-1.5 rounded-xl transition-colors"
            title="إعدادات رفع الصور"
          >
            <ImagePlus className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">إعدادات الصور</span>
          </button>

          <button
            onClick={onSignOut}
            className="flex items-center gap-1.5 text-xs sm:text-sm text-gray-300 hover:text-rose-300 bg-[#303030] hover:bg-rose-500/15 border border-[#444444] hover:border-rose-500/40 px-3 py-1.5 rounded-xl transition-colors"
            title={`تسجيل الخروج (${user.email || ''})`}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Board Columns Area */}
      <div className="flex-1 overflow-x-auto p-4 sm:p-6">
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetectionStrategy}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={() => {
            setDragColumns(null);
            setActiveCard(null);
            setActiveColumn(null);
          }}
        >
          <div className="flex gap-4 h-full items-start">
            <SortableContext
              items={visibleColumns.map((c) => c.id)}
              strategy={horizontalListSortingStrategy}
            >
              <AnimatePresence initial={false}>
                {visibleColumns.map((column) => (
                  <DroppableColumn
                    key={column.id}
                    column={column}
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
                  />
                ))}
              </AnimatePresence>
            </SortableContext>

            {/* Add Column Box */}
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
    </div>
  );
}

// ==========================================
// HOME SCREEN (بدون ظل + خلفية منقطة)
// ==========================================
function HomeScreen({
  boards,
  boardCardCounts,
  user,
  hasLocalBoardsToImport,
  isImportingLocal,
  onImportLocalBoards,
  onDismissLocalImport,
  onCreateStarterBoard,
  onSignOut,
  onSelectBoard,
  onCreateBoard,
  onDeleteBoard,
}: {
  boards: Board[];
  boardCardCounts: Record<string, number>;
  user: User;
  hasLocalBoardsToImport: boolean;
  isImportingLocal: boolean;
  onImportLocalBoards: () => void;
  onDismissLocalImport: () => void;
  onCreateStarterBoard: () => void;
  onSignOut: () => void;
  onSelectBoard: (boardId: string) => void;
  onCreateBoard: (title: string) => void;
  onDeleteBoard: (boardId: string) => void;
}) {
  const [isCreating, setIsCreating] = useState(false);
  const [newBoardTitle, setNewBoardTitle] = useState('');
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

  return (
    <div className="min-h-screen bg-transparent text-white">
      {/* Header */}
      <header className="bg-[#242424] border-b border-[#333333]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="bg-blue-600 p-2.5 rounded-xl text-white flex-shrink-0">
              <BoardIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold text-white tracking-tight">TaskFlow</h1>
              <p className="text-xs text-gray-400 truncate">
                مزامنة سحابية آمنة عبر Firebase Firestore
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-shrink-0">
            <div className="hidden sm:flex items-center gap-2 bg-[#1C1C1C] border border-[#383838] px-3 py-1.5 rounded-xl text-xs text-gray-200">
              {user.photoURL && (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  className="w-5 h-5 rounded-full object-cover"
                />
              )}
              <span className="max-w-[140px] truncate font-medium">
                {user.displayName || user.email}
              </span>
            </div>

            <button
              onClick={() => setIsCreating(true)}
              className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-xl text-sm font-medium transition-colors flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>لوحة جديدة</span>
            </button>

            <button
              onClick={onSignOut}
              className="p-2 bg-[#303030] hover:bg-rose-500/15 text-gray-300 hover:text-rose-300 border border-[#444444] hover:border-rose-500/40 rounded-xl transition-colors"
              title="تسجيل الخروج"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {/* Optional One-Click Import Banner for Pre-existing Local Boards */}
        <AnimatePresence initial={false}>
          {hasLocalBoardsToImport && (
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
          {isCreating && (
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
            {boards.map((b) => {
              const totalCards =
                boardCardCounts[b.id] ??
                b.columns.reduce((acc, col) => acc + col.cards.length, 0);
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
                  className="group relative bg-[#262626] hover:bg-[#2C2C2C] border border-[#383838] hover:border-blue-500/50 rounded-2xl p-5 cursor-pointer transition-colors duration-200"
                >
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteBoard(b.id);
                    }}
                    className="absolute top-3 left-3 opacity-0 group-hover:opacity-100 p-1.5 hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 rounded-lg transition-all"
                    title="حذف اللوحة"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>

                  <div className="flex items-center gap-2.5 mb-4">
                    <div className="w-3 h-3 rounded-full bg-blue-500" />
                    <h3 className="text-lg font-bold text-white group-hover:text-blue-300 transition-colors truncate">
                      {b.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-gray-400 border-t border-[#333333] pt-3">
                    <span className="flex items-center gap-1.5 text-gray-300">
                      <Layers className="w-3.5 h-3.5 text-blue-400" />
                      {b.columns.length} قوائم
                    </span>
                    <span>·</span>
                    <span className="flex items-center gap-1.5 text-gray-300">
                      <CheckSquare className="w-3.5 h-3.5 text-purple-400" />
                      {totalCards} مهام رئيسية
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
              <h3 className="text-lg font-bold text-white mb-1">لا توجد لوحات عمل بعد</h3>
              <p className="text-sm text-gray-400 mb-5">أنشئ لوحة جديدة أو ابدأ بلوحة نموذجية جاهزة</p>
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
// MAIN APP ROOT (FIREBASE INTEGRATED)
// ==========================================
function TaskFlowApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [firestoreBoards, setFirestoreBoards] = useState<FirestoreBoardRecord[]>([]);
  const [boardsLoaded, setBoardsLoaded] = useState(false);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [activeBoardCards, setActiveBoardCards] = useState<FirestoreCardRecord[]>([]);
  const [boardCardCounts, setBoardCardCounts] = useState<Record<string, number>>({});
  const [activeCardPath, setActiveCardPath] = useState<string[]>([]);

  const [hasLocalBoardsToImport, setHasLocalBoardsToImport] = useState(false);
  const [isImportingLocal, setIsImportingLocal] = useState(false);
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  if (asyncError) {
    throw asyncError;
  }

  const runFirestoreOp = (promise: Promise<unknown>) => {
    void promise.catch((err) => {
      setAsyncError(err instanceof Error ? err : new Error(String(err)));
    });
  };

  // 1. Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        runFirestoreOp(upsertPrivateUserProfile(firebaseUser));
        const migrated = localStorage.getItem(`taskflow-migrated-${firebaseUser.uid}`);
        const localSaved = readSavedLocalBoards();
        setHasLocalBoardsToImport(!migrated && localSaved.length > 0);
      } else {
        setFirestoreBoards([]);
        setBoardsLoaded(false);
        setActiveBoardId(null);
        setActiveBoardCards([]);
        setActiveCardPath([]);
        setBoardCardCounts({});
        setHasLocalBoardsToImport(false);
      }
    });
    return unsub;
  }, []);

  // 2. Subscribe to User's Boards when authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    const unsub = subscribeUserBoards(
      user.uid,
      (records) => {
        setFirestoreBoards(records);
        setBoardsLoaded(true);
      },
      (err) => setAsyncError(err)
    );
    return unsub;
  }, [authReady, user]);

  // 3. Fetch board card counts via getCountFromServer for HomeScreen
  useEffect(() => {
    if (!authReady || !user || firestoreBoards.length === 0) return;
    let cancelled = false;
    Promise.all(
      firestoreBoards.map(async (b) => {
        const count = await getBoardCardsCount(user.uid, b.id);
        return [b.id, count] as const;
      })
    )
      .then((entries) => {
        if (!cancelled) {
          setBoardCardCounts(Object.fromEntries(entries));
        }
      })
      .catch(() => {
        // handled by ErrorBoundary if critical
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user, firestoreBoards]);

  // 4. Subscribe to Active Board's Cards when a board is opened
  useEffect(() => {
    setActiveBoardCards([]);
    if (!authReady || !user || !activeBoardId) {
      return;
    }
    const unsub = subscribeBoardCards(
      user.uid,
      activeBoardId,
      (cards) => {
        setActiveBoardCards(cards);
        setBoardCardCounts((prev) => ({ ...prev, [activeBoardId]: cards.length }));
      },
      (err) => setAsyncError(err)
    );
    return unsub;
  }, [authReady, user, activeBoardId]);

  // Combine Firestore board records with active board's live cards
  const boards: Board[] = useMemo(() => {
    return firestoreBoards.map((fb) => {
      const isSelected = fb.id === activeBoardId;
      const cols: Column[] = fb.columns.map((c) => ({
        id: c.id,
        title: c.title,
        cards: isSelected
          ? activeBoardCards
              .filter((r) => r.columnId === c.id)
              .sort((a, b) => a.order - b.order)
              .map((r) => r.card)
          : [],
      }));
      return {
        id: fb.id,
        title: fb.title,
        columns: isSelected ? sortColumnsEmptyLast(cols) : cols,
        createdAt: fb.createdAt,
      };
    });
  }, [firestoreBoards, activeBoardId, activeBoardCards]);

  const activeBoard = boards.find((b) => b.id === activeBoardId);

  // Reset invalid card path safely in useEffect
  useEffect(() => {
    if (activeBoard && activeCardPath.length > 0) {
      const currentCardId = activeCardPath[activeCardPath.length - 1];
      const loc = findCardInBoard(activeBoard, currentCardId);
      if (!loc && activeBoardCards.length > 0) {
        setActiveCardPath([]);
      }
    }
  }, [activeBoard, activeCardPath, activeBoardCards.length]);

  const handleGoogleLogin = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
  };

  const handleImportLocalBoards = async () => {
    if (!user) return;
    const localBoards = readSavedLocalBoards();
    if (localBoards.length === 0) {
      setHasLocalBoardsToImport(false);
      return;
    }
    setIsImportingLocal(true);
    try {
      await importLocalBoardsToFirestore(user.uid, localBoards);
      localStorage.setItem(`taskflow-migrated-${user.uid}`, '1');
      setHasLocalBoardsToImport(false);
    } finally {
      setIsImportingLocal(false);
    }
  };

  const handleDismissLocalImport = () => {
    if (!user) return;
    localStorage.setItem(`taskflow-migrated-${user.uid}`, 'dismissed');
    setHasLocalBoardsToImport(false);
  };

  const handleCreateBoard = async (title: string) => {
    if (!user) return;
    const newId = uuidv4();
    const defaultCols = [
      { id: uuidv4(), title: 'قائمة المهام' },
      { id: uuidv4(), title: 'قيد التنفيذ' },
      { id: uuidv4(), title: 'مكتمل' },
    ];
    await createBoardInFirestore(user.uid, newId, title, defaultCols);
    setActiveBoardId(newId);
  };

  const handleCreateStarterBoard = async () => {
    if (!user) return;
    const starter = createStarterBoardTemplate();
    await importLocalBoardsToFirestore(user.uid, [starter]);
    setActiveBoardId(starter.id);
  };

  const handleDeleteBoard = async (boardId: string) => {
    if (!user) return;
    if (activeBoardId === boardId) {
      setActiveBoardId(null);
      setActiveCardPath([]);
    }
    await deleteBoardFromFirestore(user.uid, boardId);
  };

  const renderContent = () => {
    if (!authReady || (user && !boardsLoaded)) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4 text-white">
          <div className="bg-[#262626] border border-[#3E3E3E] rounded-2xl px-6 py-5 flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
            <span className="text-sm font-medium">جاري الاتصال بقاعدة البيانات...</span>
          </div>
        </div>
      );
    }

    if (!user) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4 text-white">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.24, ease: SMOOTH_EASE }}
            className="bg-[#262626] border border-[#3E3E3E] rounded-2xl p-7 w-[420px] max-w-[94vw] text-center space-y-5"
          >
            <div className="bg-blue-600 w-14 h-14 rounded-2xl flex items-center justify-center mx-auto text-white">
              <BoardIcon className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold text-white">TaskFlow</h1>
              <p className="text-sm text-gray-300 leading-relaxed">
                سجّل الدخول بحساب Google لحفظ لوحاتك ومهامك في قاعدة بيانات Firebase ومزامنتها بأمان.
              </p>
            </div>

            {authError && (
              <div className="bg-rose-500/15 border border-rose-500/40 text-rose-300 rounded-xl p-3 text-xs leading-relaxed">
                {authError}
              </div>
            )}

            <button
              onClick={handleGoogleLogin}
              disabled={authLoading}
              className="w-full bg-blue-600 hover:bg-blue-500 text-white py-3 px-4 rounded-xl font-semibold text-sm transition-colors flex items-center justify-center gap-2.5 disabled:opacity-50"
            >
              {authLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              <span>تسجيل الدخول باستخدام Google</span>
            </button>
          </motion.div>
        </div>
      );
    }

    // If a card is open in the dedicated page:
    if (activeBoard && activeCardPath.length > 0) {
      const currentCardId = activeCardPath[activeCardPath.length - 1];
      const loc = findCardInBoard(activeBoard, currentCardId);

      if (loc) {
        const allColumnsList = activeBoard.columns.map((c) => ({ id: c.id, title: c.title }));
        const rootCard = loc.path[0];
        const isRootCard = loc.card.id === rootCard.id;

        return (
          <TaskDetailsPage
            card={loc.card}
            boardTitle={activeBoard.title}
            columnTitle={loc.columnTitle}
            path={loc.path}
            onUpdateCard={(updates) => {
              if (isRootCard) {
                runFirestoreOp(updateCardInFirestore(activeBoard.id, rootCard.id, updates));
              } else {
                const updatedRoot = updateCardInCards([rootCard], loc.card.id, updates)[0];
                runFirestoreOp(
                  updateCardInFirestore(activeBoard.id, rootCard.id, {
                    subCards: updatedRoot.subCards || [],
                  })
                );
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
              runFirestoreOp(
                updateCardInFirestore(activeBoard.id, rootCard.id, {
                  subCards: updatedRoot.subCards || [],
                })
              );
            }}
            onDeleteCard={() => {
              if (isRootCard) {
                runFirestoreOp(deleteCardFromFirestore(activeBoard.id, rootCard.id));
              } else {
                const updatedRoot = deleteCardFromCards([rootCard], loc.card.id)[0];
                runFirestoreOp(
                  updateCardInFirestore(activeBoard.id, rootCard.id, {
                    subCards: updatedRoot.subCards || [],
                  })
                );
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
          user={user}
          onSignOut={() => void handleSignOut()}
          onRenameBoard={(boardId, title) => {
            runFirestoreOp(updateBoardMetaInFirestore(boardId, { title }));
          }}
          onUpdateColumns={(boardId, columns) => {
            runFirestoreOp(updateBoardMetaInFirestore(boardId, { columns }));
          }}
          onCreateCard={(boardId, columnId, order, card) => {
            runFirestoreOp(createCardInFirestore(user.uid, boardId, columnId, order, card));
          }}
          onUpdateCard={(boardId, cardId, updates) => {
            runFirestoreOp(updateCardInFirestore(boardId, cardId, updates));
          }}
          onDeleteCard={(boardId, cardId) => {
            runFirestoreOp(deleteCardFromFirestore(boardId, cardId));
          }}
          onReorderCards={(boardId, items) => {
            runFirestoreOp(updateCardsOrderInFirestore(boardId, items));
          }}
          onMoveCardAcrossBoards={(sourceBoardId, targetBoardId, targetColumnId, card) => {
            runFirestoreOp(
              moveCardAcrossBoardsInFirestore(
                user.uid,
                sourceBoardId,
                targetBoardId,
                targetColumnId,
                999,
                card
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
        />
      );
    }

    // Home Screen
    return (
      <HomeScreen
        boards={boards}
        boardCardCounts={boardCardCounts}
        user={user}
        hasLocalBoardsToImport={hasLocalBoardsToImport}
        isImportingLocal={isImportingLocal}
        onImportLocalBoards={() => runFirestoreOp(handleImportLocalBoards())}
        onDismissLocalImport={handleDismissLocalImport}
        onCreateStarterBoard={() => runFirestoreOp(handleCreateStarterBoard())}
        onSignOut={() => void handleSignOut()}
        onSelectBoard={(id) => {
          setActiveBoardId(id);
          setActiveCardPath([]);
        }}
        onCreateBoard={(title) => runFirestoreOp(handleCreateBoard(title))}
        onDeleteBoard={(id) => runFirestoreOp(handleDeleteBoard(id))}
      />
    );
  };

  const activeTaskLoc =
    activeBoard && activeCardPath.length > 0
      ? findCardInBoard(activeBoard, activeCardPath[activeCardPath.length - 1])
      : null;

  const viewKey = !authReady || (user && !boardsLoaded)
    ? 'loading'
    : !user
    ? 'auth'
    : activeTaskLoc
    ? `task-${activeTaskLoc.card.id}`
    : activeBoard
    ? `board-${activeBoard.id}`
    : 'home';

  return (
    <>
      <div className="fixed inset-0 z-0 pointer-events-none uiverse-dot-pattern-bg" />
      <div className="relative z-10 min-h-screen">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={viewKey}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: SMOOTH_EASE }}
          >
            {renderContent()}
          </motion.div>
        </AnimatePresence>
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
