import React, { useState, useRef, useMemo } from 'react';
import {
  ArrowRight,
  Hash,
  User,
  Search,
  ChevronDown,
  ChevronUp,
  UploadCloud,
  Mic,
  Square,
  Trash2,
  Ruler,
  Layers,
  Settings,
  Save,
  Send,
  FileText,
  ExternalLink,
  CheckCircle2,
  Plus,
  X,
  Loader2,
  Volume2,
  Image as ImageIcon,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import {
  PAPER_MATERIALS_LIST,
  saveFinishingCategoryInFirestore,
  deleteFinishingCategoryFromFirestore,
  type CardModel,
  type FinishingCategoryRecord,
  type ManagedUserRecord,
  type DepartmentRecord,
  type FirestoreBoardRecord,
  type OrderReferenceFile,
  type OrderSpecs,
} from './firebase';
import { uploadFileToGofile } from './gofileService';
import { AdaptiveCardImage } from './AdaptiveCardImage';

interface SalesTaskPageProps {
  isOpen: boolean;
  onClose: () => void;
  isAdmin: boolean;
  currentUserUid: string;
  currentUserName: string;
  clientsList: CardModel[];
  finishingCategories: FinishingCategoryRecord[];
  managedUsers: ManagedUserRecord[];
  departments: DepartmentRecord[];
  boards: FirestoreBoardRecord[];
  initialMode?: 'create_task' | 'manage_finishings';
  onSaveDraft: (card: CardModel) => Promise<void>;
  onSendToDesigner: (card: CardModel, designer: { uid: string; displayName: string }) => Promise<void>;
}

export const SalesTaskPage: React.FC<SalesTaskPageProps> = ({
  isOpen,
  onClose,
  isAdmin,
  currentUserUid,
  currentUserName,
  clientsList,
  finishingCategories,
  managedUsers,
  departments,
  boards,
  initialMode = 'create_task',
  onSaveDraft,
  onSendToDesigner,
}) => {
  const [activeSubPage, setActiveSubPage] = useState<'create_task' | 'manage_finishings'>(initialMode);

  // 1. Task Title & Client Data
  const [title, setTitle] = useState('');
  const [clientSectionExpanded, setClientSectionExpanded] = useState(true);
  const [clientSearchQuery, setClientSearchQuery] = useState('');
  const [clientDropdownOpen, setClientDropdownOpen] = useState(false);
  const [selectedClientCode, setSelectedClientCode] = useState('');
  const [selectedClientName, setSelectedClientName] = useState('');
  const [selectedClientPhone, setSelectedClientPhone] = useState('');

  // 2. Task Description
  const [description, setDescription] = useState('');

  // 3. Reference Files (Images via ImgBB, PDFs via Gofile) & Voice Recording
  const [referenceFiles, setReferenceFiles] = useState<OrderReferenceFile[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadingProviderLabel, setUploadingProviderLabel] = useState<'ImgBB' | 'Gofile'>('ImgBB');
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Voice Note (MediaRecorder + Gofile)
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [voiceNoteUrl, setVoiceNoteUrl] = useState<string | undefined>(undefined);
  const [voiceNoteGofileUrl, setVoiceNoteGofileUrl] = useState<string | undefined>(undefined);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);

  // 4. Order & Delivery Specs (بيانات الطلب والتسليم)
  const [size, setSize] = useState('');
  const [quantity, setQuantity] = useState('');
  const [printDurationDays, setPrintDurationDays] = useState('');
  const [totalPrice, setTotalPrice] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [paperMaterial, setPaperMaterial] = useState('');
  const [paperDropdownOpen, setPaperDropdownOpen] = useState(false);
  const [showAllPapersPage, setShowAllPapersPage] = useState(false);
  const [paperSearchQuery, setPaperSearchQuery] = useState('');

  // 5. Finishings (التشطيبات — خيار واحد من كل تصنيف)
  const [openFinishingCatIds, setOpenFinishingCatIds] = useState<Record<string, boolean>>({});
  const [selectedFinishings, setSelectedFinishings] = useState<Record<string, string>>({});
  const [extraFinishingNotes, setExtraFinishingNotes] = useState('');

  // 6. Save / Send Mode (طريقة حفظ وإرسال المهمة)
  const [saveMode, setSaveMode] = useState<'draft' | 'send_to_designer'>('draft');
  const [selectedDesignerUid, setSelectedDesignerUid] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Admin Finishings Management State
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryOptionsText, setNewCategoryOptionsText] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [optionInputByCategory, setOptionInputByCategory] = useState<Record<string, string>>({});
  const [savingFinishingCat, setSavingFinishingCat] = useState(false);

  // Filter clients by code or name
  const filteredClients = useMemo(() => {
    const q = clientSearchQuery.trim().toLowerCase();
    if (!q) return clientsList;
    return clientsList.filter(
      (c) =>
        (c.title || '').toLowerCase().includes(q) ||
        (c.clientCode || '').toLowerCase().includes(q) ||
        (c.clientPhone || '').toLowerCase().includes(q)
    );
  }, [clientsList, clientSearchQuery]);

  // Identify available Designers (users in design department or with access to Designers board, fallback to all active users)
  const availableDesigners = useMemo(() => {
    const activeUsers = managedUsers.filter((u) => u.active);
    const designDepts = departments
      .filter((d) => {
        const n = d.name.toLowerCase();
        return d.id === 'dept-design' || n.includes('مصمم') || n.includes('تصميم') || n.includes('design');
      })
      .map((d) => d.id);

    const designersBoard = boards.find((b) => {
      const t = b.title.toLowerCase();
      return b.id === 'board-designers-fixed' || t.includes('مصمم') || t.includes('تصميم') || t.includes('design');
    });

    const matchedDesigners = activeUsers.filter((u) => {
      const inDesignDept = u.departmentIds.some(
        (dId) => designDepts.includes(dId) || dId === 'dept-design' || dId.toLowerCase().includes('design')
      );
      const hasDesignBoardAccess = designersBoard && Boolean(u.boardAccess?.[designersBoard.id]);
      return inDesignDept || hasDesignBoardAccess;
    });

    return matchedDesigners.length > 0 ? matchedDesigners : activeUsers;
  }, [managedUsers, departments, boards]);

  const filteredPaperMaterials = useMemo(() => {
    const q = (showAllPapersPage ? paperSearchQuery : paperMaterial).trim().toLowerCase();
    if (!q) return PAPER_MATERIALS_LIST;
    return PAPER_MATERIALS_LIST.filter((m) => m.toLowerCase().includes(q));
  }, [paperMaterial, paperSearchQuery, showAllPapersPage]);

  if (!isOpen) return null;

  // Handle Reference File Upload (Images via ImgBB, PDFs via Gofile)
  const handleUploadReferenceFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingFile(true);
    setUploadProgress(5);
    setFormError(null);
    try {
      const uploadedItems: OrderReferenceFile[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const isImg =
          file.type.toLowerCase().startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name);
        setUploadingProviderLabel(isImg ? 'ImgBB' : 'Gofile');
        const res = await uploadFileToGofile(file, file.name, (pct) => {
          setUploadProgress(pct);
        });
        uploadedItems.push({
          id: `ref-${uuidv4().slice(0, 8)}`,
          name: res.fileName,
          fileType: res.fileType,
          gofileUrl: res.gofileUrl,
          previewUrl: res.previewUrl,
          size: res.fileSize,
          uploadedAt: res.uploadedAt,
        });
      }
      setReferenceFiles((prev) => [...prev, ...uploadedItems]);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر رفع الملف');
    } finally {
      setUploadingFile(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Handle Voice Note Recording via MediaRecorder + Gofile
  const startVoiceRecording = async () => {
    setFormError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordingTimerRef.current) {
          window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (blob.size === 0) return;
        setUploadingVoice(true);
        try {
          const fileName = `voice-note-${Date.now()}.webm`;
          const res = await uploadFileToGofile(blob, fileName);
          setVoiceNoteUrl(res.previewUrl || URL.createObjectURL(blob));
          setVoiceNoteGofileUrl(res.gofileUrl);
        } catch {
          setVoiceNoteUrl(URL.createObjectURL(blob));
        } finally {
          setUploadingVoice(false);
        }
      };

      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      // If microphone permission is unavailable in iframe, open audio file selector as fallback
      audioFileInputRef.current?.click();
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleAudioFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    setUploadingVoice(true);
    try {
      const res = await uploadFileToGofile(file, file.name);
      setVoiceNoteUrl(res.previewUrl || URL.createObjectURL(file));
      setVoiceNoteGofileUrl(res.gofileUrl);
    } finally {
      setUploadingVoice(false);
      if (audioFileInputRef.current) audioFileInputRef.current.value = '';
    }
  };

  const toggleFinishingCategoryAccordion = (catId: string) => {
    setOpenFinishingCatIds((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const selectFinishingOption = (categoryName: string, option: string) => {
    setSelectedFinishings((prev) => {
      const copy = { ...prev };
      if (copy[categoryName] === option) {
        delete copy[categoryName];
      } else {
        copy[categoryName] = option;
      }
      return copy;
    });
  };

  // Admin: Add new finishing category
  const handleAdminAddFinishingCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !newCategoryName.trim()) return;
    setSavingFinishingCat(true);
    try {
      const options = newCategoryOptionsText
        .split(/[\n,،]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      await saveFinishingCategoryInFirestore(currentUserUid, {
        id: editingCategoryId || undefined,
        name: newCategoryName.trim(),
        options: options.length > 0 ? options : ['خيار افتراضي'],
        order: finishingCategories.length + 1,
      });
      setNewCategoryName('');
      setNewCategoryOptionsText('');
      setEditingCategoryId(null);
    } finally {
      setSavingFinishingCat(false);
    }
  };

  const handleAdminAddOptionToCategory = async (cat: FinishingCategoryRecord) => {
    const newOpt = (optionInputByCategory[cat.id] || '').trim();
    if (!isAdmin || !newOpt) return;
    if (cat.options.includes(newOpt)) return;
    await saveFinishingCategoryInFirestore(currentUserUid, {
      id: cat.id,
      name: cat.name,
      options: [...cat.options, newOpt],
      order: cat.order,
    });
    setOptionInputByCategory((prev) => ({ ...prev, [cat.id]: '' }));
  };

  const handleAdminRemoveOptionFromCategory = async (cat: FinishingCategoryRecord, optToRemove: string) => {
    if (!isAdmin) return;
    await saveFinishingCategoryInFirestore(currentUserUid, {
      id: cat.id,
      name: cat.name,
      options: cat.options.filter((o) => o !== optToRemove),
      order: cat.order,
    });
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError('يرجى كتابة عنوان المهمة أولاً.');
      return;
    }
    if (!description.trim()) {
      setFormError('يرجى كتابة وصف وتفاصيل المهمة المطلوبة من العميل.');
      return;
    }

    let chosenDesigner: { uid: string; displayName: string } | null = null;
    if (saveMode === 'send_to_designer') {
      const found = availableDesigners.find((u) => u.uid === selectedDesignerUid);
      if (!found) {
        setFormError('يرجى اختيار المصمم المحدد من القائمة لإرسال المهمة إليه.');
        return;
      }
      chosenDesigner = { uid: found.uid, displayName: found.displayName };
    }

    setSubmitting(true);
    try {
      const orderSpecs: OrderSpecs = {};
      if (selectedClientName.trim()) orderSpecs.clientName = selectedClientName.trim();
      if (size.trim()) orderSpecs.size = size.trim();
      if (quantity.trim()) orderSpecs.quantity = quantity.trim();
      if (printDurationDays.trim()) orderSpecs.printDurationDays = printDurationDays.trim();
      if (totalPrice.trim()) orderSpecs.totalPrice = totalPrice.trim();
      if (depositAmount.trim()) orderSpecs.depositAmount = depositAmount.trim();
      if (paperMaterial.trim()) orderSpecs.paperMaterial = paperMaterial.trim();
      if (Object.keys(selectedFinishings).length > 0) {
        orderSpecs.selectedFinishings = selectedFinishings;
      }
      if (extraFinishingNotes.trim()) {
        orderSpecs.extraFinishingNotes = extraFinishingNotes.trim();
      }

      const firstImageRef = referenceFiles.find((r) => r.fileType === 'image' && r.previewUrl);
      const cardId = `task-${uuidv4().slice(0, 8)}`;

      const newCard: CardModel = {
        id: cardId,
        syncId: cardId,
        title: title.trim(),
        clientCode: selectedClientCode || undefined,
        clientPhone: selectedClientPhone || undefined,
        description: description.trim(),
        imageUrl: firstImageRef?.previewUrl || undefined,
        checklist: [],
        subCards: [],
        completed: false,
        taskStatus: saveMode === 'draft' ? 'draft' : 'sent_to_designer',
        orderSpecs,
        referenceFiles: referenceFiles.length > 0 ? referenceFiles : undefined,
        voiceNoteUrl,
        voiceNoteGofileUrl,
        createdByUid: currentUserUid,
        createdByName: currentUserName,
        assignedDesignerId: chosenDesigner?.uid,
        assignedDesignerName: chosenDesigner?.displayName,
        visibilityMode: 'restricted',
        allowedDepartmentIds: [],
        deniedDepartmentIds: [],
        allowedUserIds:
          saveMode === 'draft'
            ? [currentUserUid]
            : chosenDesigner
            ? [chosenDesigner.uid, currentUserUid]
            : [currentUserUid],
        deniedUserIds: [],
        createdAt: new Date().toISOString(),
      };

      if (saveMode === 'draft') {
        await onSaveDraft(newCard);
      } else if (chosenDesigner) {
        await onSendToDesigner(newCard, chosenDesigner);
      }
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'حدث خطأ أثناء حفظ المهمة');
    } finally {
      setSubmitting(false);
    }
  };

  // Dedicated Sub-page: Admin Finishings Management (إدارة التشطيبات - للمدير فقط)
  if (activeSubPage === 'manage_finishings' && isAdmin) {
    return (
      <div className="min-h-screen bg-transparent text-white flex flex-col page-enter" dir="rtl">
        <header className="sticky top-0 z-30 bg-[#242424]/95 backdrop-blur-md border-b border-[#333333] px-4 sm:px-8 md:pl-20 py-3.5 sm:py-4">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer shrink-0"
              >
                <ArrowRight size={16} className="text-blue-400" />
                <span>العودة للبورد</span>
              </button>
              <div className="h-6 w-px bg-[#383838] hidden sm:block" />
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
                  <Settings size={18} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-bold text-white truncate">
                    إدارة التشطيبات (صلاحية المدير فقط)
                  </h2>
                  <p className="text-[11px] sm:text-xs text-gray-400 truncate hidden sm:block">
                    أضف أو عدّل تصنيفات التشطيبات والخيارات المتاحة ليختار منها موظفو السيلز عند إنشاء المهام
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveSubPage('create_task')}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer shrink-0"
            >
              <span>صفحة إنشاء مهمة سيلز</span>
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 md:pl-20 py-6 sm:py-8 pb-24 space-y-6">
          {/* Add / Edit Finishing Category Form */}
          <form
            onSubmit={handleAdminAddFinishingCategory}
            className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <h3 className="text-sm font-bold text-amber-400 flex items-center gap-2">
              <Plus size={16} />
              <span>{editingCategoryId ? 'تعديل تصنيف التشطيب' : 'إضافة تصنيف تشطيب جديد'}</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-200 mb-1.5">
                  اسم تصنيف التشطيب *
                </label>
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="مثال: السلوفان، ميتاليز، تكسير، بصمة حرارية..."
                  className="w-full bg-[#1C1C1C] border border-[#444444] rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-200 mb-1.5">
                  الخيارات المتاحة داخل التصنيف (افصل بينها بفاصلة أو سطر جديد)
                </label>
                <input
                  type="text"
                  value={newCategoryOptionsText}
                  onChange={(e) => setNewCategoryOptionsText(e.target.value)}
                  placeholder="مثال: سلوفان مط، سلوفان لامع، سلوفان ناعم"
                  className="w-full bg-[#1C1C1C] border border-[#444444] rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              {editingCategoryId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCategoryId(null);
                    setNewCategoryName('');
                    setNewCategoryOptionsText('');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 text-xs font-bold cursor-pointer"
                >
                  إلغاء التعديل
                </button>
              )}
              <button
                type="submit"
                disabled={savingFinishingCat || !newCategoryName.trim()}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                {savingFinishingCat ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                <span>{editingCategoryId ? 'حفظ التعديلات' : 'إضافة التصنيف'}</span>
              </button>
            </div>
          </form>

          {/* Existing Categories List */}
          <div className="space-y-4">
            {finishingCategories.map((cat) => (
              <div
                key={cat.id}
                className="bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="text-base font-bold text-white">{cat.name}</span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 text-xs font-bold tabular-nums">
                      {cat.options.length} خيارات
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategoryId(cat.id);
                        setNewCategoryName(cat.name);
                        setNewCategoryOptionsText(cat.options.join('، '));
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 text-xs font-bold cursor-pointer"
                    >
                      تعديل الاسم
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteFinishingCategoryFromFirestore(cat.id)}
                      className="p-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-400 transition-colors cursor-pointer"
                      title="حذف التصنيف"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {/* Options chips */}
                <div className="flex flex-wrap gap-2">
                  {cat.options.map((opt) => (
                    <div
                      key={opt}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#1C1C1C] border border-[#444444] text-xs text-gray-200"
                    >
                      <span>{opt}</span>
                      <button
                        type="button"
                        onClick={() => handleAdminRemoveOptionFromCategory(cat, opt)}
                        className="text-gray-400 hover:text-rose-400 cursor-pointer"
                        title="حذف الخيار"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Quick add option to this category */}
                <div className="flex items-center gap-2 pt-3 border-t border-[#333333]">
                  <input
                    type="text"
                    value={optionInputByCategory[cat.id] || ''}
                    onChange={(e) =>
                      setOptionInputByCategory((prev) => ({ ...prev, [cat.id]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAdminAddOptionToCategory(cat);
                      }
                    }}
                    placeholder={`إضافة خيار جديد داخل (${cat.name})...`}
                    className="flex-1 bg-[#1C1C1C] border border-[#444444] rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleAdminAddOptionToCategory(cat)}
                    className="px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold cursor-pointer"
                  >
                    + إضافة خيار
                  </button>
                </div>
              </div>
            ))}
          </div>
        </main>
      </div>
    );
  }

  // Dedicated Sub-page: All 49 Paper Materials Picker
  if (showAllPapersPage) {
    return (
      <div className="min-h-screen bg-transparent text-white flex flex-col page-enter" dir="rtl">
        <header className="sticky top-0 z-30 bg-[#242424]/95 backdrop-blur-md border-b border-[#333333] px-4 sm:px-8 md:pl-20 py-3.5 sm:py-4">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                جميع خيارات خامات الورق المتوفرة ({PAPER_MATERIALS_LIST.length})
              </h2>
              <p className="text-xs text-gray-400 mt-0.5">
                اختر خامة الورق المطلوبة للأوردر أو ابحث عنها بالاسم والجرام
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAllPapersPage(false)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs sm:text-sm font-bold cursor-pointer"
            >
              <ArrowRight size={16} className="text-blue-400" />
              <span>العودة لنموذج المهمة</span>
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 md:pl-20 py-6 sm:py-8 pb-24 space-y-5">
          <div className="relative">
            <Search size={16} className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={paperSearchQuery}
              onChange={(e) => setPaperSearchQuery(e.target.value)}
              placeholder="ابحث عن خامة الورق (مثال: كوشيه 300، دوبلكس، كرافت، استيكر)..."
              className="w-full bg-[#262626] border border-[#444444] rounded-xl pr-11 pl-4 py-3.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {filteredPaperMaterials.map((mat) => {
              const isSelected = paperMaterial === mat;
              return (
                <button
                  key={mat}
                  type="button"
                  onClick={() => {
                    setPaperMaterial(mat);
                    setShowAllPapersPage(false);
                  }}
                  className={`flex items-center justify-between px-4 py-3 rounded-xl border text-right text-xs font-bold transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                      : 'bg-[#262626] border-[#383838] text-gray-200 hover:border-blue-500/50 hover:bg-[#2C2C2C]'
                  }`}
                >
                  <span>{mat}</span>
                  {isSelected && <CheckCircle2 size={15} className="text-blue-400 shrink-0" />}
                </button>
              );
            })}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-transparent text-white flex flex-col page-enter" dir="rtl">
      {/* Sticky Top Header matching HomeScreen */}
      <header className="sticky top-0 z-30 bg-[#242424]/95 backdrop-blur-md border-b border-[#333333] px-4 sm:px-8 md:pl-20 py-3.5 sm:py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer shrink-0"
            >
              <ArrowRight size={16} className="text-blue-400" />
              <span>العودة للبورد</span>
            </button>
            <div className="h-6 w-px bg-[#383838] hidden sm:block" />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white truncate">
                إضافة مهمة سيلز / أوردر جديد
              </h1>
              <p className="text-[11px] sm:text-xs text-gray-400 truncate hidden sm:block">
                أدخل تفاصيل العميل والمواصفات والملفات المرجعية والتشطيبات ثم احفظها كمسودة أو أرسلها للمصمم
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveSubPage('manage_finishings')}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 hover:text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
              >
                <Settings size={14} className="text-amber-300" />
                <span>إدارة التشطيبات</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-6 md:pl-20 py-6 sm:py-8 pb-24">
        {/* Main Card Container matching HomeScreen palette (#262626 / #383838 / #1C1C1C) */}
        <form
          onSubmit={handleSubmitForm}
          className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-7 space-y-6"
        >
          {formError && (
            <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs font-bold flex items-center justify-between">
              <span>{formError}</span>
              <button
                type="button"
                onClick={() => setFormError(null)}
                className="text-rose-300 hover:text-white cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
          )}

          {/* 1. عنوان المهمة * */}
          <div className="space-y-2">
            <label className="block text-sm font-bold text-white">
              عنوان المهمة <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: علبة كرتون مطبوعة 10×15×25 — عميل النور"
              className="w-full bg-[#1C1C1C] border border-[#444444] rounded-xl px-4 py-3.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 transition-colors"
            />
          </div>

          {/* 2. بيانات العميل (اختياري) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white">
                بيانات العميل <span className="text-gray-400 font-normal text-xs">(اختياري)</span>
              </span>
              <span className="text-[11px] text-gray-400">ابحث واختر العميل بالكود أو بالاسم</span>
            </div>

            {/* Collapsible Client Code Trigger Box */}
            <button
              type="button"
              onClick={() => setClientSectionExpanded((prev) => !prev)}
              className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl bg-[#1C1C1C] border border-[#444444] hover:border-[#555555] transition-colors cursor-pointer text-right"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                  <Hash size={17} />
                </div>
                <div>
                  <div className="text-xs sm:text-sm font-bold text-white">
                    كود العميل <span className="text-gray-400 font-normal text-xs">(اختياري)</span>
                  </div>
                  <div className="text-[11px] text-gray-400">
                    اضغط للبحث بكود العميل أو اسم العميل
                  </div>
                </div>
              </div>
              {clientSectionExpanded ? (
                <ChevronUp size={18} className="text-gray-400" />
              ) : (
                <ChevronDown size={18} className="text-gray-400" />
              )}
            </button>

            {clientSectionExpanded && (
              <div className="p-4 rounded-xl bg-[#202020] border border-[#383838] space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-gray-200">
                  <span className="w-6 h-6 rounded-md bg-blue-500/15 text-blue-400 flex items-center justify-center">
                    <User size={14} />
                  </span>
                  <span>اسم أو كود العميل</span>
                  <span className="text-gray-400 font-normal text-[11px]">
                    (ابحث بالاسم أو الكود أو اختر من القائمة)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                  {/* Search / Select Client Dropdown (8 cols) */}
                  <div className="sm:col-span-8 relative">
                    <div className="relative">
                      <Search
                        size={15}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                      />
                      <input
                        type="text"
                        value={clientSearchQuery}
                        onFocus={() => setClientDropdownOpen(true)}
                        onChange={(e) => {
                          setClientSearchQuery(e.target.value);
                          setClientDropdownOpen(true);
                        }}
                        placeholder="ابحث باسم العميل أو كود العميل (مثال: c-5)..."
                        className="w-full bg-[#1C1C1C] border border-[#444444] rounded-xl pr-10 pl-9 py-3 text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => setClientDropdownOpen((o) => !o)}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                      >
                        <ChevronDown size={15} />
                      </button>
                    </div>

                    {clientDropdownOpen && (
                      <div className="mt-1.5 max-h-52 overflow-y-auto rounded-xl bg-[#242424] border border-[#444444] shadow-2xl divide-y divide-[#333333] z-20 relative">
                        {filteredClients.length === 0 ? (
                          <div className="p-3.5 text-center text-xs text-gray-400">
                            لا يوجد عميل مطابق في بورد العملاء — يمكنك كتابة اسم العميل مباشرة
                          </div>
                        ) : (
                          filteredClients.map((client) => (
                            <button
                              key={client.id}
                              type="button"
                              onClick={() => {
                                setSelectedClientCode(client.clientCode || '');
                                setSelectedClientName(client.title);
                                setSelectedClientPhone(client.clientPhone || '');
                                setClientSearchQuery(
                                  `${client.title}${client.clientCode ? ` (${client.clientCode})` : ''}`
                                );
                                setClientDropdownOpen(false);
                              }}
                              className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-[#303030] text-right transition-colors cursor-pointer"
                            >
                              <div>
                                <div className="text-xs font-bold text-white">{client.title}</div>
                                {client.clientPhone && (
                                  <div className="text-[11px] text-gray-400">{client.clientPhone}</div>
                                )}
                              </div>
                              {client.clientCode && (
                                <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-500/35 text-blue-300 text-xs font-mono font-bold">
                                  {client.clientCode}
                                </span>
                              )}
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {/* Auto-displayed Client Code Badge (4 cols) */}
                  <div className="sm:col-span-4 bg-[#1C1C1C] border border-[#444444] rounded-xl px-3.5 py-2.5 text-center">
                    <div className="text-[10px] text-gray-400">الكود الخاص به</div>
                    <div className="text-xs font-bold text-amber-300 mt-0.5 font-mono">
                      {selectedClientCode || 'يظهر تلقائياً'}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 3. وصف وتفاصيل المهمة المطلوبة من العميل * */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-bold text-white">
                وصف وتفاصيل المهمة المطلوبة من العميل <span className="text-rose-500">*</span>
              </label>
              <span className="text-xs text-gray-400 tabular-nums">{description.length} حرف</span>
            </div>
            <textarea
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="اكتب هنا كل التفاصيل التي يحتاجها العميل بوضوح للمصمم: المقاسات، الكميات، الخامات، الألوان، النصوص المطلوب طباعتها، التشطيب، وأي ملاحظات خاصة..."
              className="w-full bg-[#1C1C1C] border border-[#444444] rounded-xl p-4 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 leading-relaxed resize-y"
            />
          </div>

          {/* 4. ملفات مرجعية للمصمم (ريفرانس — صور عبر ImgBB أو PDF عبر Gofile) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <label className="text-sm font-bold text-white">
                ملفات مرجعية للمصمم (ريفرانس — صور أو PDF){' '}
                <span className="text-gray-400 font-normal text-xs">(اختياري)</span>
              </label>
              <span className="text-[11px] text-blue-400 font-semibold">
                الصور عبر ImgBB · ملفات PDF عبر Gofile
              </span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              multiple
              onChange={(e) => handleUploadReferenceFiles(e.target.files)}
              className="hidden"
            />

            <div
              onClick={() => !uploadingFile && fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!uploadingFile) {
                  void handleUploadReferenceFiles(e.dataTransfer.files);
                }
              }}
              className="w-full rounded-2xl border-2 border-dashed border-[#444444] hover:border-blue-500/50 bg-[#1C1C1C]/80 hover:bg-[#222222] p-6 text-center transition-all cursor-pointer"
            >
              {uploadingFile ? (
                <div className="flex flex-col items-center gap-2 py-2">
                  <Loader2 size={28} className="text-blue-400 animate-spin" />
                  <div className="text-sm font-bold text-white">
                    {uploadingProviderLabel === 'ImgBB'
                      ? `جاري رفع الصورة عبر خدمة ImgBB... (${uploadProgress}%)`
                      : `جاري رفع ملف PDF عبر خدمة Gofile... (${uploadProgress}%)`}
                  </div>
                  <div className="w-48 h-1.5 bg-[#303030] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all duration-200"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <div className="w-11 h-11 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center">
                    <UploadCloud size={24} />
                  </div>
                  <div className="text-sm font-bold text-white">
                    اضغط لاختيار صورة أو ملف PDF أو اسحبه هنا
                  </div>
                  <div className="text-xs text-gray-400">
                    يتم رفع الصور عبر ImgBB وملفات الـ PDF عبر Gofile ليتمكن المصمم من معاينتها وتحميلها
                  </div>
                </div>
              )}
            </div>

            {/* Uploaded Reference Files Preview List */}
            {referenceFiles.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {referenceFiles.map((rf) => (
                  <div
                    key={rf.id}
                    className="bg-[#1C1C1C] border border-[#383838] rounded-xl p-3 space-y-2"
                  >
                    {rf.fileType === 'image' && (rf.previewUrl || rf.gofileUrl) && (
                      <AdaptiveCardImage
                        src={rf.previewUrl || rf.gofileUrl}
                        alt={rf.name}
                        containerClassName="rounded-lg max-h-44"
                        maxHeightClass="max-h-44"
                      />
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {rf.fileType === 'image' ? (
                          <ImageIcon size={15} className="text-emerald-400 shrink-0" />
                        ) : (
                          <FileText size={15} className="text-amber-400 shrink-0" />
                        )}
                        <span className="text-xs font-bold text-gray-200 truncate">{rf.name}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {rf.fileType === 'image' ? (
                          /^https?:\/\//i.test(rf.gofileUrl) ? (
                            <a
                              href={rf.gofileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 text-[11px] font-bold flex items-center gap-1"
                            >
                              <span>ImgBB</span>
                              <ExternalLink size={11} />
                            </a>
                          ) : (
                            <span className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold">
                              ImgBB
                            </span>
                          )
                        ) : (
                          <a
                            href={rf.gofileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="px-2 py-1 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-300 hover:bg-blue-500/25 text-[11px] font-bold flex items-center gap-1"
                          >
                            <span>PDF · Gofile</span>
                            <ExternalLink size={11} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setReferenceFiles((prev) => prev.filter((item) => item.id !== rf.id))
                          }
                          className="p-1.5 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Voice Recording Button (إضافة تسجيل صوتي للمصمم أو فريق التنفيذ) */}
            <input
              ref={audioFileInputRef}
              type="file"
              accept="audio/*"
              onChange={(e) => handleAudioFileUpload(e.target.files)}
              className="hidden"
            />

            {!isRecording && !voiceNoteUrl && (
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={startVoiceRecording}
                  disabled={uploadingVoice}
                  className="flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl border border-dashed border-[#444444] bg-[#1C1C1C] hover:bg-[#222222] text-xs sm:text-sm font-bold text-gray-200 transition-colors cursor-pointer"
                >
                  {uploadingVoice ? (
                    <>
                      <Loader2 size={16} className="text-rose-400 animate-spin" />
                      <span>جاري رفع التسجيل الصوتي إلى Gofile...</span>
                    </>
                  ) : (
                    <>
                      <Mic size={16} className="text-rose-400" />
                      <span>إضافة تسجيل صوتي للمصمم أو فريق التنفيذ (ريكورد — اختياري)</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => audioFileInputRef.current?.click()}
                  disabled={uploadingVoice}
                  className="px-3.5 py-3 rounded-xl border border-[#444444] bg-[#2F2F2F] hover:bg-[#383838] text-xs font-bold text-gray-200 cursor-pointer"
                >
                  رفع ملف صوتي
                </button>
              </div>
            )}

            {isRecording && (
              <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-500/35">
                <div className="flex items-center gap-2.5">
                  <span className="w-3 h-3 rounded-full bg-rose-500 animate-ping" />
                  <span className="text-xs sm:text-sm font-bold text-rose-200 tabular-nums">
                    جاري التسجيل الصوتي... ({Math.floor(recordingSeconds / 60)}:
                    {String(recordingSeconds % 60).padStart(2, '0')})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={stopVoiceRecording}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                >
                  <Square size={13} />
                  <span>إيقاف وحفظ عبر Gofile</span>
                </button>
              </div>
            )}

            {voiceNoteUrl && (
              <div className="p-3.5 rounded-xl bg-[#1C1C1C] border border-emerald-500/35 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                    <Volume2 size={15} />
                    <span>تم إرفاق التسجيل الصوتي للمهمة</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {voiceNoteGofileUrl && (
                      <a
                        href={voiceNoteGofileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-300 text-[11px] font-bold flex items-center gap-1"
                      >
                        <span>رابط Gofile</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setVoiceNoteUrl(undefined);
                        setVoiceNoteGofileUrl(undefined);
                      }}
                      className="p-1.5 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                <audio controls src={voiceNoteUrl} className="w-full h-9" />
              </div>
            )}
          </div>

          {/* 5. بيانات الطلب والتسليم */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#202020] border border-[#383838] space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                <Ruler size={19} />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white">بيانات الطلب والتسليم</h3>
                <p className="text-[11px] text-gray-400">
                  المقاس والكمية وخامات الورق ومدة الطباعة بدون التصميم وسعر الأوردر ومبلغ العربون المدفوع من العميل
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* المقاس */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-200">المقاس</label>
                <input
                  type="text"
                  value={size}
                  onChange={(e) => setSize(e.target.value)}
                  placeholder="مثال: 10×15×25 سم"
                  className="w-full bg-[#1C1C1C] border border-[#444444] rounded-xl px-4 py-3 text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* الكمية */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-200">الكمية</label>
                <input
                  type="text"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="مثال: 5000 علبة"
                  className="w-full bg-[#1C1C1C] border border-[#444444] rounded-xl px-4 py-3 text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* مدة الطباعة بدون التصميم (بالأيام) */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-200">
                  مدة الطباعة بدون التصميم (بالأيام)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={printDurationDays}
                    onChange={(e) => setPrintDurationDays(e.target.value)}
                    placeholder="مثال: 5"
                    className="w-full bg-[#1C1C1C] border border-[#444444] rounded-xl pr-4 pl-12 py-3 text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                  />
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">
                    يوم
                  </span>
                </div>
              </div>

              {/* سعر الأوردر (الإجمالي المتفق عليه) */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-200">
                  سعر الأوردر (الإجمالي المتفق عليه)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={totalPrice}
                    onChange={(e) => setTotalPrice(e.target.value)}
                    placeholder="مثال: 2500"
                    className="w-full bg-[#1C1C1C] border border-[#444444] rounded-xl pr-4 pl-12 py-3 text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                  />
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">
                    ج.م
                  </span>
                </div>
              </div>
            </div>

            {/* العربون (المبلغ الذي دفعه العميل) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-start-2">
                <label className="block text-xs font-bold text-gray-200">
                  العربون (المبلغ الذي دفعه العميل)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    placeholder="مثال: 0"
                    className="w-full bg-[#1C1C1C] border border-[#444444] rounded-xl pr-4 pl-12 py-3 text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                  />
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">
                    ج.م
                  </span>
                </div>
              </div>
            </div>

            {/* خامات الورق */}
            <div className="space-y-2 pt-1">
              <label className="block text-xs font-bold text-gray-200">خامات الورق</label>
              <div className="relative">
                <input
                  type="text"
                  value={paperMaterial}
                  onFocus={() => setPaperDropdownOpen(true)}
                  onChange={(e) => {
                    setPaperMaterial(e.target.value);
                    setPaperDropdownOpen(true);
                  }}
                  placeholder="اختر خامة الورق من القائمة أو اكتب خامة أخرى..."
                  className="w-full bg-[#1C1C1C] border border-[#444444] rounded-xl pr-4 pl-24 py-3 text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setPaperDropdownOpen((prev) => !prev)}
                  className="absolute left-2 top-1/2 -translate-y-1/2 flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 text-xs font-bold cursor-pointer"
                >
                  <span>الخيارات</span>
                  <ChevronDown size={13} />
                </button>
              </div>

              {paperDropdownOpen && (
                <div className="max-h-48 overflow-y-auto rounded-xl bg-[#242424] border border-[#444444] divide-y divide-[#333333] shadow-xl">
                  {filteredPaperMaterials.slice(0, 15).map((mat) => (
                    <button
                      key={mat}
                      type="button"
                      onClick={() => {
                        setPaperMaterial(mat);
                        setPaperDropdownOpen(false);
                      }}
                      className="w-full text-right px-4 py-2.5 text-xs font-semibold text-gray-200 hover:bg-[#303030] cursor-pointer flex items-center justify-between"
                    >
                      <span>{mat}</span>
                      {paperMaterial === mat && <CheckCircle2 size={14} className="text-blue-400" />}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowAllPapersPage(true)}
                  className="text-[11px] text-gray-400 hover:text-blue-400 transition-colors cursor-pointer"
                >
                  عرض جميع الخيارات المتوفرة ({PAPER_MATERIALS_LIST.length})
                </button>
              </div>
            </div>

            {/* 6. التشطيبات (اختياري — خيار واحد من كل تصنيف) */}
            <div className="pt-3 border-t border-[#333333] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Layers size={15} className="text-amber-400" />
                    <span className="text-xs sm:text-sm font-bold text-white">
                      التشطيبات (اختياري — خيار واحد من كل تصنيف)
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    افتح كل تصنيف واختر خياراً واحداً فقط من داخل كل تصنيف
                  </p>
                </div>

                {/* ONLY Admin sees "إدارة التشطيبات" */}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setActiveSubPage('manage_finishings')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Settings size={13} className="text-amber-400" />
                    <span>إدارة التشطيبات</span>
                  </button>
                )}
              </div>

              {/* Finishing Category Accordions */}
              <div className="space-y-2.5">
                {finishingCategories.map((cat) => {
                  const isExpanded = Boolean(openFinishingCatIds[cat.id]);
                  const chosenOption = selectedFinishings[cat.name];
                  return (
                    <div
                      key={cat.id}
                      className="rounded-xl bg-[#1C1C1C] border border-[#3E3E3E] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => toggleFinishingCategoryAccordion(cat.id)}
                        className="w-full flex items-center justify-between px-4 py-3.5 text-right hover:bg-[#242424] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-bold text-white">
                            {cat.name}
                          </span>
                          <span className="text-xs text-gray-400 tabular-nums">({cat.options.length})</span>
                          {chosenOption && (
                            <span className="px-2.5 py-0.5 rounded-lg bg-blue-500/20 border border-blue-500/35 text-blue-300 text-[11px] font-bold">
                              {chosenOption}
                            </span>
                          )}
                        </div>
                        {isExpanded ? (
                          <ChevronUp size={16} className="text-gray-400" />
                        ) : (
                          <ChevronDown size={16} className="text-gray-400" />
                        )}
                      </button>

                      {isExpanded && (
                        <div className="px-4 pb-3.5 pt-2 border-t border-[#303030] flex flex-wrap gap-2">
                          {cat.options.map((opt) => {
                            const isPicked = chosenOption === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => selectFinishingOption(cat.name, opt)}
                                className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                                  isPicked
                                    ? 'bg-blue-600/25 border-blue-500 text-blue-200'
                                    : 'bg-[#262626] border-[#404040] text-gray-300 hover:border-[#555555] hover:text-white'
                                }`}
                              >
                                <span
                                  className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                                    isPicked ? 'border-blue-400 bg-blue-500' : 'border-gray-500'
                                  }`}
                                >
                                  {isPicked && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                                </span>
                                <span>{opt}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* تفاصيل تشطيب أخرى / ملاحظات إضافية (اختياري) */}
              <div className="space-y-1.5 pt-2">
                <label className="block text-xs font-bold text-gray-200">
                  تفاصيل تشطيب أخرى / ملاحظات إضافية (اختياري)
                </label>
                <input
                  type="text"
                  value={extraFinishingNotes}
                  onChange={(e) => setExtraFinishingNotes(e.target.value)}
                  placeholder="مثال: تخريم، يد حبل، سلك، أو أي تفاصيل تشطيب إضافية..."
                  className="w-full bg-[#1C1C1C] border border-[#444444] rounded-xl px-4 py-3 text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          {/* 7. طريقة حفظ وإرسال المهمة */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#202020] border border-[#383838] space-y-4">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                طريقة حفظ وإرسال المهمة
              </h3>
              <p className="text-[11px] text-gray-400 mt-0.5">
                اختر حفظها كمسودة خاصة بك أو إرسالها مباشرة إلى مصمم محدد لبدء العمل
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Option 1: حفظ كمسودة */}
              <button
                type="button"
                onClick={() => setSaveMode('draft')}
                className={`p-4 rounded-xl border text-right transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  saveMode === 'draft'
                    ? 'bg-blue-600/15 border-blue-500/60 text-white'
                    : 'bg-[#1C1C1C] border-[#3E3E3E] text-gray-300 hover:border-[#555555]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={`mt-1 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      saveMode === 'draft' ? 'border-blue-400 bg-blue-500' : 'border-gray-500'
                    }`}
                  >
                    {saveMode === 'draft' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                  <div>
                    <div className="text-xs sm:text-sm font-bold flex items-center gap-1.5">
                      <FileText size={14} className="text-blue-400" />
                      <span>حفظ كمسودة</span>
                    </div>
                    <p className="text-[11px] text-gray-400 mt-1">
                      تُحفظ في حسابك فقط ويمكنك إرسالها للمصمم لاحقاً
                    </p>
                  </div>
                </div>
              </button>

              {/* Option 2: إرسال لمصمم */}
              <button
                type="button"
                onClick={() => setSaveMode('send_to_designer')}
                className={`p-4 rounded-xl border text-right transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  saveMode === 'send_to_designer'
                    ? 'bg-purple-600/15 border-purple-500/60 text-white'
                    : 'bg-[#1C1C1C] border-[#3E3E3E] text-gray-300 hover:border-[#555555]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={`mt-1 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      saveMode === 'send_to_designer'
                        ? 'border-purple-400 bg-purple-500'
                        : 'border-gray-500'
                    }`}
                  >
                    {saveMode === 'send_to_designer' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                    )}
                  </span>
                  <div>
                    <div className="text-xs sm:text-sm font-bold flex items-center gap-1.5">
                      <Send size={14} className="text-purple-400" />
                      <span>إرسال لمصمم</span>
                    </div>
                    <p className="text-[11px] text-gray-400 mt-1">
                      اختر المصمم من القائمة لبدء التصميم فوراً وإرسال إشعار له
                    </p>
                  </div>
                </div>
              </button>
            </div>

            {saveMode === 'draft' ? (
              <div className="p-3.5 rounded-xl bg-[#1C1C1C] border border-[#383838] text-center text-xs text-gray-300">
                تُحفظ المهمة كمسودة خاصة في حسابك الشخصي فقط ولا تظهر لأي موظف آخر حتى إرسالها لمصمم
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[#1C1C1C] border border-purple-500/35 space-y-3">
                <label className="block text-xs font-bold text-purple-300">
                  اختر المصمم المحدد الذي ستظهر له هذه المهمة في بورد المصممين *
                </label>
                {availableDesigners.length === 0 ? (
                  <div className="text-xs text-amber-300">
                    لا يوجد مصممون مسجلون حالياً — يرجى إضافة حساب مصمم من صفحة المستخدمين أو حفظ المهمة كمسودة.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {availableDesigners.map((designer) => {
                      const isPicked = selectedDesignerUid === designer.uid;
                      return (
                        <button
                          key={designer.uid}
                          type="button"
                          onClick={() => setSelectedDesignerUid(designer.uid)}
                          className={`flex items-center justify-between p-3 rounded-xl border text-right transition-all cursor-pointer ${
                            isPicked
                              ? 'bg-purple-600/25 border-purple-500 text-white'
                              : 'bg-[#262626] border-[#404040] text-gray-300 hover:border-[#555555]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{designer.displayName}</div>
                            <div className="text-[11px] text-gray-400 truncate">{designer.email}</div>
                          </div>
                          {isPicked && <CheckCircle2 size={16} className="text-purple-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
                <p className="text-[11px] text-gray-400">
                  ستُرسل المهمة إلى <span className="text-purple-300 font-bold">بورد المصممين</span> وتكون مرئية لهذا المصمم فقط (بوضع قراءة فقط مع زر رفع التصميم عبر ImgBB).
                </p>
              </div>
            )}
          </div>

          {/* Bottom Action Buttons */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-[#333333]">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-3.5 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
            >
              إلغاء
            </button>

            <button
              type="submit"
              disabled={submitting || uploadingFile || uploadingVoice}
              className={`flex-1 flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl text-white text-xs sm:text-sm font-bold transition-all cursor-pointer disabled:opacity-50 ${
                saveMode === 'draft'
                  ? 'bg-blue-600 hover:bg-blue-500'
                  : 'bg-purple-600 hover:bg-purple-500'
              }`}
            >
              {submitting ? (
                <Loader2 size={18} className="animate-spin" />
              ) : saveMode === 'draft' ? (
                <Save size={18} />
              ) : (
                <Send size={18} />
              )}
              <span>
                {saveMode === 'draft'
                  ? 'حفظ المهمة كمسودة في حسابي'
                  : 'إرسال المهمة للمصمم المحدد في بورد المصممين'}
              </span>
            </button>
          </div>
        </form>
      </main>
    </div>
  );
};
