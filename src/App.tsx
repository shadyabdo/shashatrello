import { useState, useRef, useEffect } from 'react';
import {
  DndContext,
  DragOverlay,
  useDroppable,
  useSensor,
  useSensors,
  PointerSensor,
  closestCorners,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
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
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';

// ---- ImgBB image upload helpers ----
const IMGBB_API_KEY_STORAGE = 'imgbb-api-key';

const getImgbbApiKey = (): string => {
  const envKey = (import.meta as any).env?.VITE_IMGBB_API_KEY || '';
  return envKey || localStorage.getItem(IMGBB_API_KEY_STORAGE) || '';
};

const setStoredImgbbApiKey = (key: string) => {
  if (key.trim()) {
    localStorage.setItem(IMGBB_API_KEY_STORAGE, key.trim());
  } else {
    localStorage.removeItem(IMGBB_API_KEY_STORAGE);
  }
};

async function uploadImageToImgbb(file: File, apiKey: string): Promise<string> {
  const formData = new FormData();
  formData.append('image', file);
  formData.append('key', apiKey);

  const res = await fetch('https://api.imgbb.com/1/upload', {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    throw new Error(`IMG_BB_ERROR_${res.status}`);
  }

  const json = await res.json();
  if (!json?.success || !json?.data?.url) {
    throw new Error(json?.error?.message || 'IMG_BB_INVALID_RESPONSE');
  }
  return json.data.url as string;
}

// Settings modal for configuring the ImgBB API key
function ImgbbSettingsModal({ onClose }: { onClose: () => void }) {
  const [key, setKey] = useState(getImgbbApiKey());

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-xl p-6 w-96 max-w-[90vw] shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-blue-600" />
            إعداد ImgBB
          </h3>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>
        <p className="text-sm text-gray-600 mb-3 leading-relaxed">
          أدخل مفتاح API الخاص بك من خدمة ImgBB لرفع صور المهام.
          يمكنك الحصول على مفتاح مجاني من{' '}
          <a
            href="https://api.imgbb.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 underline"
          >
            api.imgbb.com
          </a>
        </p>
        <input
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="ImgBB API Key"
          dir="ltr"
          className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-blue-500 font-mono"
        />
        <div className="flex gap-2 mt-5">
          <button
            onClick={() => {
              setStoredImgbbApiKey(key);
              onClose();
            }}
            className="flex-1 bg-blue-600 text-white py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors"
          >
            حفظ
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors"
          >
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
}

// Types
interface Card {
  id: string;
  title: string;
  description?: string;
  imageUrl?: string;
  dueDate?: string;
  priority?: 'low' | 'medium' | 'high';
  checklist?: { id: string; text: string; done: boolean }[];
  createdAt: string;
}

const PRIORITY_META: Record<'low' | 'medium' | 'high', { label: string; className: string }> = {
  low: { label: 'منخفضة', className: 'bg-green-100 text-green-700 border-green-300' },
  medium: { label: 'متوسطة', className: 'bg-yellow-100 text-yellow-700 border-yellow-300' },
  high: { label: 'عالية', className: 'bg-red-100 text-red-700 border-red-300' },
};

interface Column {
  id: string;
  title: string;
  cards: Card[];
}

interface Board {
  id: string;
  title: string;
  columns: Column[];
  createdAt: string;
}

// Initial data
const createInitialData = (): Board[] => {
  const saved = localStorage.getItem('trello-boards');
  if (saved) {
    return JSON.parse(saved);
  }
  return [
    {
      id: uuidv4(),
      title: 'مشروعي الأول',
      createdAt: new Date().toISOString(),
      columns: [
        {
          id: uuidv4(),
          title: 'قائمة المهام',
          cards: [
            { id: uuidv4(), title: 'تصميم واجهة المستخدم', createdAt: new Date().toISOString() },
            { id: uuidv4(), title: 'تطوير الـ Backend', createdAt: new Date().toISOString() },
          ],
        },
        {
          id: uuidv4(),
          title: 'قيد التنفيذ',
          cards: [
            { id: uuidv4(), title: 'إعداد قاعدة البيانات', createdAt: new Date().toISOString() },
          ],
        },
        {
          id: uuidv4(),
          title: 'مكتمل',
          cards: [
            { id: uuidv4(), title: 'تحليل المتطلبات', createdAt: new Date().toISOString() },
          ],
        },
      ],
    },
  ];
};

// Move Card Modal
function MoveCardModal({
  card,
  boards,
  currentBoardId,
  currentColumnId,
  onMove,
  onClose,
}: {
  card: Card;
  boards: Board[];
  currentBoardId: string;
  currentColumnId: string;
  onMove: (boardId: string, columnId: string) => void;
  onClose: () => void;
}) {
  const [selectedBoardId, setSelectedBoardId] = useState(currentBoardId);
  const [selectedColumnId, setSelectedColumnId] = useState('');
  
  const selectedBoard = boards.find(b => b.id === selectedBoardId);
  const availableColumns = selectedBoard?.columns.filter(c => c.id !== currentColumnId || selectedBoardId !== currentBoardId) || [];

  useEffect(() => {
    if (availableColumns.length > 0 && !selectedColumnId) {
      setSelectedColumnId(availableColumns[0].id);
    }
  }, [selectedBoardId]);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-xl p-6 w-96 max-w-[90vw] shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-gray-800">نقل المهمة</h3>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>
        <p className="text-sm text-gray-600 mb-4">نقل: "{card.title}"</p>
        
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">اختر اللوحة</label>
            <select
              value={selectedBoardId}
              onChange={(e) => {
                setSelectedBoardId(e.target.value);
                setSelectedColumnId('');
              }}
              className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-blue-500"
            >
              {boards.map(b => (
                <option key={b.id} value={b.id}>{b.title}</option>
              ))}
            </select>
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">اختر القائمة</label>
            <select
              value={selectedColumnId}
              onChange={(e) => setSelectedColumnId(e.target.value)}
              className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-blue-500"
            >
              {availableColumns.map(c => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex gap-2 mt-5">
          <button
            onClick={() => {
              if (selectedColumnId) {
                onMove(selectedBoardId, selectedColumnId);
              }
            }}
            disabled={!selectedColumnId}
            className="flex-1 bg-blue-600 text-white py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            نقل
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors"
          >
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
}

// Task Details Modal - full page for a task
function TaskDetailsModal({
  card,
  columnTitle,
  onUpdateCard,
  onDelete,
  onClose,
}: {
  card: Card;
  columnTitle: string;
  onUpdateCard: (updates: Partial<Card>) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [editTitle, setEditTitle] = useState(card.title);
  const [editDesc, setEditDesc] = useState(card.description || '');
  const [descEditing, setDescEditing] = useState(false);
  const [newCheckItem, setNewCheckItem] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    setEditTitle(card.title);
    setEditDesc(card.description || '');
  }, [card.id]);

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

  const handleImageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    const apiKey = getImgbbApiKey();
    if (!apiKey) return;
    try {
      const url = await uploadImageToImgbb(file, apiKey);
      onUpdateCard({ imageUrl: url });
    } catch {
      // ignore, error handled silently here
    }
  };

  const checklist = card.checklist || [];
  const doneCount = checklist.filter((i) => i.done).length;
  const progress = checklist.length ? Math.round((doneCount / checklist.length) * 100) : 0;

  const addCheckItem = () => {
    if (!newCheckItem.trim()) return;
    onUpdateCard({
      checklist: [...checklist, { id: uuidv4(), text: newCheckItem.trim(), done: false }],
    });
    setNewCheckItem('');
  };

  const toggleCheckItem = (id: string) => {
    onUpdateCard({
      checklist: checklist.map((i) => (i.id === id ? { ...i, done: !i.done } : i)),
    });
  };

  const removeCheckItem = (id: string) => {
    onUpdateCard({ checklist: checklist.filter((i) => i.id !== id) });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 sm:p-8" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-6 py-4">
          <div className="min-w-0">
            <p className="text-xs text-gray-500 mb-1">القائمة: {columnTitle}</p>
            <textarea
              ref={titleRef}
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  saveTitle();
                  titleRef.current?.blur();
                }
                if (e.key === 'Escape') {
                  setEditTitle(card.title);
                  titleRef.current?.blur();
                }
              }}
              rows={1}
              className="w-full text-xl font-bold text-gray-900 resize-none focus:outline-none focus:bg-blue-50 rounded px-1 -mx-1 py-0.5 transition-colors"
            />
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={onDelete}
              className="p-2 hover:bg-red-50 rounded-lg transition-colors"
              title="حذف المهمة"
            >
              <Trash2 className="w-5 h-5 text-red-500" />
            </button>
            <button
              onClick={onClose}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              title="إغلاق"
            >
              <X className="w-5 h-5 text-gray-500" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_220px] gap-6 p-6">
          {/* Main column */}
          <div className="space-y-6 min-w-0">
            {/* Image */}
            {card.imageUrl ? (
              <div className="relative rounded-xl overflow-hidden bg-gray-100 group/img">
                <img src={card.imageUrl} alt={card.title} className="w-full max-h-72 object-cover" />
                <button
                  onClick={() => onUpdateCard({ imageUrl: undefined })}
                  className="absolute top-2 left-2 p-1.5 bg-black/50 hover:bg-red-600 rounded-full transition-colors opacity-0 group-hover/img:opacity-100"
                  title="إزالة الصورة"
                >
                  <X className="w-4 h-4 text-white" />
                </button>
              </div>
            ) : (
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleImageSelected}
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!getImgbbApiKey()}
                  className="flex items-center gap-2 text-sm text-gray-600 bg-gray-100 hover:bg-gray-200 px-4 py-2 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  title={getImgbbApiKey() ? 'رفع صورة عبر ImgBB' : 'أدخل مفتاح ImgBB API أولاً'}
                >
                  <ImagePlus className="w-4 h-4 text-green-600" />
                  إضافة صورة (ImgBB)
                </button>
              </div>
            )}

            {/* Description */}
            <section>
              <h3 className="flex items-center gap-2 text-sm font-bold text-gray-700 mb-2">
                <FileText className="w-4 h-4 text-blue-600" />
                الوصف
              </h3>
              {descEditing ? (
                <div className="space-y-2">
                  <textarea
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setEditDesc(card.description || '');
                        setDescEditing(false);
                      }
                    }}
                    placeholder="أضف وصفاً تفصيلياً للمهمة..."
                    rows={4}
                    autoFocus
                    className="w-full p-3 border border-blue-400 rounded-lg text-sm bg-white resize-y focus:outline-none focus:ring-1 focus:ring-blue-500 leading-relaxed"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      onClick={saveDesc}
                      className="bg-blue-600 text-white px-4 py-1.5 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
                    >
                      حفظ
                    </button>
                    <button
                      onClick={() => {
                        setEditDesc(card.description || '');
                        setDescEditing(false);
                      }}
                      className="text-sm text-gray-600 hover:text-gray-800 px-2 py-1.5"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => setDescEditing(true)}
                  className={`min-h-[60px] p-3 rounded-lg text-sm cursor-pointer transition-colors ${
                    card.description
                      ? 'bg-gray-50 hover:bg-gray-100 text-gray-800 whitespace-pre-wrap leading-relaxed'
                      : 'bg-gray-100 hover:bg-gray-200 text-gray-500'
                  }`}
                >
                  {card.description || 'انقر لإضافة وصف للمهمة...'}
                </div>
              )}
            </section>

            {/* Checklist */}
            <section>
              <h3 className="flex items-center gap-2 text-sm font-bold text-gray-700 mb-2">
                <CheckSquare className="w-4 h-4 text-purple-600" />
                قائمة التحقق
                {checklist.length > 0 && (
                  <span className="mr-auto text-xs font-normal text-gray-500">
                    {doneCount}/{checklist.length} ({progress}%)
                  </span>
                )}
              </h3>
              {checklist.length > 0 && (
                <div className="h-1.5 bg-gray-200 rounded-full mb-3 overflow-hidden">
                  <div
                    className="h-full bg-purple-500 rounded-full transition-all duration-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                {checklist.map((item) => (
                  <div key={item.id} className="group/item flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={() => toggleCheckItem(item.id)}
                      className="w-4 h-4 accent-purple-600 cursor-pointer flex-shrink-0"
                    />
                    <span
                      className={`flex-1 text-sm cursor-pointer ${
                        item.done ? 'line-through text-gray-400' : 'text-gray-800'
                      }`}
                      onClick={() => toggleCheckItem(item.id)}
                    >
                      {item.text}
                    </span>
                    <button
                      onClick={() => removeCheckItem(item.id)}
                      className="opacity-0 group-hover/item:opacity-100 p-1 hover:bg-red-50 rounded transition-all"
                      title="حذف العنصر"
                    >
                      <X className="w-3.5 h-3.5 text-gray-400 hover:text-red-500" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 mt-2">
                <input
                  value={newCheckItem}
                  onChange={(e) => setNewCheckItem(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addCheckItem();
                  }}
                  placeholder="أضف عنصراً جديداً..."
                  className="flex-1 p-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500"
                />
                <button
                  onClick={addCheckItem}
                  disabled={!newCheckItem.trim()}
                  className="p-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-40"
                  title="إضافة"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </section>
          </div>

          {/* Sidebar */}
          <div className="space-y-5">
            <section>
              <h3 className="text-xs font-bold text-gray-500 uppercase mb-2">الأولوية</h3>
              <div className="flex flex-wrap gap-1.5">
                {(['low', 'medium', 'high'] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() =>
                      onUpdateCard({ priority: card.priority === p ? undefined : p })
                    }
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                      card.priority === p
                        ? PRIORITY_META[p].className + ' ring-2 ring-offset-1 ring-current'
                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    <Flag className="w-3 h-3" />
                    {PRIORITY_META[p].label}
                  </button>
                ))}
              </div>
            </section>

            <section>
              <h3 className="text-xs font-bold text-gray-500 uppercase mb-2">تاريخ الاستحقاق</h3>
              <input
                type="date"
                value={card.dueDate ? card.dueDate.slice(0, 10) : ''}
                onChange={(e) =>
                  onUpdateCard({ dueDate: e.target.value ? new Date(e.target.value).toISOString() : undefined })
                }
                dir="ltr"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              />
              {card.dueDate && (
                <button
                  onClick={() => onUpdateCard({ dueDate: undefined })}
                  className="mt-1.5 text-xs text-red-500 hover:text-red-700"
                >
                  إزالة التاريخ
                </button>
              )}
            </section>

            <section>
              <h3 className="text-xs font-bold text-gray-500 uppercase mb-2">معلومات</h3>
              <div className="space-y-1.5 text-xs text-gray-500">
                <p className="flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5" />
                  أُنشئت في{' '}
                  {new Date(card.createdAt).toLocaleDateString('ar', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </p>
                <p className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  موجودة في قائمة «{columnTitle}»
                </p>
              </div>
            </section>

            <button
              onClick={onClose}
              className="w-full flex items-center justify-center gap-2 p-2.5 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              العودة إلى اللوحة
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Sortable Card Component
function SortableCard({
  card,
  onDelete,
  onMove,
  onUpdateCard,
  onOpenDetails,
  columnId,
  boards,
  currentBoardId,
}: {
  card: Card;
  onDelete: (cardId: string, columnId: string) => void;
  onMove: (cardId: string, columnId: string, targetBoardId: string, targetColumnId: string) => void;
  onUpdateCard: (cardId: string, columnId: string, updates: Partial<Card>) => void;
  onOpenDetails: (cardId: string, columnId: string) => void;
  columnId: string;
  boards: Board[];
  currentBoardId: string;
}) {
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Distinguish a click (open details) from a drag (dnd-kit activation distance = 8px)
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
      if (dx > 6 || dy > 6) return; // was a drag, not a click
    }
    onOpenDetails(card.id, columnId);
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
    opacity: isDragging ? 0.5 : 1,
  };

  const handleImageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setUploadError('الملف المختار ليس صورة');
      setTimeout(() => setUploadError(null), 3000);
      return;
    }

    const apiKey = getImgbbApiKey();
    if (!apiKey) {
      setUploadError('أدخل مفتاح ImgBB API أولاً من زر الإعدادات');
      setTimeout(() => setUploadError(null), 4000);
      return;
    }

    setIsUploading(true);
    setUploadError(null);
    try {
      const url = await uploadImageToImgbb(file, apiKey);
      onUpdateCard(card.id, columnId, { imageUrl: url });
    } catch {
      setUploadError('فشل رفع الصورة، تأكد من صحة المفتاح وحاول مرة أخرى');
      setTimeout(() => setUploadError(null), 4000);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <>
      <div
        ref={setNodeRef}
        style={style}
        className="board-card p-3 mb-2.5 group relative cursor-pointer"
        onClick={handleCardClick}
        onPointerDownCapture={handleCardPointerDown}
        {...attributes}
        {...listeners}
      >
        {card.imageUrl && (
          <div className="relative mb-2 rounded-lg overflow-hidden bg-gray-100">
            <img
              src={card.imageUrl}
              alt={card.title}
              className="w-full max-h-40 object-cover rounded-lg"
              loading="lazy"
            />
            <button
              onClick={(e) => {
                e.stopPropagation();
                onUpdateCard(card.id, columnId, { imageUrl: undefined });
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute top-1 left-1 p-1 bg-black/50 hover:bg-red-600 rounded-full transition-colors"
              title="إزالة الصورة"
            >
              <X className="w-3 h-3 text-white" />
            </button>
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleImageSelected}
        />
        <div className="flex items-start gap-2">
          <GripVertical className="w-4 h-4 text-gray-400 mt-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-800 leading-relaxed">{card.title}</p>
            {(card.description || card.priority || card.dueDate) && (
              <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                {card.priority && (
                  <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${PRIORITY_META[card.priority].className}`}>
                    <Flag className="w-2.5 h-2.5" />
                    {PRIORITY_META[card.priority].label}
                  </span>
                )}
                {card.dueDate && (() => {
                  const overdue = new Date(card.dueDate) < new Date(new Date().toDateString());
                  return (
                    <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${overdue ? 'text-red-600' : 'text-gray-500'}`}>
                      <CalendarDays className="w-2.5 h-2.5" />
                      {new Date(card.dueDate).toLocaleDateString('ar', { day: 'numeric', month: 'short' })}
                    </span>
                  );
                })()}
                {card.description && (
                  <span title="يحتوي على وصف" className="text-gray-400">
                    <FileText className="w-3 h-3" />
                  </span>
                )}
                {card.checklist && card.checklist.length > 0 && (() => {
                  const done = card.checklist.filter((i) => i.done).length;
                  return (
                    <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${done === card.checklist.length ? 'text-green-600' : 'text-gray-500'}`}>
                      <CheckSquare className="w-2.5 h-2.5" />
                      {done}/{card.checklist.length}
                    </span>
                  );
                })()}
              </div>
            )}
          </div>
          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              onPointerDown={(e) => e.stopPropagation()}
              disabled={isUploading}
              className="p-1 hover:bg-green-100 rounded-md disabled:opacity-60"
              title="رفع صورة للمهمة عبر ImgBB"
            >
              {isUploading ? (
                <Loader2 className="w-3.5 h-3.5 text-green-600 animate-spin" />
              ) : (
                <ImagePlus className="w-3.5 h-3.5 text-green-600" />
              )}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowMoveModal(true);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="p-1 hover:bg-blue-100 rounded-md"
              title="نقل إلى لوحة أخرى"
            >
              <Layers className="w-3.5 h-3.5 text-blue-500" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete(card.id, columnId);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="p-1 hover:bg-red-100 rounded-md"
            >
              <Trash2 className="w-3.5 h-3.5 text-red-500" />
            </button>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between">
          <span className="inline-flex items-center gap-1 text-[11px] text-gray-400">
            <CalendarDays className="w-3 h-3" />
            {new Date(card.createdAt).toLocaleDateString('ar', { day: 'numeric', month: 'short' })}
          </span>
          <span className="h-1.5 w-1.5 rounded-full bg-blue-500/70" />
        </div>
        {uploadError && (
          <p className="mt-2 text-[11px] text-red-600 leading-relaxed">{uploadError}</p>
        )}
      </div>
      {showMoveModal && (
        <MoveCardModal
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
      )}
    </>
  );
}

// Card for DragOverlay
function CardOverlay({ card }: { card: Card }) {
  return (
    <div className="board-card p-3 drag-overlay" style={{ width: '256px' }}>
      {card.imageUrl && (
        <img
          src={card.imageUrl}
          alt={card.title}
          className="w-full max-h-40 object-cover rounded-lg mb-2"
        />
      )}
      <p className="text-sm text-gray-800">{card.title}</p>
      {(card.description || card.priority || card.dueDate) && (
        <div className="mt-2 flex items-center gap-1.5 flex-wrap">
          {card.priority && (
            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${PRIORITY_META[card.priority].className}`}>
              <Flag className="w-2.5 h-2.5" />
              {PRIORITY_META[card.priority].label}
            </span>
          )}
          {card.dueDate && (
            <span className="inline-flex items-center gap-1 text-[10px] text-gray-500">
              <CalendarDays className="w-2.5 h-2.5" />
              {new Date(card.dueDate).toLocaleDateString('ar', { day: 'numeric', month: 'short' })}
            </span>
          )}
          {card.description && <FileText className="w-3 h-3 text-gray-400" />}
        </div>
      )}
    </div>
  );
}

