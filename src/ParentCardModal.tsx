import { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Trash2,
  FolderTree,
  Kanban,
  Users,
  Eye,
  EyeOff,
  Check,
  Search,
  Sparkles,
  Layers,
  Phone,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import type {
  FirestoreBoardRecord,
  ManagedUserRecord,
  DepartmentRecord,
  VisibilityMode,
} from './firebase';

export interface ParentCardModalData {
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high';
  clientPhone?: string;
  subTasks: string[];
  targetBoardIds: string[];
  visibilityMode: VisibilityMode;
  allowedUserIds: string[];
  deniedUserIds: string[];
  allowedDepartmentIds: string[];
}

interface ParentCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentBoardId?: string;
  boards: FirestoreBoardRecord[];
  users: ManagedUserRecord[];
  departments: DepartmentRecord[];
  isClients?: boolean;
  onSubmit: (data: ParentCardModalData) => Promise<void>;
}

export function ParentCardModal({
  isOpen,
  onClose,
  currentBoardId,
  boards,
  users,
  departments,
  isClients,
  onSubmit,
}: ParentCardModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [clientPhone, setClientPhone] = useState('');
  const [subTasks, setSubTasks] = useState<string[]>(['']);
  const [selectedBoardIds, setSelectedBoardIds] = useState<string[]>(
    currentBoardId ? [currentBoardId] : (boards[0] ? [boards[0].id] : [])
  );

  const [visibilityMode, setVisibilityMode] = useState<VisibilityMode>('system');
  const [allowedUserIds, setAllowedUserIds] = useState<string[]>([]);
  const [deniedUserIds, setDeniedUserIds] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle('');
      setDescription('');
      setPriority('medium');
      setClientPhone('');
      setSubTasks(['']);
      setSelectedBoardIds(
        currentBoardId ? [currentBoardId] : boards[0] ? [boards[0].id] : []
      );
      setVisibilityMode('system');
      setAllowedUserIds([]);
      setDeniedUserIds([]);
      setUserSearch('');
      setErrorMsg(null);
      setSubmitting(false);
    }
  }, [isOpen, currentBoardId, boards]);

  if (!isOpen) return null;

  const handleAddSubTaskField = () => {
    setSubTasks((prev) => [...prev, '']);
  };

  const handleSubTaskChange = (index: number, val: string) => {
    setSubTasks((prev) => {
      const copy = [...prev];
      copy[index] = val;
      return copy;
    });
  };

  const handleRemoveSubTask = (index: number) => {
    setSubTasks((prev) => prev.filter((_, i) => i !== index));
  };

  const toggleBoardSelection = (boardId: string) => {
    setSelectedBoardIds((prev) => {
      if (prev.includes(boardId)) {
        if (prev.length === 1) return prev; // Keep at least one
        return prev.filter((id) => id !== boardId);
      }
      return [...prev, boardId];
    });
  };

  const toggleUserAllowed = (uid: string) => {
    setAllowedUserIds((prev) => {
      if (prev.includes(uid)) return prev.filter((id) => id !== uid);
      return [...prev, uid];
    });
    // Remove from denied if it was there
    setDeniedUserIds((prev) => prev.filter((id) => id !== uid));
  };

  const toggleUserDenied = (uid: string) => {
    setDeniedUserIds((prev) => {
      if (prev.includes(uid)) return prev.filter((id) => id !== uid);
      return [...prev, uid];
    });
    // Remove from allowed if it was there
    setAllowedUserIds((prev) => prev.filter((id) => id !== uid));
  };

  const filteredUsers = users.filter((u) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q)
    );
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('يرجى كتابة عنوان الكارت الأب');
      return;
    }
    if (selectedBoardIds.length === 0) {
      setErrorMsg('يرجى تحديد لوحة عمل واحدة على الأقل');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const cleanSubTasks = subTasks.map((s) => s.trim()).filter(Boolean);
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        priority,
        clientPhone: clientPhone.trim() || undefined,
        subTasks: cleanSubTasks,
        targetBoardIds: selectedBoardIds,
        visibilityMode,
        allowedUserIds,
        deniedUserIds,
        allowedDepartmentIds: [],
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء إنشاء الكارت');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[85] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm"
        onClick={() => !submitting && onClose()}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="bg-[#242424] border border-[#3E3E3E] rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
        >
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-[#333333] flex items-center justify-between bg-[#202020]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/40 text-blue-400 flex items-center justify-center">
                <FolderTree className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                  <span>إضافة كارت أب متقدم</span>
                  <span className="text-[10px] bg-blue-500/20 text-blue-300 border border-blue-500/35 px-2 py-0.5 rounded-full">
                    متعدد البوردات والصلاحيات
                  </span>
                </h3>
                <p className="text-xs text-gray-400">
                  كارت رئيسي يحمل مهمات فرعية، مع تحديد البوردات والمستخدمين المصرح لهم
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              disabled={submitting}
              className="p-1.5 rounded-xl hover:bg-[#333333] text-gray-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form Body */}
          <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1 scrollbar-thin">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-300">
                {errorMsg}
              </div>
            )}

            {/* Basic Info */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-200 mb-1.5">
                  عنوان الكارت الأب / المهمة الرئيسية <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: إطلاق النسخة التجريبية للمشروع الجديد..."
                  className="w-full px-3.5 py-2.5 bg-[#1A1A1A] border border-[#3E3E3E] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 font-medium"
                />
              </div>

              {isClients && (
                <div>
                  <label className="block text-xs font-bold text-gray-200 mb-1.5">
                    رقم تليفون العميل (اختياري)
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-amber-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="tel"
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      placeholder="01012345678"
                      dir="ltr"
                      className="w-full pr-9 pl-3 py-2 bg-[#1A1A1A] border border-[#3E3E3E] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-amber-500 font-mono"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-200 mb-1.5">
                  وصف الكارت الأب وتفاصيله
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="أدخل ملاحظات، تعليمات، أو تفاصيل المهمة الكبرى..."
                  className="w-full px-3.5 py-2 bg-[#1A1A1A] border border-[#3E3E3E] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 resize-none leading-relaxed"
                />
              </div>

              {/* Priority */}
              <div>
                <label className="block text-xs font-bold text-gray-200 mb-1.5">الأولوية</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPriority('low')}
                    className={`py-1.5 px-3 rounded-xl text-xs font-bold border transition-colors ${
                      priority === 'low'
                        ? 'bg-blue-500/20 text-blue-300 border-blue-500/50'
                        : 'bg-[#1A1A1A] text-gray-400 border-[#383838]'
                    }`}
                  >
                    منخفضة
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriority('medium')}
                    className={`py-1.5 px-3 rounded-xl text-xs font-bold border transition-colors ${
                      priority === 'medium'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                        : 'bg-[#1A1A1A] text-gray-400 border-[#383838]'
                    }`}
                  >
                    متوسطة
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriority('high')}
                    className={`py-1.5 px-3 rounded-xl text-xs font-bold border transition-colors ${
                      priority === 'high'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                        : 'bg-[#1A1A1A] text-gray-400 border-[#383838]'
                    }`}
                  >
                    عاجلة / قصوى
                  </button>
                </div>
              </div>
            </div>

            {/* 1. Multi-Board Selection Section */}
            <div className="p-4 rounded-xl bg-[#1C1C1C] border border-[#383838] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-400" />
                  <span className="text-xs font-bold text-white">الظهور في لوحات العمل (Multi-Board):</span>
                </div>
                <span className="text-[11px] text-blue-400 font-mono">
                  {selectedBoardIds.length} بورد محدد
                </span>
              </div>
              <p className="text-[11px] text-gray-400">
                اختر البوردات التي سيظهر فيها هذا الكارت الأب. يمكنك إضافته لبورد واحدة أو عدة بوردات معاً وسيتم مزامنة المحتوى تلقائياً.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {boards.map((b) => {
                  const isChecked = selectedBoardIds.includes(b.id);
                  return (
                    <div
                      key={b.id}
                      onClick={() => toggleBoardSelection(b.id)}
                      className={`p-2.5 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition-all ${
                        isChecked
                          ? 'bg-blue-600/15 border-blue-500 text-white'
                          : 'bg-[#161616] border-[#333333] text-gray-300 hover:border-[#4E4E4E]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Kanban className="w-4 h-4 text-gray-400 flex-shrink-0" />
                        <span className="text-xs font-medium truncate">{b.title}</span>
                      </div>
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center border ${
                          isChecked
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'border-gray-500'
                        }`}
                      >
                        {isChecked && <Check className="w-3 h-3" />}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. User Visibility Selection Section */}
            <div className="p-4 rounded-xl bg-[#1C1C1C] border border-[#383838] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-purple-400" />
                  <span className="text-xs font-bold text-white">تحديد من يرى الكارت الأب من المستخدمين:</span>
                </div>
                <div className="flex gap-1 bg-[#141414] p-1 rounded-lg border border-[#333333]">
                  <button
                    type="button"
                    onClick={() => {
                      setVisibilityMode('system');
                      setAllowedUserIds([]);
                      setDeniedUserIds([]);
                    }}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                      visibilityMode === 'system'
                        ? 'bg-purple-600 text-white'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    الجميع
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibilityMode('restricted')}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                      visibilityMode === 'restricted'
                        ? 'bg-purple-600 text-white'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    مخصص لمستخدمين
                  </button>
                </div>
              </div>

              {visibilityMode === 'system' && (
                <div className="p-3 rounded-lg bg-[#161616] border border-[#303030] text-xs text-gray-300 flex items-center gap-2">
                  <Eye className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    ظاهر لجميع المصرح لهم في البوردات المختارة، ويمكنك حجب/حذف الكارت من مستخدمين محددين بالأسفل.
                  </span>
                </div>
              )}

              <div className="space-y-2.5 pt-1">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="بحث عن مستخدم بالاسم أو الإيميل..."
                    className="w-full pr-8 pl-3 py-1.5 bg-[#141414] border border-[#333333] rounded-lg text-xs text-white placeholder-gray-500 focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div className="max-h-48 overflow-y-auto space-y-1.5 scrollbar-thin pl-1">
                  {filteredUsers.filter((u) => u.role !== 'admin').length === 0 ? (
                    <div className="text-center py-3 text-[11px] text-gray-500">
                      لا يوجد مستخدمون غير المدير حالياً
                    </div>
                  ) : (
                    filteredUsers
                      .filter((u) => u.role !== 'admin')
                      .map((u) => {
                        const isAllowed = allowedUserIds.includes(u.uid);
                        const isDenied = deniedUserIds.includes(u.uid);
                        return (
                          <div
                            key={u.uid}
                            className="p-2 rounded-lg bg-[#161616] border border-[#333333] flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                                <span>{u.displayName}</span>
                                <span className="text-[10px] text-gray-400">({u.role})</span>
                              </div>
                              <div className="text-[10px] text-gray-400 truncate" dir="ltr">
                                {u.email}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {visibilityMode === 'restricted' && (
                                <button
                                  type="button"
                                  onClick={() => toggleUserAllowed(u.uid)}
                                  className={`px-2.5 py-1 rounded text-[10px] font-bold border transition-colors flex items-center gap-1 ${
                                    isAllowed
                                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                      : 'bg-[#222222] text-gray-400 border-[#383838] hover:text-white'
                                  }`}
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>يظهر له</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => toggleUserDenied(u.uid)}
                                className={`px-2.5 py-1 rounded text-[10px] font-bold border transition-colors flex items-center gap-1 ${
                                  isDenied
                                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                    : 'bg-[#222222] text-gray-400 border-[#383838] hover:text-white'
                                }`}
                              >
                                <EyeOff className="w-3 h-3" />
                                <span>{isDenied ? 'محجوب عنه' : 'إخفاء / حذف عنه'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })
                  )}
                </div>
              </div>
            </div>

            {/* 3. Sub-Tasks (المهام الفرعية بالداخل) */}
            <div className="p-4 rounded-xl bg-[#1C1C1C] border border-[#383838] space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-white flex items-center gap-1.5">
                  <FolderTree className="w-4 h-4 text-amber-400" />
                  <span>المهام الفرعية داخل الكارت الأب (اختياري):</span>
                </label>
                <button
                  type="button"
                  onClick={handleAddSubTaskField}
                  className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة مهمة فرعية</span>
                </button>
              </div>

              <div className="space-y-2">
                {subTasks.map((task, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-xs text-gray-500 font-mono w-4 text-center">{idx + 1}</span>
                    <input
                      type="text"
                      value={task}
                      onChange={(e) => handleSubTaskChange(idx, e.target.value)}
                      placeholder={`مهمة فرعية ${idx + 1}...`}
                      className="flex-1 px-3 py-1.5 bg-[#141414] border border-[#383838] rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                    {subTasks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSubTask(idx)}
                        className="p-1.5 hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#333333]">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-[#444444] text-xs font-medium text-gray-300 hover:bg-[#2A2A2A] transition-colors"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submitting || !title.trim()}
                className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-lg shadow-blue-600/30 flex items-center gap-2 disabled:opacity-40"
              >
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>{submitting ? 'جاري الإنشاء والمزامنة...' : 'إنشاء الكارت الأب وتعميمه'}</span>
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
