import { useState, useEffect } from 'react';
import {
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
  ArrowRight,
} from 'lucide-react';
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
  departments: _departments,
  isClients,
  onSubmit,
}: ParentCardModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [clientPhone, setClientPhone] = useState('');
  const [subTasks, setSubTasks] = useState<string[]>(['']);
  const [selectedBoardIds, setSelectedBoardIds] = useState<string[]>(
    currentBoardId ? [currentBoardId] : boards[0] ? [boards[0].id] : []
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
      window.scrollTo({ top: 0, behavior: 'smooth' });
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
        if (prev.length === 1) return prev;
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
    setDeniedUserIds((prev) => prev.filter((id) => id !== uid));
  };

  const toggleUserDenied = (uid: string) => {
    setDeniedUserIds((prev) => {
      if (prev.includes(uid)) return prev.filter((id) => id !== uid);
      return [...prev, uid];
    });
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
    <div className="min-h-screen bg-transparent text-white flex flex-col">
      {/* Sticky Top Page Header */}
      <header className="sticky top-0 z-30 bg-[#242424]/95 backdrop-blur-md border-b border-[#333333] px-4 sm:px-8 md:pl-20 py-3.5 sm:py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors shrink-0"
            >
              <ArrowRight className="w-4 h-4 text-blue-400" />
              <span>رجوع</span>
            </button>
            <div className="h-6 w-px bg-[#383838] hidden sm:block" />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white truncate">
                إضافة كارت أب متقدم
              </h1>
              <p className="text-xs text-gray-400 truncate hidden sm:block">
                كارت رئيسي يحمل مهمات فرعية، مع تحديد البوردات والمستخدمين المصرح لهم
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting || !title.trim()}
            onClick={(e) => void handleSubmit(e)}
            className="min-h-[40px] px-4 sm:px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold transition-colors flex items-center gap-2 disabled:opacity-40 shrink-0"
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span className="hidden sm:inline">
              {submitting ? 'جاري الإنشاء...' : 'إنشاء الكارت الأب'}
            </span>
            <span className="sm:hidden">{submitting ? 'جاري...' : 'إنشاء'}</span>
          </button>
        </div>
      </header>

      {/* Main Dedicated Page Body */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 md:pl-20 py-6 sm:py-8 pb-28 md:pb-12">
        <form onSubmit={handleSubmit} className="space-y-6">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs sm:text-sm text-rose-200">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
            {/* Primary Column: Basic Info & Subtasks */}
            <div className="space-y-6 min-w-0">
              <section className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-6 space-y-4">
                <div className="flex items-center gap-2 text-sm font-bold text-white border-b border-[#333333] pb-3">
                  <FolderTree className="w-4 h-4 text-blue-400" />
                  <span>بيانات الكارت الأب الأساسية</span>
                </div>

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
                    className="w-full px-3.5 py-3 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 font-medium"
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
                        className="w-full pr-10 pl-3 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-amber-500 font-mono"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-gray-200 mb-1.5">
                    وصف الكارت الأب وتفاصيله
                  </label>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="أدخل ملاحظات، تعليمات، أو تفاصيل المهمة الكبرى..."
                    className="w-full px-3.5 py-3 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 resize-y leading-relaxed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-200 mb-2">الأولوية</label>
                  <div className="grid grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setPriority('low')}
                      className={`min-h-[42px] py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                        priority === 'low'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                          : 'bg-[#1C1C1C] text-gray-400 border-[#404040] hover:text-white'
                      }`}
                    >
                      منخفضة
                    </button>
                    <button
                      type="button"
                      onClick={() => setPriority('medium')}
                      className={`min-h-[42px] py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                        priority === 'medium'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                          : 'bg-[#1C1C1C] text-gray-400 border-[#404040] hover:text-white'
                      }`}
                    >
                      متوسطة
                    </button>
                    <button
                      type="button"
                      onClick={() => setPriority('high')}
                      className={`min-h-[42px] py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                        priority === 'high'
                          ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                          : 'bg-[#1C1C1C] text-gray-400 border-[#404040] hover:text-white'
                      }`}
                    >
                      عاجلة / قصوى
                    </button>
                  </div>
                </div>
              </section>

              {/* Sub-Tasks Section */}
              <section className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#333333] pb-3">
                  <label className="text-sm font-bold text-white flex items-center gap-2">
                    <FolderTree className="w-4 h-4 text-amber-400" />
                    <span>المهام الفرعية داخل الكارت الأب (اختياري)</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleAddSubTaskField}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-xs text-blue-300 flex items-center gap-1.5 font-bold transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة مهمة فرعية</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {subTasks.map((task, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 font-mono tabular-nums w-6 text-center shrink-0">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        value={task}
                        onChange={(e) => handleSubTaskChange(idx, e.target.value)}
                        placeholder={`مهمة فرعية ${idx + 1}...`}
                        className="flex-1 min-w-0 px-3.5 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                      />
                      {subTasks.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveSubTask(idx)}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 rounded-xl transition-colors shrink-0"
                          title="حذف المهمة الفرعية"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Secondary Column: Multi-Board & User Visibility */}
            <div className="space-y-6 min-w-0">
              {/* 1. Multi-Board Selection */}
              <section className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-blue-400 shrink-0" />
                    <span className="text-sm font-bold text-white">الظهور في اللوحات</span>
                  </div>
                  <span className="text-xs text-blue-400 font-mono tabular-nums">
                    {selectedBoardIds.length} محدد
                  </span>
                </div>
                <p className="text-xs text-gray-400 leading-relaxed">
                  اختر لوحة واحدة أو أكثر ليظهر فيها هذا الكارت الأب وتتم مزامنة تعديلاته تلقائياً.
                </p>

                <div className="space-y-2 max-h-60 overflow-y-auto scrollbar-thin pl-1">
                  {boards.map((b) => {
                    const isChecked = selectedBoardIds.includes(b.id);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => toggleBoardSelection(b.id)}
                        className={`w-full min-h-[44px] p-3 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition-all text-right ${
                          isChecked
                            ? 'bg-blue-600/15 border-blue-500 text-white'
                            : 'bg-[#1C1C1C] border-[#3E3E3E] text-gray-300 hover:border-[#555555]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Kanban className="w-4 h-4 text-gray-400 shrink-0" />
                          <span className="text-xs sm:text-sm font-medium truncate">{b.title}</span>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
                            isChecked
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'border-gray-500'
                          }`}
                        >
                          {isChecked && <Check className="w-3.5 h-3.5" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 2. User Visibility Selection */}
              <section className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-purple-400 shrink-0" />
                    <span className="text-sm font-bold text-white">صلاحية الرؤية للمستخدمين</span>
                  </div>
                  <div className="flex gap-1 bg-[#1C1C1C] p-1 rounded-xl border border-[#3E3E3E]">
                    <button
                      type="button"
                      onClick={() => {
                        setVisibilityMode('system');
                        setAllowedUserIds([]);
                        setDeniedUserIds([]);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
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
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                        visibilityMode === 'restricted'
                          ? 'bg-purple-600 text-white'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      مخصص
                    </button>
                  </div>
                </div>

                {visibilityMode === 'system' && (
                  <div className="p-3 rounded-xl bg-[#1C1C1C] border border-[#3E3E3E] text-xs text-gray-300 flex items-start gap-2 leading-relaxed">
                    <Eye className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      ظاهر لجميع المصرح لهم في اللوحات المختارة، ويمكنك إخفاؤه عن مستخدمين محددين بالأسفل.
                    </span>
                  </div>
                )}

                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="بحث عن مستخدم بالاسم أو الإيميل..."
                    className="w-full pr-9 pl-3 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div className="max-h-64 overflow-y-auto space-y-2 scrollbar-thin pl-1">
                  {filteredUsers.filter((u) => u.role !== 'admin').length === 0 ? (
                    <div className="text-center py-4 text-xs text-gray-500">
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
                            className="p-2.5 rounded-xl bg-[#1C1C1C] border border-[#3E3E3E] flex flex-col gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">
                                {u.displayName}
                              </div>
                              <div className="text-[11px] text-gray-400 truncate" dir="ltr">
                                {u.email}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                              {visibilityMode === 'restricted' && (
                                <button
                                  type="button"
                                  onClick={() => toggleUserAllowed(u.uid)}
                                  className={`flex-1 min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors flex items-center justify-center gap-1 ${
                                    isAllowed
                                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                      : 'bg-[#262626] text-gray-400 border-[#404040] hover:text-white'
                                  }`}
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>يظهر له</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => toggleUserDenied(u.uid)}
                                className={`flex-1 min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors flex items-center justify-center gap-1 ${
                                  isDenied
                                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                    : 'bg-[#262626] text-gray-400 border-[#404040] hover:text-white'
                                }`}
                              >
                                <EyeOff className="w-3.5 h-3.5" />
                                <span>{isDenied ? 'محجوب عنه' : 'إخفاء عنه'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })
                  )}
                </div>
              </section>
            </div>
          </div>

          {/* Bottom Submit Bar */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-4 border-t border-[#333333]">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-sm font-medium text-gray-200 hover:text-white transition-colors"
            >
              إلغاء والعودة
            </button>
            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-all flex items-center justify-center gap-2 disabled:opacity-40"
            >
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>{submitting ? 'جاري الإنشاء والمزامنة...' : 'إنشاء الكارت الأب وتعميمه'}</span>
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