// Droppable Column
function DroppableColumn({
  column,
  onAddCard,
  onDeleteCard,
  onMoveCard,
  onUpdateCard,
  onUpdateColumn,
  onOpenCardDetails,
  boards,
  currentBoardId,
}: {
  column: Column;
  onAddCard: (columnId: string, title: string) => void;
  onDeleteCard: (cardId: string, columnId: string) => void;
  onMoveCard: (cardId: string, columnId: string, targetBoardId: string, targetColumnId: string) => void;
  onUpdateCard: (cardId: string, columnId: string, updates: Partial<Card>) => void;
  onUpdateColumn: (columnId: string, updates: Partial<Column>) => void;
  onOpenCardDetails: (cardId: string, columnId: string) => void;
  boards: Board[];
  currentBoardId: string;
}) {
  const [isAdding, setIsAdding] = useState(false);
  const [newCardTitle, setNewCardTitle] = useState('');
  const [isEditingColumnTitle, setIsEditingColumnTitle] = useState(false);
  const [editColumnTitle, setEditColumnTitle] = useState(column.title);
  const inputRef = useRef<HTMLInputElement>(null);
  const columnTitleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isEditingColumnTitle && columnTitleInputRef.current) {
      columnTitleInputRef.current.focus();
      columnTitleInputRef.current.select();
    }
  }, [isEditingColumnTitle]);

  useEffect(() => {
    setEditColumnTitle(column.title);
  }, [column.title]);

  const handleSaveColumnTitle = () => {
    if (editColumnTitle.trim()) {
      onUpdateColumn(column.id, { title: editColumnTitle.trim() });
    }
    setIsEditingColumnTitle(false);
  };

  const { setNodeRef, isOver } = useDroppable({
    id: column.id,
    data: { type: 'column', column },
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
    <div className="column-container">
      <div className="p-3 pb-2 flex items-center justify-between gap-2 border-b border-white/10">
        {isEditingColumnTitle ? (
          <input
            ref={columnTitleInputRef}
            value={editColumnTitle}
            onChange={(e) => setEditColumnTitle(e.target.value)}
            onBlur={handleSaveColumnTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveColumnTitle();
              if (e.key === 'Escape') {
                setEditColumnTitle(column.title);
                setIsEditingColumnTitle(false);
              }
            }}
            className="flex-1 bg-white/20 text-white px-2 py-0.5 rounded text-sm font-bold focus:outline-none focus:ring-2 focus:ring-white/50"
          />
        ) : (
          <h3
            onClick={() => setIsEditingColumnTitle(true)}
            className="font-bold text-sm text-white cursor-pointer hover:bg-white/10 px-1 -mx-1 rounded transition-colors truncate"
            title="انقر لتعديل اسم القائمة"
          >
            {column.title}
          </h3>
        )}
        <span className="text-xs text-white/70 bg-white/10 px-2 py-0.5 rounded-full font-medium">
          {column.cards.length}
        </span>
      </div>
      
      <div
        ref={setNodeRef}
        className={`flex-1 overflow-y-auto px-3 pb-2 pt-2 scrollbar-thin ${
          isOver ? 'bg-blue-500/15 rounded-lg' : ''
        }`}
      >
        <SortableContext
          items={column.cards.map((c) => c.id)}
          strategy={verticalListSortingStrategy}
        >
          {column.cards.map((card) => (
            <SortableCard
              key={card.id}
              card={card}
              columnId={column.id}
              onDelete={onDeleteCard}
              onMove={onMoveCard}
              onUpdateCard={onUpdateCard}
              onOpenDetails={onOpenCardDetails}
              boards={boards}
              currentBoardId={currentBoardId}
            />
          ))}
        </SortableContext>
      </div>

      <div className="p-3">
        {isAdding ? (
          <div className="space-y-2">
            <textarea
              ref={inputRef as any}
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
              className="w-full p-2 border border-white/15 rounded-lg text-sm resize-none bg-[#2a2a2a] text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              rows={2}
            />
            <div className="flex items-center gap-2">
              <button
                onClick={handleAddCard}
                className="bg-blue-600 text-white px-4 py-1.5 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
              >
                إضافة
              </button>
              <button
                onClick={() => {
                  setIsAdding(false);
                  setNewCardTitle('');
                }}
                className="p-1.5 hover:bg-gray-200 rounded-lg transition-colors"
              >
                <X className="w-4 h-4 text-gray-600" />
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setIsAdding(true)}
            className="w-full flex items-center gap-2 p-2 text-sm text-gray-600 hover:bg-gray-200 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة مهمة</span>
          </button>
        )}
      </div>
    </div>
  );
}

// Board View Component
function BoardView({
  board,
  boards,
  onUpdateBoard,
  onUpdateBoards,
  onBack,
}: {
  board: Board;
  boards: Board[];
  onUpdateBoard: (board: Board) => void;
  onUpdateBoards: (boards: Board[]) => void;
  onBack: () => void;
}) {
  const [activeCard, setActiveCard] = useState<Card | null>(null);
  const [activeColumn, setActiveColumn] = useState<string | null>(null);
  const [isAddingColumn, setIsAddingColumn] = useState(false);
  const [newColumnTitle, setNewColumnTitle] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitle, setEditTitle] = useState(board.title);
  const [showImgbbSettings, setShowImgbbSettings] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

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

  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    const card = findCard(active.id as string);
    if (card) {
      setActiveCard(card.card);
      setActiveColumn(card.columnId);
    }
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = active.id as string;
    const overId = over.id as string;

    // Find source and destination columns
    const activeCardInfo = findCard(activeId);
    if (!activeCardInfo) return;

    // Check if dropping over a column
    const overColumn = board.columns.find((col) => col.id === overId);
    if (overColumn && overColumn.id !== activeCardInfo.columnId) {
      // Move card to new column
      const newColumns = board.columns.map((col) => {
        if (col.id === activeCardInfo.columnId) {
          return {
            ...col,
            cards: col.cards.filter((c) => c.id !== activeId),
          };
        }
        if (col.id === overColumn.id) {
          return {
            ...col,
            cards: [...col.cards, activeCardInfo.card],
          };
        }
        return col;
      });
      onUpdateBoard({ ...board, columns: newColumns });
      return;
    }

    // Check if dropping over another card
    const overCardInfo = findCard(overId);
    if (overCardInfo && overCardInfo.columnId !== activeCardInfo.columnId) {
      // Move card to new column at the position of the over card
      const newColumns = board.columns.map((col) => {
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
      onUpdateBoard({ ...board, columns: newColumns });
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCard(null);
    setActiveColumn(null);

    if (!over) return;

    const activeId = active.id as string;
    const overId = over.id as string;

    if (activeId === overId) return;

    const activeCardInfo = findCard(activeId);
    const overCardInfo = findCard(overId);

    if (!activeCardInfo) return;

    // Reorder within same column
    if (overCardInfo && activeCardInfo.columnId === overCardInfo.columnId) {
      const column = board.columns.find((col) => col.id === activeCardInfo.columnId);
      if (column) {
        const oldIndex = column.cards.findIndex((c) => c.id === activeId);
        const newIndex = column.cards.findIndex((c) => c.id === overId);
        const newCards = arrayMove(column.cards, oldIndex, newIndex);
        const newColumns = board.columns.map((col) =>
          col.id === activeCardInfo.columnId ? { ...col, cards: newCards } : col
        );
        onUpdateBoard({ ...board, columns: newColumns });
      }
    }
  };

  const findCard = (cardId: string): { card: Card; columnId: string } | null => {
    for (const column of board.columns) {
      const card = column.cards.find((c) => c.id === cardId);
      if (card) {
        return { card, columnId: column.id };
      }
    }
    return null;
  };

  const selectedCardInfo = selectedCardId ? findCard(selectedCardId) : null;
  const selectedColumnTitle = selectedCardInfo
    ? board.columns.find((c) => c.id === selectedCardInfo.columnId)?.title || ''
    : '';

  const handleAddCard = (columnId: string, title: string) => {
    const newCard: Card = {
      id: uuidv4(),
      title,
      createdAt: new Date().toISOString(),
    };
    const newColumns = board.columns.map((col) =>
      col.id === columnId ? { ...col, cards: [...col.cards, newCard] } : col
    );
    onUpdateBoard({ ...board, columns: newColumns });
  };

  const handleDeleteCard = (cardId: string, columnId: string) => {
    const newColumns = board.columns.map((col) =>
      col.id === columnId
        ? { ...col, cards: col.cards.filter((c) => c.id !== cardId) }
        : col
    );
    onUpdateBoard({ ...board, columns: newColumns });
  };

  const handleUpdateCard = (cardId: string, columnId: string, updates: Partial<Card>) => {
    const newColumns = board.columns.map((col) =>
      col.id === columnId
        ? {
            ...col,
            cards: col.cards.map((c) =>
              c.id === cardId ? { ...c, ...updates } : c
            ),
          }
        : col
    );
    onUpdateBoard({ ...board, columns: newColumns });
  };

  const handleUpdateColumn = (columnId: string, updates: Partial<Column>) => {
    const newColumns = board.columns.map((col) =>
      col.id === columnId ? { ...col, ...updates } : col
    );
    onUpdateBoard({ ...board, columns: newColumns });
  };

  const handleMoveCard = (cardId: string, columnId: string, targetBoardId: string, targetColumnId: string) => {
    // Find the card to move
    const cardInfo = findCard(cardId);
    if (!cardInfo) return;

    if (targetBoardId === board.id) {
      // Moving within the same board
      const newColumns = board.columns.map((col) => {
        if (col.id === columnId) {
          return { ...col, cards: col.cards.filter((c) => c.id !== cardId) };
        }
        if (col.id === targetColumnId) {
          return { ...col, cards: [...col.cards, cardInfo.card] };
        }
        return col;
      });
      onUpdateBoard({ ...board, columns: newColumns });
    } else {
      // Moving to a different board
      const targetBoard = boards.find((b) => b.id === targetBoardId);
      if (!targetBoard) return;

      // Remove card from current board
      const newCurrentColumns = board.columns.map((col) =>
        col.id === columnId
          ? { ...col, cards: col.cards.filter((c) => c.id !== cardId) }
          : col
      );
      const updatedCurrentBoard = { ...board, columns: newCurrentColumns };

      // Add card to target board
      const newTargetColumns = targetBoard.columns.map((col) =>
        col.id === targetColumnId
          ? { ...col, cards: [...col.cards, cardInfo.card] }
          : col
      );
      const updatedTargetBoard = { ...targetBoard, columns: newTargetColumns };

      // Update both boards
      const newBoards = boards.map((b) => {
        if (b.id === board.id) return updatedCurrentBoard;
        if (b.id === targetBoardId) return updatedTargetBoard;
        return b;
      });
      onUpdateBoards(newBoards);
      onUpdateBoard(updatedCurrentBoard);
    }
  };

  const handleAddColumn = () => {
    if (newColumnTitle.trim()) {
      const newColumn: Column = {
        id: uuidv4(),
        title: newColumnTitle.trim(),
        cards: [],
      };
      onUpdateBoard({ ...board, columns: [...board.columns, newColumn] });
      setNewColumnTitle('');
      setIsAddingColumn(false);
    }
  };

  const handleDeleteColumn = (columnId: string) => {
    const newColumns = board.columns.filter((col) => col.id !== columnId);
    onUpdateBoard({ ...board, columns: newColumns });
  };

  const handleSaveTitle = () => {
    if (editTitle.trim()) {
      onUpdateBoard({ ...board, title: editTitle.trim() });
    }
    setIsEditingTitle(false);
  };

  return (
    <div className="h-screen flex flex-col trello-board-bg">
      {/* Header */}
      <div className="bg-black/20 backdrop-blur-sm px-4 py-3 flex items-center gap-4">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-white/90 hover:text-white transition-colors"
        >
          <Home className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2">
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
              className="bg-white/20 text-white px-3 py-1 rounded text-lg font-bold focus:outline-none focus:ring-2 focus:ring-white/50"
            />
          ) : (
            <h1
              className="text-white text-lg font-bold cursor-pointer hover:bg-white/10 px-3 py-1 rounded transition-colors"
              onClick={() => setIsEditingTitle(true)}
            >
              {board.title}
            </h1>
          )}
        </div>
        <button
          onClick={() => setShowImgbbSettings(true)}
          className="mr-auto flex items-center gap-2 text-white/80 hover:text-white bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-sm transition-colors"
          title="إعداد مفتاح ImgBB لرفع الصور"
        >
          <ImagePlus className="w-4 h-4" />
          <span>صور المهام (ImgBB)</span>
        </button>
      </div>

      {/* Board Content */}
      <div className="flex-1 overflow-x-auto p-4">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
        >
          <div className="flex gap-4 h-full items-start">
            {board.columns.map((column) => (
              <div key={column.id} className="relative">
                <div className="absolute top-1 right-1 z-10">
                  <button
                    onClick={() => handleDeleteColumn(column.id)}
                    className="opacity-0 hover:opacity-100 p-1 hover:bg-red-100 rounded transition-all group/btn"
                    title="حذف القائمة"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-gray-400 group-hover/btn:text-red-500" />
                  </button>
                </div>
                <DroppableColumn
                  column={column}
                  onAddCard={handleAddCard}
                  onDeleteCard={handleDeleteCard}
                  onMoveCard={handleMoveCard}
                  onUpdateCard={handleUpdateCard}
                  onUpdateColumn={handleUpdateColumn}
                  onOpenCardDetails={(cardId) => setSelectedCardId(cardId)}
                  boards={boards}
                  currentBoardId={board.id}
                />
              </div>
            ))}

            {/* Add Column */}
            <div className="min-w-[272px] max-w-[272px]">
              {isAddingColumn ? (
                <div className="bg-gray-100 rounded-xl p-3 space-y-2">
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
                    className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    autoFocus
                  />
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleAddColumn}
                      className="bg-blue-600 text-white px-4 py-1.5 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
                    >
                      إضافة قائمة
                    </button>
                    <button
                      onClick={() => {
                        setIsAddingColumn(false);
                        setNewColumnTitle('');
                      }}
                      className="p-1.5 hover:bg-gray-200 rounded-lg transition-colors"
                    >
                      <X className="w-4 h-4 text-gray-600" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setIsAddingColumn(true)}
                  className="w-full flex items-center gap-2 p-3 bg-white/20 hover:bg-white/30 backdrop-blur-sm text-white rounded-xl transition-colors"
                >
                  <Plus className="w-5 h-5" />
                  <span className="font-medium">إضافة قائمة جديدة</span>
                </button>
              )}
            </div>
          </div>

          <DragOverlay>
            {activeCard ? <CardOverlay card={activeCard} /> : null}
          </DragOverlay>
        </DndContext>
      </div>

      {showImgbbSettings && (
        <ImgbbSettingsModal onClose={() => setShowImgbbSettings(false)} />
      )}

      {selectedCardInfo && (
        <TaskDetailsModal
          card={selectedCardInfo.card}
          columnTitle={selectedColumnTitle}
          onUpdateCard={(updates) =>
            handleUpdateCard(selectedCardInfo.card.id, selectedCardInfo.columnId, updates)
          }
          onDelete={() => {
            handleDeleteCard(selectedCardInfo.card.id, selectedCardInfo.columnId);
            setSelectedCardId(null);
          }}
          onClose={() => setSelectedCardId(null)}
        />
      )}
    </div>
  );
}

// Board Card for Home Screen
function BoardCard({
  board,
  onClick,
  onDelete,
}: {
  board: Board;
  onClick: () => void;
  onDelete: () => void;
}) {
  const totalCards = board.columns.reduce((acc, col) => acc + col.cards.length, 0);
  const colors = [
    'from-blue-500 to-purple-600',
    'from-green-400 to-teal-600',
    'from-orange-400 to-red-500',
    'from-pink-400 to-purple-600',
    'from-cyan-400 to-blue-600',
    'from-yellow-400 to-orange-500',
  ];
  const colorIndex = board.id.charCodeAt(0) % colors.length;

  return (
    <div
      onClick={onClick}
      className={`bg-gradient-to-br ${colors[colorIndex]} rounded-xl p-5 cursor-pointer hover:scale-105 transition-all duration-200 shadow-lg hover:shadow-xl relative group`}
    >
      <button
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 p-1.5 bg-black/20 hover:bg-black/40 rounded-full transition-all"
      >
        <Trash2 className="w-4 h-4 text-white" />
      </button>
      <div className="flex items-center gap-2 mb-3">
        <Layers className="w-5 h-5 text-white/80" />
        <h3 className="text-white font-bold text-lg truncate">{board.title}</h3>
      </div>
      <div className="flex items-center gap-3 text-white/70 text-sm">
        <span>{board.columns.length} قوائم</span>
        <span>•</span>
        <span>{totalCards} مهام</span>
      </div>
    </div>
  );
}

// Home Screen
function HomeScreen({
  boards,
  onSelectBoard,
  onCreateBoard,
  onDeleteBoard,
}: {
  boards: Board[];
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
    <div className="min-h-screen bg-[#222222]">
      {/* Header */}
      <header className="bg-[#2d2d2d] shadow-sm border-b border-[#3a3a3a]">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 p-2 rounded-lg">
              <BoardIcon className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-white">TaskFlow</h1>
          </div>
          <button
            onClick={() => setIsCreating(true)}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            لوحة جديدة
          </button>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-7xl mx-auto px-4 py-8">
        <div className="mb-6">
          <h2 className="text-xl font-semibold text-white mb-1">لوحات العمل</h2>
          <p className="text-gray-400 text-sm">إدارة مشاريعك ومهامك بسهولة</p>
        </div>

        {/* Create Board Form */}
        {isCreating && (
          <div className="mb-6 bg-[#2d2d2d] rounded-xl p-4 shadow-sm border border-[#3a3a3a]">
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
                placeholder="أدخل اسم اللوحة..."
                className="flex-1 p-3 border border-[#3a3a3a] rounded-lg text-sm bg-[#1a1a1a] text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              />
              <button
                onClick={handleCreate}
                className="bg-blue-600 text-white px-6 py-3 rounded-lg font-medium hover:bg-blue-700 transition-colors"
              >
                إنشاء
              </button>
              <button
                onClick={() => {
                  setIsCreating(false);
                  setNewBoardTitle('');
                }}
                className="p-2 hover:bg-[#3a3a3a] rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
          </div>
        )}

        {/* Boards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {boards.map((board) => (
            <BoardCard
              key={board.id}
              board={board}
              onClick={() => onSelectBoard(board.id)}
              onDelete={() => onDeleteBoard(board.id)}
            />
          ))}
        </div>

        {boards.length === 0 && !isCreating && (
          <div className="text-center py-16">
            <BoardIcon className="w-16 h-16 text-gray-600 mx-auto mb-4" />
            <h3 className="text-xl font-medium text-gray-300 mb-2">لا توجد لوحات بعد</h3>
            <p className="text-gray-500 mb-4">أنشئ لوحة جديدة لبدء إدارة مهامك</p>
            <button
              onClick={() => setIsCreating(true)}
              className="bg-blue-600 text-white px-6 py-3 rounded-lg font-medium hover:bg-blue-700 transition-colors inline-flex items-center gap-2"
            >
              <Plus className="w-5 h-5" />
              إنشاء لوحة
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

// Main App
export default function App() {
  const [boards, setBoards] = useState<Board[]>(createInitialData);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);

  // Save to localStorage
  useEffect(() => {
    localStorage.setItem('trello-boards', JSON.stringify(boards));
  }, [boards]);

  const handleCreateBoard = (title: string) => {
    const newBoard: Board = {
      id: uuidv4(),
      title,
      columns: [],
      createdAt: new Date().toISOString(),
    };
    setBoards([...boards, newBoard]);
  };

  const handleDeleteBoard = (boardId: string) => {
    setBoards(boards.filter((b) => b.id !== boardId));
    if (activeBoardId === boardId) {
      setActiveBoardId(null);
    }
  };

  const handleUpdateBoard = (updatedBoard: Board) => {
    setBoards(boards.map((b) => (b.id === updatedBoard.id ? updatedBoard : b)));
  };

  const activeBoard = boards.find((b) => b.id === activeBoardId);

  if (activeBoard) {
    return (
      <BoardView
        board={activeBoard}
        boards={boards}
        onUpdateBoard={handleUpdateBoard}
        onUpdateBoards={setBoards}
        onBack={() => setActiveBoardId(null)}
      />
    );
  }

  return (
    <HomeScreen
      boards={boards}
      onSelectBoard={setActiveBoardId}
      onCreateBoard={handleCreateBoard}
      onDeleteBoard={handleDeleteBoard}
    />
  );
}
