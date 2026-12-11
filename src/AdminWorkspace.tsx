import { useState, type FormEvent } from 'react';
import {
  Shield,
  Users,
  Bell,
  Lock,
  Mail,
  Eye,
  EyeOff,
  LogIn,
  LogOut,
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
  Building2,
  UserPlus,
  Send,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  Ban,
  Loader2,
  FolderKanban,
  KeyRound,
  Info,
  ArrowRight,
  RefreshCw,
  Layers,
  Search,
  Copy,
  LayoutGrid,
  UserCheck,
  CalendarDays,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { SmoothDropdown } from './SmoothDropdown';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  DEFAULT_ROLE_PERMISSIONS,
  EMPTY_VISIBILITY,
  FIXED_CLIENTS_BOARD_ID,
  purgeAllBoardsExceptClients,
  purgeAllWorkspaceBoards,
  canUserSeeCard,
  canUserSeeBoard,
  canUserSeeColumn,
  signInWithEmailPassword,
  autoSetupAdminWithEmailPassword,
  createDepartmentInFirestore,
  updateDepartmentInFirestore,
  deleteDepartmentFromFirestore,
  adminCreateUserInSystem,
  adminUpdateManagedUser,
  adminDeleteManagedUser,
  adminDeleteInvite,
  broadcastNotificationToUsers,
  sendNotificationInFirestore,
  markNotificationReadInFirestore,
  markAllNotificationsReadInFirestore,
  type DepartmentRecord,
  type ManagedUserRecord,
  type UserInviteRecord,
  type NotificationRecord,
  type VisibilityConfig,
  type VisibilityMode,
  type UserRole,
  type UserPermissions,
  type ColumnMeta,
  type FirestoreBoardRecord,
  type BoardAccessType,
  type EnterpriseJobRole,
} from './firebase';

const SMOOTH_EASE = [0.16, 1, 0.3, 1] as const;

export const DEPT_COLORS: Record<string, { label: string; dot: string; badge: string; border: string }> = {
  blue: {
    label: 'أزرق',
    dot: 'bg-blue-400',
    badge: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
    border: 'border-t-blue-500',
  },
  purple: {
    label: 'بنفسجي',
    dot: 'bg-purple-400',
    badge: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    border: 'border-t-purple-500',
  },
  emerald: {
    label: 'أخضر',
    dot: 'bg-emerald-400',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    border: 'border-t-emerald-500',
  },
  amber: {
    label: 'ذهبي',
    dot: 'bg-amber-400',
    badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    border: 'border-t-amber-500',
  },
  rose: {
    label: 'وردي',
    dot: 'bg-rose-400',
    badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    border: 'border-t-rose-500',
  },
  cyan: {
    label: 'سماوي',
    dot: 'bg-cyan-400',
    badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
    border: 'border-t-cyan-500',
  },
};

export const ROLE_LABELS: Record<UserRole, { label: string; className: string }> = {
  admin: { label: 'مدير النظام', className: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  manager: { label: 'مشرف قسم', className: 'bg-purple-500/20 text-purple-300 border-purple-500/40' },
  member: { label: 'عضو', className: 'bg-blue-500/20 text-blue-300 border-blue-500/40' },
  viewer: { label: 'مشاهد فقط', className: 'bg-gray-500/20 text-gray-300 border-gray-500/40' },
};

function formatAuthErrorArabic(err: unknown): { text: string; isOperationNotAllowed: boolean } {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : String(err);

  if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
    return {
      isOperationNotAllowed: true,
      text: 'مزود تسجيل الدخول بالبريد وكلمة المرور (Email/Password) غير مفعّل حالياً في Firebase Console. يرجى تفعيله من إعدادات Authentication ← Sign-in method.',
    };
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return { isOperationNotAllowed: false, text: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' };
  }
  if (code === 'auth/user-not-found') {
    return {
      isOperationNotAllowed: false,
      text: 'لا يوجد حساب مسجل بهذا البريد الإلكتروني. تأكد أن المدير قام بإضافتك أولاً أو استخدم تبويب دخول المدير.',
    };
  }
  if (code === 'auth/weak-password') {
    return { isOperationNotAllowed: false, text: 'كلمة المرور ضعيفة جداً (يجب أن تكون 6 أحرف على الأقل).' };
  }
  if (code === 'auth/email-already-in-use') {
    return { isOperationNotAllowed: false, text: 'هذا البريد الإلكتروني مستخدم بالفعل.' };
  }
  if (code === 'auth/web-storage-unsupported') {
    return {
      isOperationNotAllowed: false,
      text: 'المتصفح يمنع تخزين الجلسات داخل الإطار الحالي. يرجى تفعيل ملفات تعريف الارتباط أو فتح الموقع في نافذة مستقلة.',
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      isOperationNotAllowed: false,
      text: 'تعذر الاتصال بخادم المصادقة. تأكد من اتصالك بالإنترنت ثم حاول مرة أخرى.',
    };
  }
  if (code === 'auth/unauthorized-domain') {
    return {
      isOperationNotAllowed: false,
      text: 'النطاق الحالي غير مصرح به في إعدادات Firebase Auth (Authorized Domains).',
    };
  }
  return { isOperationNotAllowed: false, text: msg || 'تعذر إتمام تسجيل الدخول، حاول مرة أخرى.' };
}

// ==========================================
// 1. LOGIN & AUTO-ADMIN BOOTSTRAP SCREEN
// ==========================================
export function AuthScreen({ onSessionUpdated }: { onSessionUpdated?: () => void }) {
  const [mode, setMode] = useState<'user' | 'admin'>('user');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminEmail, setAdminEmail] = useState(BOOTSTRAP_ADMIN_EMAIL);
  const [adminPassword, setAdminPassword] = useState('');
  const [adminName, setAdminName] = useState('مدير النظام');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{ text: string; isOperationNotAllowed: boolean } | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const handleUserEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorInfo(null);
    setInfoNotice(null);
    if (!email.trim() || !password) {
      setErrorInfo({ text: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.', isOperationNotAllowed: false });
      return;
    }
    setLoading(true);
    try {
      await signInWithEmailPassword(email, password);
    } catch (err) {
      setErrorInfo(formatAuthErrorArabic(err));
    } finally {
      setLoading(false);
    }
  };

  const handleAdminEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorInfo(null);
    setInfoNotice(null);
    if (!adminEmail.trim() || !adminPassword) {
      setErrorInfo({ text: 'يرجى إدخال بريد المدير وكلمة المرور.', isOperationNotAllowed: false });
      return;
    }
    setLoading(true);
    try {
      await autoSetupAdminWithEmailPassword(adminEmail, adminPassword, adminName);
      onSessionUpdated?.();
    } catch (err) {
      setErrorInfo(formatAuthErrorArabic(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 text-white">
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: SMOOTH_EASE }}
        className="w-full max-w-md bg-[#262626] border border-[#3C3C3C] rounded-2xl overflow-hidden"
      >
        {/* Header Banner */}
        <div className="p-6 pb-4 border-b border-[#343434] bg-[#222222] text-center">
          <img
            src="/assets/aistudio/image_da75e260.png"
            alt="إدارة مهام شوشة"
            className="w-16 h-16 rounded-2xl object-cover border border-[#444444] mx-auto mb-3 shadow-md"
          />
          <h1 className="text-xl font-bold text-white">إدارة مهام شوشة</h1>
          <p className="text-xs text-gray-400 mt-1">
            حسام شوشة بيت المطبوعات · إدارة الأقسام والمستخدمين والمهام
          </p>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="grid grid-cols-2 p-2 gap-2 bg-[#1F1F1F] border-b border-[#343434]">
          <button
            type="button"
            onClick={() => {
              setMode('user');
              setErrorInfo(null);
              setInfoNotice(null);
            }}
            className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors ${
              mode === 'user'
                ? 'bg-blue-600 text-white'
                : 'bg-[#262626] text-gray-400 hover:text-white border border-[#383838]'
            }`}
          >
            <LogIn className="w-4 h-4" />
            <span>دخول المستخدمين</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('admin');
              setErrorInfo(null);
              setInfoNotice(null);
            }}
            className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors ${
              mode === 'admin'
                ? 'bg-amber-600 text-white'
                : 'bg-[#262626] text-gray-400 hover:text-white border border-[#383838]'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>دخول المدير</span>
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Error / Notice */}
          <AnimatePresence initial={false}>
            {errorInfo && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="bg-rose-500/15 border border-rose-500/40 rounded-xl p-3 text-xs text-rose-200 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                    <p className="leading-relaxed">{errorInfo.text}</p>
                  </div>
                  {errorInfo.isOperationNotAllowed && (
                    <div className="bg-[#1C1C1C] border border-[#3C3C3C] rounded-lg p-2.5 text-[11px] text-gray-300 leading-relaxed space-y-1.5">
                      <p>
                        لتفعيل الإيميل والباسوورد في المشروع الجديد: افتح Firebase Console ← Authentication ← Sign-in method ← فعّل{' '}
                        <span className="text-white font-mono">Email/Password</span> ثم اضغط Save:
                      </p>
                      <a
                        href="https://console.firebase.google.com/project/orbital-balancer-tc43l/authentication/providers"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500 text-slate-950 font-extrabold text-[11px] hover:bg-amber-400"
                      >
                        <span>فتح إعدادات Email/Password في Firebase Console</span>
                      </a>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {infoNotice && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-3 text-xs text-emerald-200 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <p className="leading-relaxed">{infoNotice}</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {mode === 'user' ? (
            <form onSubmit={handleUserEmailSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  البريد الإلكتروني (Gmail / Email)
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-gray-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="user@gmail.com"
                    dir="ltr"
                    className="w-full pr-9 pl-3 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">كلمة المرور</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full pr-9 pl-9 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                <span>تسجيل الدخول بالبريد وكلمة المرور</span>
              </button>
            </form>
          ) : (
            <>
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-amber-300">
                  <Shield className="w-4 h-4" />
                  <span>دخول المدير بالبريد وكلمة المرور</span>
                </div>
                <p className="text-[11px] text-amber-200/85 leading-relaxed">
                  أدخل بريد المدير المعتمد (
                  <span className="font-mono text-white" dir="ltr">
                    {BOOTSTRAP_ADMIN_EMAIL}
                  </span>
                  ) وكلمة المرور للدخول أو إنشاء حساب المدير تلقائياً.
                </p>
              </div>

              <form onSubmit={handleAdminEmailSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1">اسم المدير</label>
                  <input
                    type="text"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="مدير النظام"
                    className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1">بريد المدير (Gmail / Email)</label>
                  <input
                    type="email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    dir="ltr"
                    className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1">كلمة المرور</label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="6 أحرف فأكثر لإنشاء/فتح الحساب"
                      dir="ltr"
                      className="w-full px-3 pl-9 py-2 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
                  <span>دخول / تفعيل حساب المدير</span>
                </button>
              </form>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}

// ==========================================
// 2. NOTIFICATIONS DEDICATED FULL PAGE + BELL TRIGGER
// ==========================================
export function NotificationsPage({
  notifications,
  isAdmin,
  users,
  departments,
  onBack,
}: {
  notifications: NotificationRecord[];
  isAdmin: boolean;
  users: ManagedUserRecord[];
  departments: DepartmentRecord[];
  onBack: () => void;
}) {
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [targetScope, setTargetScope] = useState<'all' | 'department' | 'user'>('all');
  const [selectedDeptId, setSelectedDeptId] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sentFeedback, setSentFeedback] = useState<string | null>(null);

  const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
  const unreadCount = unreadIds.length;
  const visibleNotifications =
    filterMode === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  const handleSendAlert = async (e: FormEvent) => {
    e.preventDefault();
    if (!alertTitle.trim() || !alertMessage.trim()) return;
    let recipientIds: string[] = [];
    if (targetScope === 'all') {
      recipientIds = users.filter((u) => u.active).map((u) => u.uid);
    } else if (targetScope === 'department' && selectedDeptId) {
      recipientIds = users
        .filter((u) => u.active && u.departmentIds.includes(selectedDeptId))
        .map((u) => u.uid);
    } else if (targetScope === 'user' && selectedUserId) {
      recipientIds = [selectedUserId];
    }
    if (recipientIds.length === 0) {
      setSentFeedback('لا يوجد مستخدمون نشطون ضمن النطاق المحدد.');
      return;
    }

    setSending(true);
    setSentFeedback(null);
    try {
      await broadcastNotificationToUsers(recipientIds, {
        title: alertTitle.trim(),
        message: alertMessage.trim(),
        type: 'alert',
      });
      setAlertTitle('');
      setAlertMessage('');
      setSentFeedback(`تم إرسال الإشعار إلى ${recipientIds.length} مستخدم بنجاح.`);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-transparent text-white flex flex-col">
      <header className="sticky top-0 z-30 bg-[#242424]/95 backdrop-blur-md border-b border-[#333333] px-4 sm:px-8 md:pl-20 py-3.5 sm:py-4">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors shrink-0"
            >
              <ArrowRight className="w-4 h-4 text-blue-400" />
              <span>رجوع</span>
            </button>
            <div className="h-6 w-px bg-[#383838] hidden sm:block" />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white truncate">
                التنبيهات والإشعارات
              </h1>
              <p className="text-xs text-gray-400 truncate">
                {unreadCount > 0 ? `${unreadCount} تنبيهات غير مقروءة` : 'كل التنبيهات مقروءة'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllNotificationsReadInFirestore(unreadIds)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#2A2A2A] hover:bg-[#353535] border border-[#444444] text-xs text-blue-300 font-semibold transition-colors"
              >
                قراءة الكل
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowBroadcast(!showBroadcast)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1.5 ${
                  showBroadcast
                    ? 'bg-blue-600 border-blue-500 text-white'
                    : 'bg-blue-500/15 border-blue-500/35 text-blue-300 hover:bg-blue-500/25'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>{showBroadcast ? 'إخفاء الإرسال' : 'إرسال تنبيه'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-8 md:pl-20 py-6 sm:py-8 pb-28 md:pb-12 space-y-6">
        {/* Admin Broadcast Form */}
        <AnimatePresence initial={false}>
          {isAdmin && showBroadcast && (
            <motion.form
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              onSubmit={handleSendAlert}
              className="overflow-hidden"
            >
              <div className="bg-[#262626] border border-blue-500/40 rounded-2xl p-5 space-y-4">
                <div className="text-sm font-bold text-blue-300 flex items-center gap-2">
                  <Send className="w-4 h-4" />
                  <span>إرسال إشعار إداري فوري</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'all', label: 'كل المستخدمين' },
                      { id: 'department', label: 'قسم محدد' },
                      { id: 'user', label: 'مستخدم محدد' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTargetScope(opt.id)}
                      className={`min-h-[40px] py-2 px-2 rounded-xl text-xs border transition-colors ${
                        targetScope === opt.id
                          ? 'bg-blue-600/25 border-blue-500 text-white font-bold'
                          : 'bg-[#1C1C1C] border-[#444444] text-gray-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {targetScope === 'department' && (
                  <SmoothDropdown
                    size="sm"
                    value={selectedDeptId}
                    onChange={setSelectedDeptId}
                    placeholder="اختر القسم..."
                    options={departments.map((d) => ({
                      value: d.id,
                      label: d.name,
                      dotClassName: (DEPT_COLORS[d.color] || DEPT_COLORS.blue).dot,
                    }))}
                  />
                )}

                {targetScope === 'user' && (
                  <SmoothDropdown
                    size="sm"
                    value={selectedUserId}
                    onChange={setSelectedUserId}
                    placeholder="اختر المستخدم..."
                    options={users.map((u) => ({
                      value: u.uid,
                      label: u.displayName,
                      subtitle: u.email,
                    }))}
                  />
                )}

                <input
                  value={alertTitle}
                  onChange={(e) => setAlertTitle(e.target.value)}
                  placeholder="عنوان التنبيه..."
                  className="w-full p-3 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                />
                <textarea
                  value={alertMessage}
                  onChange={(e) => setAlertMessage(e.target.value)}
                  rows={3}
                  placeholder="نص الإشعار أو التعليمات..."
                  className="w-full p-3 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 resize-y"
                />
                {sentFeedback && <p className="text-xs text-emerald-400">{sentFeedback}</p>}
                <button
                  type="submit"
                  disabled={sending || !alertTitle.trim() || !alertMessage.trim()}
                  className="w-full sm:w-auto px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors disabled:opacity-40"
                >
                  {sending ? 'جاري الإرسال...' : 'إرسال الإشعار الآن'}
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        {/* Filter Segmented Control */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center bg-[#262626] p-1 rounded-xl border border-[#383838]">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                filterMode === 'all' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              الكل ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('unread')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                filterMode === 'unread' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              غير مقروءة ({unreadCount})
            </button>
          </div>
        </div>

        {/* Notifications List */}
        <div className="space-y-3">
          {visibleNotifications.length === 0 ? (
            <div className="bg-[#262626] border border-[#383838] rounded-2xl text-center py-14 px-4 text-gray-400 text-sm">
              <Bell className="w-10 h-10 mx-auto mb-3 opacity-35" />
              <p>{filterMode === 'unread' ? 'لا توجد تنبيهات غير مقروءة' : 'لا توجد تنبيهات حالياً'}</p>
            </div>
          ) : (
            visibleNotifications.map((n) => (
              <div
                key={n.id}
                onClick={() => {
                  if (!n.read) void markNotificationReadInFirestore(n.id);
                }}
                className={`p-4 sm:p-5 rounded-2xl border transition-colors cursor-pointer ${
                  n.read
                    ? 'bg-[#262626] border-[#383838] text-gray-300'
                    : 'bg-blue-600/10 border-blue-500/45 text-white'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    {!n.read && <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />}
                    <h4 className="text-sm font-bold truncate">{n.title}</h4>
                  </div>
                  <span className="text-xs text-gray-400 font-mono tabular-nums shrink-0">
                    {new Date(n.createdAt).toLocaleDateString('ar', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-gray-300 mt-2 leading-relaxed">{n.message}</p>
              </div>
            ))
          )}
        </div>
      </main>
    </div>
  );
}

export function NotificationsBell({
  notifications,
  isAdmin,
  users,
  departments,
  onOpenPage,
}: {
  notifications: NotificationRecord[];
  isAdmin: boolean;
  users: ManagedUserRecord[];
  departments: DepartmentRecord[];
  onOpenPage?: () => void;
}) {
  const [fallbackPageOpen, setFallbackPageOpen] = useState(false);
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (onOpenPage) {
            onOpenPage();
          } else {
            setFallbackPageOpen(true);
          }
        }}
        className="relative p-2 rounded-xl bg-[#303030] hover:bg-[#3A3A3A] border border-[#444444] text-gray-200 hover:text-white transition-colors"
        title="التنبيهات والإشعارات"
      >
        <Bell className="w-4 h-4 text-amber-400" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center border border-[#242424] tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {fallbackPageOpen && !onOpenPage && (
        <div className="fixed inset-0 z-[72] overflow-y-auto uiverse-dot-pattern-bg">
          <NotificationsPage
            notifications={notifications}
            isAdmin={isAdmin}
            users={users}
            departments={departments}
            onBack={() => setFallbackPageOpen(false)}
          />
        </div>
      )}
    </>
  );
}

// ==========================================
// 3. VISIBILITY CONTROL DEDICATED FULL PAGE
// ==========================================
export function VisibilityControlModal({
  isOpen,
  targetType,
  targetTitle,
  boardId,
  initialVisibility,
  initialColumnDepartmentId,
  boardVisibility,
  columnMeta,
  departments,
  users,
  onSave,
  onClose,
}: {
  isOpen: boolean;
  targetType: 'board' | 'column' | 'card';
  targetTitle: string;
  boardId?: string;
  initialVisibility: VisibilityConfig;
  initialColumnDepartmentId?: string;
  boardVisibility?: VisibilityConfig;
  columnMeta?: ColumnMeta;
  departments: DepartmentRecord[];
  users: ManagedUserRecord[];
  onSave: (
    nextVisibility: VisibilityConfig,
    columnDepartmentId?: string,
    notifyUsers?: boolean
  ) => void;
  onClose: () => void;
}) {
  const [visibilityMode, setVisibilityMode] = useState<VisibilityMode>(initialVisibility.visibilityMode);
  const [allowedDepartmentIds, setAllowedDepartmentIds] = useState<string[]>(
    initialVisibility.allowedDepartmentIds
  );
  const [deniedDepartmentIds, setDeniedDepartmentIds] = useState<string[]>(
    initialVisibility.deniedDepartmentIds
  );
  const [allowedUserIds, setAllowedUserIds] = useState<string[]>(initialVisibility.allowedUserIds);
  const [deniedUserIds, setDeniedUserIds] = useState<string[]>(initialVisibility.deniedUserIds);
  const [colDeptId, setColDeptId] = useState<string>(initialColumnDepartmentId || '');
  const [notifyAllowed, setNotifyAllowed] = useState(false);

  if (!isOpen) return null;

  const nonAdminUsers = users.filter((u) => u.role !== 'admin');

  const toggleId = (list: string[], id: string, oppositeSetter?: (fn: (prev: string[]) => string[]) => void) => {
    if (list.includes(id)) {
      return list.filter((x) => x !== id);
    }
    if (oppositeSetter) {
      oppositeSetter((prev) => prev.filter((x) => x !== id));
    }
    return [...list, id];
  };

  const draftVis: VisibilityConfig = {
    visibilityMode,
    allowedDepartmentIds,
    deniedDepartmentIds,
    allowedUserIds,
    deniedUserIds,
  };

  const previewVisibleUsers = nonAdminUsers.filter((u) => {
    if (targetType === 'board') return canUserSeeBoard(u, draftVis, boardId);
    if (targetType === 'column') {
      return canUserSeeColumn(u, {
        id: 'preview',
        title: targetTitle,
        departmentId: colDeptId || undefined,
        ...draftVis,
      });
    }
    return canUserSeeCard(
      u,
      boardVisibility || EMPTY_VISIBILITY,
      columnMeta,
      draftVis,
      boardId
    );
  });

  const typeLabel =
    targetType === 'board'
      ? 'صلاحيات رؤية البورد'
      : targetType === 'column'
      ? 'صلاحيات القسم والقائمة'
      : 'صلاحيات رؤية الكرت';

  return (
    <div className="fixed inset-0 z-[72] overflow-y-auto uiverse-dot-pattern-bg text-white flex flex-col">
      {/* Sticky Page Header */}
      <header className="sticky top-0 z-30 bg-[#242424]/95 backdrop-blur-md border-b border-[#333333] px-4 sm:px-8 md:pl-20 py-3.5 sm:py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors shrink-0"
            >
              <ArrowRight className="w-4 h-4 text-blue-400" />
              <span>رجوع</span>
            </button>
            <div className="h-6 w-px bg-[#383838] hidden sm:block" />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white truncate">{typeLabel}</h1>
              <p className="text-xs text-gray-400 truncate">{targetTitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onSave(draftVis, targetType === 'column' ? colDeptId || undefined : undefined, notifyAllowed);
              onClose();
            }}
            className="min-h-[40px] px-4 sm:px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold transition-colors flex items-center gap-1.5 shrink-0"
          >
            <Check className="w-4 h-4" />
            <span className="hidden sm:inline">حفظ وتطبيق الصلاحيات</span>
            <span className="sm:hidden">حفظ</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 md:pl-20 py-6 sm:py-8 pb-28 md:pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
          <div className="space-y-6 min-w-0">
            {/* Column Department Assignment */}
            {targetType === 'column' && (
              <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-3">
                <label className="text-sm font-bold text-white flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-400" />
                  <span>ربط هذه القائمة بقسم محدد</span>
                </label>
                <SmoothDropdown
                  size="sm"
                  value={colDeptId}
                  onChange={setColDeptId}
                  placeholder="عام (بدون تقييد بقسم واحد)"
                  options={[
                    { value: '', label: 'عام (بدون تقييد بقسم واحد)' },
                    ...departments.map((d) => ({
                      value: d.id,
                      label: d.name,
                      dotClassName: (DEPT_COLORS[d.color] || DEPT_COLORS.blue).dot,
                    })),
                  ]}
                />
                <p className="text-xs text-gray-400 leading-relaxed">
                  عند ربط القائمة بقسم، تظهر القائمة وكروتها تلقائياً لأعضاء هذا القسم (ما لم يتم استبعادهم أو تحديد وضع خاص).
                </p>
              </section>
            )}

            {/* System vs Restricted Mode */}
            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-white">نطاق الرؤية على مستوى السيستم</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setVisibilityMode('system')}
                  className={`p-4 rounded-xl border text-right transition-colors ${
                    visibilityMode === 'system'
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-white'
                      : 'bg-[#1C1C1C] border-[#444444] text-gray-400 hover:text-white'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-bold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>عام على مستوى السيستم</span>
                  </div>
                  <p className="text-xs text-gray-400 mt-1.5 leading-relaxed">
                    يرى الجميع هذا العنصر ما عدا الأقسام أو المستخدمين المستبعدين بالأسفل.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setVisibilityMode('restricted')}
                  className={`p-4 rounded-xl border text-right transition-colors ${
                    visibilityMode === 'restricted'
                      ? 'bg-amber-500/15 border-amber-500/50 text-white'
                      : 'bg-[#1C1C1C] border-[#444444] text-gray-400 hover:text-white'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-bold flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>مقيد (للمحددين فقط)</span>
                  </div>
                  <p className="text-xs text-gray-400 mt-1.5 leading-relaxed">
                    لا يرى هذا العنصر إلا المدير + الأقسام والمستخدمون المسموح لهم فقط.
                  </p>
                </button>
              </div>
            </section>

            {/* Department-Level Controls */}
            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-4">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-purple-400" />
                <span>التحكم على مستوى الأقسام</span>
              </h2>

              {departments.length === 0 ? (
                <p className="text-xs text-gray-500">لا توجد أقسام مضافة بعد. أضف أقساماً من بورد المستخدمين.</p>
              ) : (
                <>
                  {visibilityMode === 'restricted' && (
                    <div className="space-y-2">
                      <div className="text-xs text-emerald-300 font-medium">أقسام مسموح لها بالرؤية:</div>
                      <div className="flex flex-wrap gap-2">
                        {departments.map((d) => {
                          const selected = allowedDepartmentIds.includes(d.id);
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() =>
                                setAllowedDepartmentIds((prev) =>
                                  toggleId(prev, d.id, setDeniedDepartmentIds)
                                )
                              }
                              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs border flex items-center gap-1.5 transition-colors ${
                                selected
                                  ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200 font-bold'
                                  : 'bg-[#181818] border-[#404040] text-gray-300 hover:border-gray-500'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${(DEPT_COLORS[d.color] || DEPT_COLORS.blue).dot}`}
                              />
                              <span>{d.name}</span>
                              {selected && <Check className="w-3.5 h-3.5" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="text-xs text-rose-300 font-medium flex items-center gap-1.5">
                      <Ban className="w-3.5 h-3.5" />
                      <span>أقسام ممنوعة من الرؤية (حجب على مستوى القسم):</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {departments.map((d) => {
                        const denied = deniedDepartmentIds.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() =>
                              setDeniedDepartmentIds((prev) =>
                                toggleId(prev, d.id, setAllowedDepartmentIds)
                              )
                            }
                            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs border flex items-center gap-1.5 transition-colors ${
                              denied
                                ? 'bg-rose-500/20 border-rose-500 text-rose-200 font-bold'
                                : 'bg-[#181818] border-[#404040] text-gray-300 hover:border-rose-500/50'
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${(DEPT_COLORS[d.color] || DEPT_COLORS.blue).dot}`}
                            />
                            <span>{d.name}</span>
                            {denied && <Ban className="w-3.5 h-3.5 text-rose-400" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </section>

            {/* User-Level Controls */}
            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-4">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-400" />
                <span>التحكم على مستوى المستخدمين</span>
              </h2>

              {nonAdminUsers.length === 0 ? (
                <p className="text-xs text-gray-500">
                  لا يوجد مستخدمون غير المدير حالياً. أضف مستخدمين من &quot;بورد المستخدمين&quot; لتخصيص صلاحياتهم.
                </p>
              ) : (
                <>
                  {visibilityMode === 'restricted' && (
                    <div className="space-y-2">
                      <div className="text-xs text-emerald-300 font-medium">مستخدمون مسموح لهم بالرؤية:</div>
                      <div className="flex flex-wrap gap-2">
                        {nonAdminUsers.map((u) => {
                          const selected = allowedUserIds.includes(u.uid);
                          return (
                            <button
                              key={u.uid}
                              type="button"
                              onClick={() =>
                                setAllowedUserIds((prev) => toggleId(prev, u.uid, setDeniedUserIds))
                              }
                              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs border flex items-center gap-1.5 transition-colors ${
                                selected
                                  ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200 font-bold'
                                  : 'bg-[#1C1C1C] border-[#444444] text-gray-300 hover:border-gray-500'
                              }`}
                            >
                              <span>{u.displayName}</span>
                              {selected && <Check className="w-3.5 h-3.5" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="text-xs text-rose-300 font-medium flex items-center gap-1.5">
                      <Ban className="w-3.5 h-3.5" />
                      <span>مستخدمون لا يرون هذا العنصر (حجب فردي):</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {nonAdminUsers.map((u) => {
                        const denied = deniedUserIds.includes(u.uid);
                        return (
                          <button
                            key={u.uid}
                            type="button"
                            onClick={() =>
                              setDeniedUserIds((prev) => toggleId(prev, u.uid, setAllowedUserIds))
                            }
                            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs border flex items-center gap-1.5 transition-colors ${
                              denied
                                ? 'bg-rose-500/20 border-rose-500 text-rose-200 font-bold'
                                : 'bg-[#1C1C1C] border-[#444444] text-gray-300 hover:border-rose-500/50'
                            }`}
                          >
                            <span>{u.displayName}</span>
                            {denied && <Ban className="w-3.5 h-3.5 text-rose-400" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>

          {/* Live Visibility Summary Sidebar */}
          <aside className="space-y-4 lg:sticky lg:top-24">
            <div className="bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-4">
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <Info className="w-4 h-4 text-blue-400" />
                <span>ملخص من يستطيع الرؤية الآن</span>
              </div>
              <p className="text-xs text-gray-300 leading-relaxed">
                مدير النظام دائماً يرى الكل
                {nonAdminUsers.length > 0 && (
                  <>
                    {' '}
                    · بالإضافة إلى{' '}
                    <span className="text-blue-300 font-bold tabular-nums">{previewVisibleUsers.length}</span> من أصل{' '}
                    <span className="tabular-nums">{nonAdminUsers.length}</span> مستخدم
                  </>
                )}
              </p>

              {previewVisibleUsers.length > 0 && (
                <div className="bg-[#1C1C1C] border border-[#383838] rounded-xl p-3 space-y-1.5 max-h-48 overflow-y-auto scrollbar-thin">
                  {previewVisibleUsers.map((u) => (
                    <div key={u.uid} className="text-xs text-gray-200 flex items-center justify-between gap-2">
                      <span className="truncate">{u.displayName}</span>
                      <span className="text-[11px] text-gray-500 truncate" dir="ltr">
                        {u.email}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <label className="flex items-start gap-2.5 pt-2 border-t border-[#383838] text-xs text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyAllowed}
                  onChange={(e) => setNotifyAllowed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-blue-500 rounded shrink-0"
                />
                <span className="leading-relaxed">إرسال تنبيه للمستخدمين المسموح لهم بتحديث صلاحية الوصول</span>
              </label>

              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onSave(draftVis, targetType === 'column' ? colDeptId || undefined : undefined, notifyAllowed);
                    onClose();
                  }}
                  className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2"
                >
                  <Check className="w-4 h-4" />
                  <span>حفظ وتطبيق الصلاحيات</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#444444] text-xs text-gray-300 hover:bg-[#333333] transition-colors"
                >
                  إلغاء والعودة
                </button>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

// ==========================================
// 3b. PURGE BOARDS DEDICATED FULL PAGE
// ==========================================
export function PurgeBoardsPage({
  boards,
  initialMode = 'exceptClients',
  onExecute,
  onBack,
}: {
  boards: { id: string; title: string; boardKind?: string; isFixed?: boolean }[];
  initialMode?: 'all' | 'exceptClients';
  onExecute: (mode: 'all' | 'exceptClients') => Promise<void>;
  onBack: () => void;
}) {
  const [mode, setMode] = useState<'all' | 'exceptClients'>(initialMode);
  const [purging, setPurging] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const boardsToDelete = boards.filter((b) => {
    const isClients = b.id === FIXED_CLIENTS_BOARD_ID || b.boardKind === 'clients';
    return mode === 'all' ? true : !isClients;
  });

  const boardsPreserved = boards.filter((b) => !boardsToDelete.some((d) => d.id === b.id));

  const handleConfirm = async () => {
    setPurging(true);
    setErrMsg(null);
    try {
      await onExecute(mode);
      onBack();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء تنفيذ عملية الحذف');
    } finally {
      setPurging(false);
    }
  };

  return (
    <div className="min-h-screen bg-transparent text-white flex flex-col">
      <header className="sticky top-0 z-30 bg-[#242424]/95 backdrop-blur-md border-b border-[#333333] px-4 sm:px-8 md:pl-20 py-3.5 sm:py-4">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              disabled={purging}
              onClick={onBack}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors shrink-0"
            >
              <ArrowRight className="w-4 h-4 text-blue-400" />
              <span>رجوع</span>
            </button>
            <div className="h-6 w-px bg-[#383838] hidden sm:block" />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white truncate">
                تصفية وحذف اللوحات
              </h1>
              <p className="text-xs text-gray-400 truncate hidden sm:block">
                إزالة اللوحات غير المطلوبة وتهيئة مساحة العمل
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-8 md:pl-20 py-6 sm:py-10 pb-28 md:pb-12 space-y-6">
        <section className="bg-[#262626] border border-rose-500/40 rounded-2xl p-5 sm:p-7 space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                {mode === 'all'
                  ? 'حذف كافة البوردات والبدء على نضافة'
                  : 'حذف كل اللوحات ما عدا لوحة العملاء'}
              </h2>
              <p className="text-xs sm:text-sm text-gray-300 mt-1 leading-relaxed">
                اختر نوع التصفية المطلوب وراجع اللوحات التي ستتأثر قبل تأكيد التنفيذ النهائي.
              </p>
            </div>
          </div>

          {/* Mode Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-[#1C1C1C] p-1.5 rounded-xl border border-[#383838]">
            <button
              type="button"
              onClick={() => setMode('exceptClients')}
              className={`min-h-[44px] py-2.5 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                mode === 'exceptClients'
                  ? 'bg-rose-600 text-white'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              الإبقاء على لوحة العملاء فقط
            </button>
            <button
              type="button"
              onClick={() => setMode('all')}
              className={`min-h-[44px] py-2.5 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                mode === 'all'
                  ? 'bg-rose-600 text-white'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              حذف كل البوردات (البدء على نضافة)
            </button>
          </div>

          <div className="bg-[#1C1C1C] border border-[#383838] rounded-xl p-4 space-y-3 text-xs sm:text-sm">
            <p className="text-gray-300 leading-relaxed">
              {mode === 'all'
                ? 'سيتم حذف كافة البوردات والقوائم والمهام والكروت من قاعدة البيانات نهائياً وتصفير مساحة العمل تماماً.'
                : 'سيتم حذف كل اللوحات الأخرى وكروت المهام الموجودة بها نهائياً من قاعدة البيانات، مع الإبقاء على لوحة العملاء فقط وجعلها ظاهرة للمدير وفريق المبيعات (السيلز) فقط.'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#2E2E2E]">
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-rose-300">
                  لوحات سيتم حذفها ({boardsToDelete.length})
                </div>
                {boardsToDelete.length === 0 ? (
                  <p className="text-xs text-gray-500">لا توجد لوحات إضافية للحذف حالياً.</p>
                ) : (
                  <ul className="space-y-1 text-xs text-gray-300">
                    {boardsToDelete.map((b) => (
                      <li key={b.id} className="truncate">
                        • {b.title}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-bold text-emerald-300">
                  لوحات سيتم الاحتفاظ بها ({boardsPreserved.length})
                </div>
                {boardsPreserved.length === 0 ? (
                  <p className="text-xs text-gray-500">لن تبقى أي لوحات.</p>
                ) : (
                  <ul className="space-y-1 text-xs text-gray-300">
                    {boardsPreserved.map((b) => (
                      <li key={b.id} className="truncate">
                        • {b.title}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-[#2E2E2E] text-xs font-bold text-rose-400">
              تنبيه: هذا الإجراء نهائي ولا يمكن التراجع عنه بعد التنفيذ.
            </div>
          </div>

          {errMsg && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
              {errMsg}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={purging}
              onClick={onBack}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#444444] text-sm text-gray-300 hover:bg-[#2A2A2A] transition-colors"
            >
              إلغاء والعودة
            </button>
            <button
              type="button"
              disabled={purging}
              onClick={() => void handleConfirm()}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {purging ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              <span>تأكيد تنفيذ الحذف الآن</span>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}

// ==========================================
// 4. USERS & PERMISSIONS MANAGEMENT (DEDICATED FULL PAGE & MODAL WRAPPER)
// ==========================================
export interface UsersManagementPageProps {
  currentAdminUid: string;
  departments: DepartmentRecord[];
  users: ManagedUserRecord[];
  invites: UserInviteRecord[];
  boards: FirestoreBoardRecord[];
  onSyncVisibility: (nextUsers: ManagedUserRecord[], targetBoards?: FirestoreBoardRecord[]) => Promise<void>;
  onBack?: () => void;
  onOpenPermissionsMatrix?: () => void;
  onViewAsUser?: (user: ManagedUserRecord) => void;
}

export const JOB_ROLE_LABELS: Record<EnterpriseJobRole, { label: string; className: string }> = {
  admin: { label: 'مدير النظام', className: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  sales: { label: 'موظف المبيعات', className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  designer: { label: 'المصمم', className: 'bg-purple-500/20 text-purple-300 border-purple-500/40' },
  member: { label: 'موظف قسم', className: 'bg-blue-500/20 text-blue-300 border-blue-500/40' },
};

export function UsersManagementPage({
  currentAdminUid,
  departments,
  users,
  invites,
  boards,
  onSyncVisibility,
  onBack,
  onOpenPermissionsMatrix,
  onViewAsUser,
}: UsersManagementPageProps) {
  const [tab, setTab] = useState<'users' | 'departments'>('users');
  const [usersViewMode, setUsersViewMode] = useState<'all' | 'departments'>('all');
  const [accountStatusFilter, setAccountStatusFilter] = useState<'all' | 'active' | 'pending' | 'invites'>('all');

  // Sub-pages state (Dedicated full-screen pages — no popups)
  const [showAddUser, setShowAddUser] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUserRecord | null>(null);
  const [showPurgeConfirm, setShowPurgeConfirm] = useState(false);

  // Add User state
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('member');
  const [newUserJobRole, setNewUserJobRole] = useState<EnterpriseJobRole>('member');
  const [newUserMustChangePassword, setNewUserMustChangePassword] = useState(true);
  const [newUserDepts, setNewUserDepts] = useState<string[]>([]);
  const [newUserPerms, setNewUserPerms] = useState<UserPermissions>(DEFAULT_ROLE_PERMISSIONS.member);
  const [newUserBoardAccess, setNewUserBoardAccess] = useState<Record<string, BoardAccessType>>({});
  const [creatingUser, setCreatingUser] = useState(false);
  const [userFeedback, setUserFeedback] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Edit User state
  const [editingBoardAccess, setEditingBoardAccess] = useState<Record<string, BoardAccessType>>({});
  const [savingUser, setSavingUser] = useState(false);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [copiedEmailUid, setCopiedEmailUid] = useState<string | null>(null);
  const [togglingUid, setTogglingUid] = useState<string | null>(null);

  // Search filter state
  const [userSearchQuery, setUserSearchQuery] = useState('');

  // Purge boards feedback
  const [purgeFeedback, setPurgeFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Add/Edit Department state
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptColor, setNewDeptColor] = useState('blue');
  const [newDeptDesc, setNewDeptDesc] = useState('');
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [editDeptName, setEditDeptName] = useState('');
  const [editDeptColor, setEditDeptColor] = useState('blue');
  const [savingDept, setSavingDept] = useState(false);

  const handleRoleSelectForNew = (r: UserRole) => {
    setNewUserRole(r);
    setNewUserPerms({ ...DEFAULT_ROLE_PERMISSIONS[r] });
  };

  const toggleNewUserBoard = (boardId: string) => {
    setNewUserBoardAccess((prev) => {
      const copy = { ...prev };
      if (copy[boardId]) {
        delete copy[boardId];
      } else {
        copy[boardId] = 'edit';
      }
      return copy;
    });
  };

  const setNewUserBoardMode = (boardId: string, mode: BoardAccessType) => {
    setNewUserBoardAccess((prev) => ({
      ...prev,
      [boardId]: mode,
    }));
  };

  const toggleEditUserBoard = (boardId: string) => {
    setEditingBoardAccess((prev) => {
      const copy = { ...prev };
      if (copy[boardId]) {
        delete copy[boardId];
      } else {
        copy[boardId] = 'edit';
      }
      return copy;
    });
  };

  const setEditUserBoardMode = (boardId: string, mode: BoardAccessType) => {
    setEditingBoardAccess((prev) => ({
      ...prev,
      [boardId]: mode,
    }));
  };

  const handleCopyEmail = (uid: string, email: string) => {
    navigator.clipboard?.writeText(email).catch(() => undefined);
    setCopiedEmailUid(uid);
    window.setTimeout(() => setCopiedEmailUid(null), 1500);
  };

  const handleQuickToggleActive = async (u: ManagedUserRecord) => {
    if (u.uid === currentAdminUid) return;
    setTogglingUid(u.uid);
    setUserFeedback(null);
    try {
      const nextActive = !u.active;
      const nextRole: UserRole = nextActive && u.role === 'viewer' ? 'member' : u.role;
      const nextPerms: UserPermissions =
        nextActive && u.role === 'viewer' ? { ...DEFAULT_ROLE_PERMISSIONS.member } : u.permissions;

      await adminUpdateManagedUser(
        u.uid,
        {
          active: nextActive,
          role: nextRole,
          permissions: nextPerms,
        },
        u.email
      );
      const nextUsers = users.map((item) =>
        item.uid === u.uid ? { ...item, active: nextActive, role: nextRole, permissions: nextPerms } : item
      );
      await onSyncVisibility(nextUsers, boards);
      await sendNotificationInFirestore(u.uid, {
        title: nextActive ? 'تم تفعيل حسابك في الموقع' : 'تم إيقاف حسابك مؤقتاً',
        message: nextActive
          ? 'قام المدير بتفعيل حسابك ويمكنك الآن الدخول والعمل على اللوحات المخصصة لك.'
          : 'قام المدير بإيقاف حسابك مؤقتاً. تواصل مع المدير لمزيد من التفاصيل.',
        type: 'permission',
      });
      setUserFeedback({
        kind: 'ok',
        text: nextActive
          ? `تم تفعيل حساب "${u.displayName}" بنجاح.`
          : `تم إيقاف حساب "${u.displayName}" مؤقتاً.`,
      });
    } catch (err) {
      setUserFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذر تحديث حالة الحساب.',
      });
    } finally {
      setTogglingUid(null);
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setUserFeedback(null);
    if (!newUserEmail.trim() || !newUserPassword || newUserPassword.length < 6) {
      setUserFeedback({
        kind: 'err',
        text: 'يرجى إدخال البريد الإلكتروني وكلمة مرور من 6 أحرف على الأقل.',
      });
      return;
    }

    setCreatingUser(true);
    try {
      const result = await adminCreateUserInSystem(currentAdminUid, {
        displayName: newUserName.trim() || newUserEmail.split('@')[0],
        email: newUserEmail.trim(),
        password: newUserPassword,
        role: newUserRole,
        jobRole: newUserJobRole,
        mustChangePassword: newUserMustChangePassword,
        departmentIds: newUserDepts,
        permissions: newUserPerms,
        boardAccess: newUserBoardAccess,
      });

      if (result.status === 'created' && result.uid) {
        const createdRecord: ManagedUserRecord = {
          uid: result.uid,
          email: newUserEmail.trim().toLowerCase(),
          displayName: newUserName.trim() || newUserEmail.split('@')[0],
          role: newUserRole,
          jobRole: newUserJobRole,
          mustChangePassword: newUserMustChangePassword,
          personalBoardId: `board-user-${result.uid}`,
          departmentIds: newUserDepts,
          permissions: newUserPerms,
          boardAccess: newUserBoardAccess,
          active: true,
          createdAt: new Date().toISOString(),
        };
        await onSyncVisibility([...users, createdRecord], boards);
        setUserFeedback({
          kind: 'ok',
          text: `تم إضافة المستخدم "${createdRecord.displayName}" وإنشاء بورده الشخصي وكارت "المهام الواردة" تلقائياً في عملية واحدة.`,
        });
        setNewUserName('');
        setNewUserEmail('');
        setNewUserPassword('');
        setNewUserDepts([]);
        setNewUserBoardAccess({});
        setShowAddUser(false);
      } else {
        setUserFeedback({
          kind: 'warn',
          text: result.message || 'تم حفظ الدعوة والصلاحيات للمستخدم.',
        });
        setShowAddUser(false);
      }
    } catch (err) {
      setUserFeedback({
        kind: 'err',
        text: formatAuthErrorArabic(err).text,
      });
    } finally {
      setCreatingUser(false);
    }
  };

  const handleSaveEditUser = async () => {
    if (!editingUser) return;
    setSavingUser(true);
    try {
      await adminUpdateManagedUser(
        editingUser.uid,
        {
          displayName: editingUser.displayName,
          role: editingUser.role,
          jobRole: editingUser.jobRole || (editingUser.role === 'admin' ? 'admin' : 'member'),
          departmentIds: editingUser.departmentIds,
          permissions: editingUser.permissions,
          boardAccess: editingBoardAccess,
          active: editingUser.active,
        },
        editingUser.email
      );
      const updatedUser: ManagedUserRecord = {
        ...editingUser,
        boardAccess: editingBoardAccess,
      };
      const nextUsers = users.map((u) => (u.uid === editingUser.uid ? updatedUser : u));
      await onSyncVisibility(nextUsers, boards);
      await sendNotificationInFirestore(editingUser.uid, {
        title: 'تم تحديث صلاحياتك وبورداتك المخصصة',
        message: `قام المدير بتحديث صلاحيات وصولك للبوردات والأقسام (${ROLE_LABELS[editingUser.role].label}).`,
        type: 'permission',
      });
      setUserFeedback({
        kind: 'ok',
        text: `تم حفظ تعديلات المستخدم "${editingUser.displayName}" بنجاح.`,
      });
      setEditingUser(null);
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (uid: string) => {
    if (uid === currentAdminUid) return;
    await adminDeleteManagedUser(uid);
    const nextUsers = users.filter((u) => u.uid !== uid);
    await onSyncVisibility(nextUsers, boards);
    setConfirmDeleteUid(null);
  };

  const handleAddDepartment = async (e: FormEvent) => {
    e.preventDefault();
    if (!newDeptName.trim()) return;
    setSavingDept(true);
    try {
      await createDepartmentInFirestore(currentAdminUid, newDeptName.trim(), newDeptColor, newDeptDesc.trim());
      setNewDeptName('');
      setNewDeptDesc('');
    } finally {
      setSavingDept(false);
    }
  };

  const handleSaveEditDept = async (deptId: string) => {
    if (!editDeptName.trim()) return;
    await updateDepartmentInFirestore(deptId, { name: editDeptName.trim(), color: editDeptColor });
    setEditingDeptId(null);
  };

  // Dedicated Sub-Page 1: Purge Boards Page
  if (showPurgeConfirm) {
    return (
      <PurgeBoardsPage
        boards={boards}
        initialMode="exceptClients"
        onExecute={async (mode) => {
          if (mode === 'all') {
            await purgeAllWorkspaceBoards(users);
            await onSyncVisibility(users, []);
            setPurgeFeedback({
              kind: 'ok',
              text: 'تم حذف جميع اللوحات من مساحة العمل بنجاح.',
            });
          } else {
            await purgeAllBoardsExceptClients(users);
            const remaining = boards.filter(
              (b) => b.id === FIXED_CLIENTS_BOARD_ID || b.boardKind === 'clients'
            );
            await onSyncVisibility(users, remaining);
            setPurgeFeedback({
              kind: 'ok',
              text: 'تم حذف كافة اللوحات الأخرى والإبقاء على لوحة العملاء فقط.',
            });
          }
        }}
        onBack={() => setShowPurgeConfirm(false)}
      />
    );
  }

  // Dedicated Sub-Page 2: Add New User Page
  if (showAddUser) {
    return (
      <div className="min-h-screen bg-transparent text-white flex flex-col">
        <header className="sticky top-0 z-30 bg-[#242424]/95 backdrop-blur-md border-b border-[#333333] px-4 sm:px-8 py-3.5">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setShowAddUser(false);
                  setUserFeedback(null);
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors shrink-0"
              >
                <ArrowRight className="w-4 h-4 text-blue-400" />
                <span>العودة للمستخدمين</span>
              </button>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-lg font-bold text-white truncate flex items-center gap-2">
                  <UserPlus className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400 shrink-0" />
                  <span className="truncate">إضافة مستخدم جديد وتحديد بورداته</span>
                </h1>
                <p className="text-[11px] text-gray-400 hidden sm:block">
                  أنشئ حساب مستخدم جديد وحدد دوره الوظيفي وأقسامه والبوردات المصرح له بدخولها
                </p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 md:pl-20 py-6 pb-28 md:pb-12">
          <form onSubmit={handleCreateUser} className="space-y-6">
            {userFeedback && (
              <div
                className={`p-4 rounded-2xl text-xs sm:text-sm border ${
                  userFeedback.kind === 'ok'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                    : userFeedback.kind === 'warn'
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                    : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                }`}
              >
                {userFeedback.text}
              </div>
            )}

            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-4">
              <h2 className="text-sm font-bold text-white border-b border-[#383838] pb-3">
                1. بيانات الحساب الأساسية
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">الاسم الكامل</label>
                  <input
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="مثال: يوسف أحمد"
                    className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">البريد الإلكتروني</label>
                  <input
                    type="email"
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="user@example.com"
                    dir="ltr"
                    className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">كلمة المرور (6 أحرف فأكثر)</label>
                  <input
                    type="password"
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5">الدور الوظيفي (مصفوفة الصلاحيات)</label>
                  <SmoothDropdown
                    value={newUserJobRole}
                    onChange={(val) => {
                      const jr = val as EnterpriseJobRole;
                      setNewUserJobRole(jr);
                      if (jr === 'admin') {
                        handleRoleSelectForNew('admin');
                      } else if (jr === 'sales') {
                        setNewUserRole('member');
                        setNewUserPerms({
                          canCreateCards: true,
                          canEditCards: true,
                          canMoveCards: true,
                          canDeleteCards: true,
                        });
                      } else {
                        setNewUserRole('member');
                        setNewUserPerms({
                          canCreateCards: false,
                          canEditCards: false,
                          canMoveCards: true,
                          canDeleteCards: false,
                        });
                      }
                    }}
                    options={[
                      { value: 'sales', label: 'موظف المبيعات (ينشئ مهام للمصممين ويتابعها)', dotClassName: 'bg-emerald-400' },
                      { value: 'designer', label: 'المصمم (يستقبل في المهام الواردة ويغيّر حالة التنفيذ)', dotClassName: 'bg-purple-400' },
                      { value: 'member', label: 'باقي الموظفين (المهام المسندة إليه فقط)', dotClassName: 'bg-blue-400' },
                      { value: 'admin', label: 'المدير (صلاحيات كاملة للنظام)', dotClassName: 'bg-amber-400' },
                    ]}
                  />
                </div>
              </div>
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#343434] text-xs">
                <label className="flex items-center gap-2 cursor-pointer text-gray-300">
                  <input
                    type="checkbox"
                    checked={newUserMustChangePassword}
                    onChange={(e) => setNewUserMustChangePassword(e.target.checked)}
                    className="w-4 h-4 accent-blue-500 rounded"
                  />
                  <span>كلمة مرور مؤقتة (إلزام المستخدم بتغييرها عند أول تسجيل دخول)</span>
                </label>
                <span className="text-[11px] text-emerald-300 font-semibold">
                  ✓ يتم إنشاء بورد شخصي باسم الموظف + كارت أب &quot;المهام الواردة&quot; تلقائياً
                </span>
              </div>
            </section>

            {/* Granular Card Permissions */}
            {newUserRole !== 'admin' && (
              <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-4">
                <h2 className="text-sm font-bold text-white border-b border-[#383838] pb-3">
                  2. الصلاحيات التفصيلية للمهام
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(
                    [
                      { key: 'canCreateCards', label: 'إنشاء كروت ومهام' },
                      { key: 'canEditCards', label: 'تعديل الكروت' },
                      { key: 'canMoveCards', label: 'سحب ونقل الكروت' },
                      { key: 'canDeleteCards', label: 'حذف الكروت' },
                    ] as const
                  ).map((perm) => {
                    const active = newUserPerms[perm.key];
                    return (
                      <button
                        key={perm.key}
                        type="button"
                        onClick={() =>
                          setNewUserPerms((prev) => ({ ...prev, [perm.key]: !prev[perm.key] }))
                        }
                        className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition-colors ${
                          active
                            ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-200'
                            : 'bg-[#181818] border-[#383838] text-gray-400 hover:text-white'
                        }`}
                      >
                        <span>{perm.label}</span>
                        {active && <Check className="w-4 h-4 text-emerald-400" />}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Departments */}
            {departments.length > 0 && (
              <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-3">
                <h2 className="text-sm font-bold text-white border-b border-[#383838] pb-3">
                  الأقسام التابع لها المستخدم
                </h2>
                <div className="flex flex-wrap gap-2">
                  {departments.map((d) => {
                    const checked = newUserDepts.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() =>
                          setNewUserDepts((prev) =>
                            prev.includes(d.id) ? prev.filter((x) => x !== d.id) : [...prev, d.id]
                          )
                        }
                        className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs border flex items-center gap-2 transition-colors ${
                          checked
                            ? 'bg-purple-500/25 border-purple-500 text-purple-200 font-bold'
                            : 'bg-[#1C1C1C] border-[#444444] text-gray-300 hover:border-gray-500'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${(DEPT_COLORS[d.color] || DEPT_COLORS.blue).dot}`} />
                        <span>{d.name}</span>
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Board Access */}
            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-blue-300 flex items-center gap-2">
                  <FolderKanban className="w-4 h-4 text-blue-400" />
                  <span>البوردات المصرح بالدخول إليها ومستوى الصلاحية</span>
                </h2>
                <p className="text-xs text-gray-400 mt-1">
                  اختر بورد أو أكثر يسمح لهذا المستخدم بالدخول إليها وحدد صلاحية التعديل أو المشاهدة فقط لكل بورد.
                </p>
              </div>

              {boards.length === 0 ? (
                <p className="text-xs text-gray-500 py-4 text-center border border-dashed border-[#383838] rounded-xl">
                  لا توجد بوردات حالياً.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {boards.map((b) => {
                    const isAllowed = Boolean(newUserBoardAccess[b.id]);
                    const currentMode = newUserBoardAccess[b.id] || 'edit';
                    const isClients = b.id === FIXED_CLIENTS_BOARD_ID || b.boardKind === 'clients';

                    return (
                      <div
                        key={b.id}
                        className={`p-3.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                          isAllowed
                            ? 'bg-blue-600/15 border-blue-500/60'
                            : 'bg-[#1C1C1C] border-[#3E3E3E]'
                        }`}
                      >
                        <label className="flex items-center gap-2.5 cursor-pointer select-none min-w-0">
                          <input
                            type="checkbox"
                            checked={isAllowed}
                            onChange={() => toggleNewUserBoard(b.id)}
                            className="w-4 h-4 accent-blue-500 rounded cursor-pointer shrink-0"
                          />
                          <span className="text-xs sm:text-sm font-bold text-white truncate">{b.title}</span>
                          {isClients && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                              العملاء
                            </span>
                          )}
                        </label>

                        {isAllowed && (
                          <div className="flex items-center bg-[#181818] border border-[#444444] rounded-lg p-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setNewUserBoardMode(b.id, 'edit')}
                              className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                                currentMode === 'edit'
                                  ? 'bg-blue-600 text-white'
                                  : 'text-gray-400 hover:text-white'
                              }`}
                            >
                              تعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => setNewUserBoardMode(b.id, 'view')}
                              className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                                currentMode === 'view'
                                  ? 'bg-amber-600 text-white'
                                  : 'text-gray-400 hover:text-white'
                              }`}
                            >
                              مشاهدة
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowAddUser(false);
                  setUserFeedback(null);
                }}
                className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#404040] text-sm text-gray-300 hover:bg-[#2A2A2A]"
              >
                إلغاء والعودة
              </button>
              <button
                type="submit"
                disabled={creatingUser}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
              >
                {creatingUser ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>إنشاء المستخدم وحفظ صلاحيات البوردات</span>
              </button>
            </div>
          </form>
        </main>
      </div>
    );
  }

  // Dedicated Sub-Page 3: Edit User Permissions & Boards Page
  if (editingUser) {
    const isEditingSelf = editingUser.uid === currentAdminUid;
    return (
      <div className="min-h-screen bg-transparent text-white flex flex-col">
        <header className="sticky top-0 z-30 bg-[#242424]/95 backdrop-blur-md border-b border-[#333333] px-4 sm:px-8 py-3.5">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors shrink-0"
              >
                <ArrowRight className="w-4 h-4 text-blue-400" />
                <span>العودة للمستخدمين</span>
              </button>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-lg font-bold text-white truncate">
                  تعديل الحساب: {editingUser.displayName}
                </h1>
                <p className="text-xs text-gray-400 truncate" dir="ltr">
                  {editingUser.email}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={savingUser}
              onClick={() => void handleSaveEditUser()}
              className="min-h-[40px] px-4 sm:px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 disabled:opacity-50 shrink-0 transition-colors"
            >
              {savingUser ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>{savingUser ? 'جاري الحفظ...' : 'حفظ التعديلات'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 md:pl-20 py-6 pb-28 md:pb-12 space-y-6">
          {/* Basic Account Info */}
          <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-bold text-white border-b border-[#383838] pb-3">
              بيانات الحساب وحالة التفعيل
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-gray-300 font-semibold mb-1.5">الاسم الكامل</label>
                <input
                  value={editingUser.displayName}
                  onChange={(e) => setEditingUser({ ...editingUser, displayName: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-white text-sm focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs text-gray-300 font-semibold mb-1.5">الدور الوظيفي (المبيعات / المصمم / المدير)</label>
                <SmoothDropdown
                  value={editingUser.jobRole || (editingUser.role === 'admin' ? 'admin' : 'member')}
                  disabled={isEditingSelf}
                  onChange={(val) => {
                    const nextJobRole = val as EnterpriseJobRole;
                    const nextRole: UserRole = nextJobRole === 'admin' ? 'admin' : 'member';
                    setEditingUser({
                      ...editingUser,
                      role: nextRole,
                      jobRole: nextJobRole,
                      permissions:
                        nextJobRole === 'admin'
                          ? { ...DEFAULT_ROLE_PERMISSIONS.admin }
                          : nextJobRole === 'sales'
                          ? { canCreateCards: true, canEditCards: true, canMoveCards: true, canDeleteCards: true }
                          : { canCreateCards: false, canEditCards: false, canMoveCards: true, canDeleteCards: false },
                    });
                  }}
                  options={[
                    { value: 'sales', label: 'موظف المبيعات', dotClassName: 'bg-emerald-400' },
                    { value: 'designer', label: 'المصمم', dotClassName: 'bg-purple-400' },
                    { value: 'member', label: 'موظف قسم', dotClassName: 'bg-blue-400' },
                    { value: 'admin', label: 'مدير النظام', dotClassName: 'bg-amber-400' },
                  ]}
                />
              </div>

              <div>
                <label className="block text-xs text-gray-300 font-semibold mb-1.5">حالة الحساب</label>
                <button
                  type="button"
                  disabled={isEditingSelf}
                  onClick={() => setEditingUser({ ...editingUser, active: !editingUser.active })}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border font-bold text-xs sm:text-sm transition-colors ${
                    editingUser.active
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                      : 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                  } disabled:opacity-50`}
                >
                  {editingUser.active ? 'نشط ومفعّل' : 'موقوف / بانتظار التفعيل'}
                </button>
              </div>
            </div>
          </section>

          {/* Granular Card Permissions */}
          {editingUser.role !== 'admin' && (
            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-4">
              <h2 className="text-sm font-bold text-white border-b border-[#383838] pb-3">
                الصلاحيات التفصيلية للمهام
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {(
                  [
                    { key: 'canCreateCards', label: 'إنشاء كروت ومهام' },
                    { key: 'canEditCards', label: 'تعديل الكروت' },
                    { key: 'canMoveCards', label: 'سحب ونقل الكروت' },
                    { key: 'canDeleteCards', label: 'حذف الكروت' },
                  ] as const
                ).map((perm) => {
                  const active = editingUser.permissions[perm.key];
                  return (
                    <button
                      key={perm.key}
                      type="button"
                      onClick={() =>
                        setEditingUser({
                          ...editingUser,
                          permissions: {
                            ...editingUser.permissions,
                            [perm.key]: !active,
                          },
                        })
                      }
                      className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition-colors ${
                        active
                          ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-200'
                          : 'bg-[#1C1C1C] border-[#444444] text-gray-400 hover:text-white'
                      }`}
                    >
                      <span>{perm.label}</span>
                      {active && <Check className="w-4 h-4 text-emerald-400" />}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Department assignment */}
          {departments.length > 0 && (
            <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-3">
              <h2 className="text-sm font-bold text-white border-b border-[#383838] pb-3">
                الأقسام المحددة
              </h2>
              <div className="flex flex-wrap gap-2">
                {departments.map((d) => {
                  const selected = editingUser.departmentIds.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() =>
                        setEditingUser({
                          ...editingUser,
                          departmentIds: selected
                            ? editingUser.departmentIds.filter((x) => x !== d.id)
                            : [...editingUser.departmentIds, d.id],
                        })
                      }
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl border flex items-center gap-2 text-xs transition-colors ${
                        selected
                          ? 'bg-purple-500/25 border-purple-500 text-purple-200 font-bold'
                          : 'bg-[#1C1C1C] border-[#444444] text-gray-400 hover:text-white'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${(DEPT_COLORS[d.color] || DEPT_COLORS.blue).dot}`} />
                      <span>{d.name}</span>
                      {selected && <Check className="w-3.5 h-3.5" />}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Board Access Permissions Selector */}
          <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-blue-300 flex items-center gap-2">
                <FolderKanban className="w-4 h-4 text-blue-400" />
                <span>تحديد البوردات المسموحة لهذا المستخدم وصلاحيته</span>
              </h2>
              <p className="text-xs text-gray-400 mt-1">
                حدد البوردات التي يحق لهذا المستخدم الوصول إليها، واختر هل صلاحيته «تعديل» أم «مشاهدة فقط».
              </p>
            </div>

            {boards.length === 0 ? (
              <p className="text-xs text-gray-500 py-4 text-center border border-dashed border-[#383838] rounded-xl">
                لا توجد بوردات حالياً.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {boards.map((b) => {
                  const isAllowed = Boolean(editingBoardAccess[b.id]);
                  const currentMode = editingBoardAccess[b.id] || 'edit';
                  const isClients = b.id === FIXED_CLIENTS_BOARD_ID || b.boardKind === 'clients';

                  return (
                    <div
                      key={b.id}
                      className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 ${
                        isAllowed
                          ? 'bg-blue-600/15 border-blue-500/55'
                          : 'bg-[#1C1C1C] border-[#3E3E3E]'
                      }`}
                    >
                      <label className="flex items-center gap-2.5 cursor-pointer select-none min-w-0">
                        <input
                          type="checkbox"
                          checked={isAllowed}
                          onChange={() => toggleEditUserBoard(b.id)}
                          className="w-4 h-4 accent-blue-500 rounded cursor-pointer shrink-0"
                        />
                        <span className="text-xs sm:text-sm font-bold text-white truncate">{b.title}</span>
                        {isClients && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                            العملاء
                          </span>
                        )}
                      </label>

                      {isAllowed && (
                        <div className="flex items-center bg-[#181818] border border-[#444444] rounded-lg p-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setEditUserBoardMode(b.id, 'edit')}
                            className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                              currentMode === 'edit'
                                ? 'bg-blue-600 text-white'
                                : 'text-gray-400 hover:text-white'
                            }`}
                          >
                            تعديل
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditUserBoardMode(b.id, 'view')}
                            className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                              currentMode === 'view'
                                ? 'bg-amber-600 text-white'
                                : 'text-gray-400 hover:text-white'
                            }`}
                          >
                            مشاهدة فقط
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setEditingUser(null)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#444444] text-sm text-gray-300 hover:bg-[#2A2A2A]"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={savingUser}
              onClick={() => void handleSaveEditUser()}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold disabled:opacity-50"
            >
              {savingUser ? 'جاري الحفظ...' : 'حفظ التعديلات'}
            </button>
          </div>
        </main>
      </div>
    );
  }

  // Filter & Grouping Logic — Guarantee ZERO user accounts ever vanish
  const activeUsersCount = users.filter((u) => u.active).length;
  const pendingUsersCount = users.filter((u) => !u.active).length;
  const validDeptIds = new Set(departments.map((d) => d.id));

  const filteredUsersList = users.filter((u) => {
    if (accountStatusFilter === 'active' && !u.active) return false;
    if (accountStatusFilter === 'pending' && u.active) return false;
    const q = userSearchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (ROLE_LABELS[u.role]?.label || '').toLowerCase().includes(q)
    );
  });

  const filteredInvitesList = invites.filter((inv) => {
    const q = userSearchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      inv.displayName.toLowerCase().includes(q) ||
      inv.email.toLowerCase().includes(q)
    );
  });

  // Users who have NO valid existing department (fixes hidden users when department was deleted or missing)
  const unassignedUsers = filteredUsersList.filter(
    (u) => !u.departmentIds.some((id) => validDeptIds.has(id))
  );

  const renderUserCard = (u: ManagedUserRecord, keyPrefix: string) => {
    const isSelf = u.uid === currentAdminUid;
    const roleMeta = ROLE_LABELS[u.role] || ROLE_LABELS.member;
    const userAccessMap = u.boardAccess || {};
    const grantedBoards = boards.filter((b) => userAccessMap[b.id]);
    const validUserDepts = u.departmentIds
      .map((dId) => departments.find((d) => d.id === dId))
      .filter((d): d is DepartmentRecord => Boolean(d));
    const initialLetter = (u.displayName || u.email || 'U').trim().charAt(0).toUpperCase();
    const isToggling = togglingUid === u.uid;

    return (
      <div
        key={`${keyPrefix}-${u.uid}`}
        className={`bg-[#262626] border rounded-2xl p-4 sm:p-5 space-y-3.5 transition-colors ${
          !u.active
            ? 'border-amber-500/40 hover:border-amber-400/70'
            : 'border-[#383838] hover:border-[#4E4E4E]'
        }`}
      >
        {/* Account Identity Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="relative shrink-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold border ${
                  u.role === 'admin'
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : u.active
                    ? 'bg-blue-500/15 border-blue-500/35 text-blue-300'
                    : 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                }`}
              >
                {initialLetter}
              </div>
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#242424] ${
                  u.active ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
            </div>

            <div className="min-w-0">
              <div className="text-sm font-bold text-white flex items-center gap-1.5 flex-wrap">
                <span className="truncate">{u.displayName}</span>
                {isSelf && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    أنت (المدير)
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-xs text-gray-400 truncate" dir="ltr">
                  {u.email}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyEmail(u.uid, u.email)}
                  className="p-1 rounded hover:bg-[#333333] text-gray-500 hover:text-gray-200 transition-colors shrink-0"
                  title="نسخ البريد الإلكتروني"
                >
                  {copiedEmailUid === u.uid ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <span
            className={`text-[11px] px-2.5 py-1 rounded-lg border shrink-0 font-semibold ${
              (u.jobRole && JOB_ROLE_LABELS[u.jobRole]?.className) || roleMeta.className
            }`}
          >
            {(u.jobRole && JOB_ROLE_LABELS[u.jobRole]?.label) || roleMeta.label}
          </span>
        </div>

        {/* Status, Date & Permissions Summary */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[11px] text-gray-400">
          <span
            className={`font-semibold flex items-center gap-1 ${
              u.active ? 'text-emerald-300' : 'text-amber-300'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${u.active ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {u.active ? 'حساب نشط' : 'موقوف / بانتظار التفعيل'}
          </span>
          {u.createdAt && (
            <>
              <span className="text-gray-600">·</span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <CalendarDays className="w-3 h-3 text-gray-500" />
                {new Date(u.createdAt).toLocaleDateString('ar', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
            </>
          )}
        </div>

        {/* Granular permissions row */}
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          {u.permissions.canCreateCards && (
            <span className="px-2 py-0.5 rounded bg-[#1B1B1B] border border-[#343434] text-gray-300">
              إنشاء كروت
            </span>
          )}
          {u.permissions.canEditCards && (
            <span className="px-2 py-0.5 rounded bg-[#1B1B1B] border border-[#343434] text-gray-300">
              تعديل
            </span>
          )}
          {u.permissions.canMoveCards && (
            <span className="px-2 py-0.5 rounded bg-[#1B1B1B] border border-[#343434] text-gray-300">
              سحب ونقل
            </span>
          )}
          {u.permissions.canDeleteCards && (
            <span className="px-2 py-0.5 rounded bg-[#1B1B1B] border border-[#343434] text-gray-300">
              حذف
            </span>
          )}
          {!u.permissions.canCreateCards &&
            !u.permissions.canEditCards &&
            !u.permissions.canMoveCards &&
            !u.permissions.canDeleteCards && (
              <span className="px-2 py-0.5 rounded bg-[#1B1B1B] border border-[#343434] text-gray-400">
                عرض ومشاهدة فقط
              </span>
            )}
        </div>

        {/* Assigned Departments */}
        {validUserDepts.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-gray-400 font-semibold">الأقسام:</span>
            {validUserDepts.map((dept) => {
              const colMeta = DEPT_COLORS[dept.color] || DEPT_COLORS.blue;
              return (
                <span key={dept.id} className={`text-[10px] px-2 py-0.5 rounded-md border ${colMeta.badge}`}>
                  {dept.name}
                </span>
              );
            })}
          </div>
        )}

        {/* Granted Boards Access Summary */}
        <div className="pt-2.5 border-t border-[#323232] space-y-1.5">
          <div className="text-[11px] font-bold text-gray-300 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <FolderKanban className="w-3.5 h-3.5 text-blue-400" />
              <span>البوردات المصرح بدخولها</span>
            </span>
            {u.role === 'admin' ? (
              <span className="text-[10px] text-amber-300 font-bold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                وصول كامل (مدير)
              </span>
            ) : (
              <span className="text-[11px] text-gray-400 tabular-nums">
                {grantedBoards.length} بورد
              </span>
            )}
          </div>

          {u.role !== 'admin' && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {grantedBoards.length === 0 ? (
                <span className="text-[11px] text-gray-500">
                  لم يتم تخصيص بوردات بعد — اضغط «تعديل الصلاحيات» للتحديد
                </span>
              ) : (
                grantedBoards.map((b) => {
                  const access = userAccessMap[b.id];
                  const isEdit = access === 'edit';
                  return (
                    <span
                      key={b.id}
                      className={`text-[10px] px-2 py-0.5 rounded-lg border flex items-center gap-1 ${
                        isEdit
                          ? 'bg-blue-500/15 border-blue-500/35 text-blue-300'
                          : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                      }`}
                    >
                      <span className="font-semibold">{b.title}</span>
                      <span className="text-[9px] opacity-80">({isEdit ? 'تعديل' : 'مشاهدة'})</span>
                    </span>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="pt-2.5 border-t border-[#323232] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setEditingUser({
                  ...u,
                  permissions: { ...u.permissions },
                  departmentIds: [...u.departmentIds],
                });
                setEditingBoardAccess({ ...(u.boardAccess || {}) });
              }}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/35 text-xs text-blue-300 hover:text-blue-200 flex items-center gap-1.5 font-semibold transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>تعديل الصلاحيات والبوردات</span>
            </button>

            {!isSelf && onViewAsUser && (
              <button
                type="button"
                onClick={() => onViewAsUser(u)}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs text-amber-300 hover:text-amber-200 flex items-center gap-1.5 font-semibold transition-colors"
                title="عرض الموقع كما يراه هذا المستخدم (قراءة فقط)"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>عرض الموقع كما يراه</span>
              </button>
            )}

            {!isSelf && (
              <button
                type="button"
                disabled={isToggling}
                onClick={() => void handleQuickToggleActive(u)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                  u.active
                    ? 'bg-[#1C1C1C] hover:bg-amber-500/15 border-[#3C3C3C] hover:border-amber-500/40 text-gray-300 hover:text-amber-300'
                    : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
                }`}
              >
                {isToggling ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <UserCheck className="w-3.5 h-3.5" />
                )}
                <span>{u.active ? 'تعطيل وإنهاء الجلسات' : 'تفعيل الحساب الآن'}</span>
              </button>
            )}
          </div>

          {!isSelf && (
            confirmDeleteUid === u.uid ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleDeleteUser(u.uid)}
                  className="min-h-[34px] text-xs px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold"
                >
                  تأكيد الحذف
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteUid(null)}
                  className="min-h-[34px] text-xs px-2.5 py-1 rounded-lg bg-[#3A3A3A] text-gray-300"
                >
                  إلغاء
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteUid(u.uid)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 transition-colors"
                title="حذف المستخدم"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-transparent text-white flex flex-col">
      {/* Top Header Navigation (Desktop/Tablet) */}
      <header className="hidden md:block sticky top-0 z-30 bg-[#242424]/95 backdrop-blur-md border-b border-[#333333] px-4 sm:px-8 py-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onBack?.()}
              className="px-3.5 py-2 rounded-xl bg-[#2F2F2F] hover:bg-[#383838] border border-[#444444] text-gray-200 hover:text-white text-xs font-bold flex items-center gap-2 transition-colors"
            >
              <ArrowRight className="w-4 h-4 text-blue-400" />
              <span>العودة للرئيسية واللوحات</span>
            </button>
            <div className="h-6 w-px bg-[#3E3E3E] hidden sm:block" />
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base sm:text-lg font-bold">إدارة حسابات المستخدمين والصلاحيات</h1>
                <p className="text-[11px] text-gray-400">
                  مشاهدة كافة الحسابات المسجلة على الموقع، وتفعيلها وتحديد بورداتها وأقسامها
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center bg-[#2F2F2F] p-1 rounded-xl border border-[#444444]">
              <button
                type="button"
                onClick={() => setTab('users')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  tab === 'users'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-300 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>الحسابات ({users.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('departments')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  tab === 'departments'
                    ? 'bg-purple-600 text-white'
                    : 'text-gray-300 hover:text-white'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>الأقسام ({departments.length})</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-8 md:pl-20 pb-28 md:pb-10 space-y-6">
        {/* Mobile Controls */}
        <div className="md:hidden space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onBack?.()}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-[#262626] border border-[#383838] text-gray-200 text-xs font-bold flex items-center gap-1.5"
            >
              <ArrowRight className="w-4 h-4 text-blue-400" />
              <span>رجوع</span>
            </button>
            <h1 className="text-sm font-bold text-white truncate">حسابات المستخدمين ({users.length})</h1>
            <button
              type="button"
              onClick={() => setShowPurgeConfirm(true)}
              className="min-h-[40px] px-2.5 py-2 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-1"
              title="حذف اللوحات"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center bg-[#262626] p-1 rounded-xl border border-[#383838]">
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`flex-1 min-h-[40px] py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'users' ? 'bg-blue-600 text-white' : 'text-gray-300 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>الحسابات ({users.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('departments')}
              className={`flex-1 min-h-[40px] py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'departments' ? 'bg-purple-600 text-white' : 'text-gray-300 hover:text-white'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>الأقسام ({departments.length})</span>
            </button>
          </div>
        </div>

        {purgeFeedback && (
          <div
            className={`p-4 rounded-2xl text-xs sm:text-sm border flex items-center justify-between gap-3 ${
              purgeFeedback.kind === 'ok'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{purgeFeedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setPurgeFeedback(null)}
              className="p-1 hover:bg-black/20 rounded text-gray-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {tab === 'users' ? (
          <div className="space-y-6">
            {/* Summary Metrics & Primary CTA */}
            <div className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
                <div className="bg-[#1C1C1C] border border-[#383838] rounded-xl px-3.5 py-2.5">
                  <div className="text-[11px] text-gray-400">إجمالي الحسابات</div>
                  <div className="text-lg font-bold text-white tabular-nums mt-0.5">{users.length}</div>
                </div>
                <div className="bg-[#1C1C1C] border border-[#383838] rounded-xl px-3.5 py-2.5">
                  <div className="text-[11px] text-gray-400">حسابات نشطة</div>
                  <div className="text-lg font-bold text-emerald-400 tabular-nums mt-0.5">{activeUsersCount}</div>
                </div>
                <div className="bg-[#1C1C1C] border border-[#383838] rounded-xl px-3.5 py-2.5">
                  <div className="text-[11px] text-gray-400">بانتظار التفعيل</div>
                  <div className="text-lg font-bold text-amber-400 tabular-nums mt-0.5">{pendingUsersCount}</div>
                </div>
                <div className="bg-[#1C1C1C] border border-[#383838] rounded-xl px-3.5 py-2.5">
                  <div className="text-[11px] text-gray-400">دعوات معلقة</div>
                  <div className="text-lg font-bold text-blue-400 tabular-nums mt-0.5">{invites.length}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onOpenPermissionsMatrix && (
                  <button
                    type="button"
                    onClick={onOpenPermissionsMatrix}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/45 text-purple-200 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Shield className="w-4 h-4 text-purple-300" />
                    <span>مصفوفة الصلاحيات (البوردات وكروت الأب)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setUserFeedback(null);
                    setShowAddUser(true);
                  }}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>إضافة مستخدم جديد وتحديد بورداته</span>
                </button>
              </div>
            </div>

            {userFeedback && (
              <div
                className={`p-3.5 rounded-xl text-xs sm:text-sm border flex items-center justify-between gap-3 ${
                  userFeedback.kind === 'ok'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                    : userFeedback.kind === 'warn'
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                    : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                }`}
              >
                <span>{userFeedback.text}</span>
                <button
                  type="button"
                  onClick={() => setUserFeedback(null)}
                  className="p-1 text-gray-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Filter Toolbar: Status tabs + View Mode + Search */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'all', label: `كل الحسابات (${users.length})` },
                    { id: 'active', label: `نشط (${activeUsersCount})` },
                    { id: 'pending', label: `موقوف / بانتظار التفعيل (${pendingUsersCount})` },
                    ...(invites.length > 0 ? [{ id: 'invites', label: `دعوات معلقة (${invites.length})` }] : []),
                  ] as { id: 'all' | 'active' | 'pending' | 'invites'; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAccountStatusFilter(item.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                      accountStatusFilter === item.id
                        ? 'bg-blue-600/20 border-blue-500 text-blue-200'
                        : 'bg-[#262626] border-[#383838] text-gray-400 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {accountStatusFilter !== 'invites' && (
                  <div className="flex items-center bg-[#262626] p-1 rounded-xl border border-[#383838] shrink-0">
                    <button
                      type="button"
                      onClick={() => setUsersViewMode('all')}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors ${
                        usersViewMode === 'all' ? 'bg-[#383838] text-white' : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>الكل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setUsersViewMode('departments')}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors ${
                        usersViewMode === 'departments' ? 'bg-[#383838] text-white' : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>حسب الأقسام</span>
                    </button>
                  </div>
                )}

                <div className="relative flex-1 sm:w-64">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={userSearchQuery}
                    onChange={(e) => setUserSearchQuery(e.target.value)}
                    placeholder="ابحث بالاسم أو البريد..."
                    className="w-full min-h-[38px] pr-8 pl-3 py-2 bg-[#1C1C1C] border border-[#444444] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* Accounts Directory Content */}
            {accountStatusFilter === 'invites' ? (
              <div className="space-y-3">
                {filteredInvitesList.length === 0 ? (
                  <div className="bg-[#262626] border border-dashed border-[#383838] rounded-2xl p-10 text-center text-sm text-gray-400">
                    لا توجد دعوات معلقة حالياً.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredInvitesList.map((inv) => (
                      <div
                        key={inv.id}
                        className="bg-[#262626] border border-amber-500/35 rounded-2xl p-4 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">{inv.displayName}</div>
                          <div className="text-xs text-gray-400 truncate mt-0.5" dir="ltr">
                            {inv.email}
                          </div>
                          <div className="text-[11px] text-amber-300 mt-1">
                            دعوة معلقة · {(ROLE_LABELS[inv.role] || ROLE_LABELS.member).label}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void adminDeleteInvite(inv.id)}
                          className="p-2 rounded-xl hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 shrink-0"
                          title="حذف الدعوة"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : usersViewMode === 'all' ? (
              /* All Accounts Grid View — Shows EVERY user registered on the website */
              filteredUsersList.length === 0 ? (
                <div className="bg-[#262626] border border-dashed border-[#383838] rounded-2xl p-10 text-center text-sm text-gray-400">
                  لا توجد حسابات مطابقة للبحث أو الفلتر الحالي.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
                  {filteredUsersList.map((u) => renderUserCard(u, 'all'))}
                </div>
              )
            ) : (
              /* Grouped by Department View */
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
                {departments.map((dept) => {
                  const deptUsers = filteredUsersList.filter((u) => u.departmentIds.includes(dept.id));
                  const colTheme = DEPT_COLORS[dept.color] || DEPT_COLORS.blue;
                  return (
                    <div
                      key={dept.id}
                      className={`bg-[#262626] border border-[#383838] border-t-4 ${colTheme.border} rounded-2xl p-4 space-y-3`}
                    >
                      <div className="flex items-center justify-between pb-2 border-b border-[#383838]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2.5 h-2.5 rounded-full ${colTheme.dot} shrink-0`} />
                          <h4 className="text-sm font-bold text-white truncate">{dept.name}</h4>
                        </div>
                        <span className="text-xs px-2.5 py-0.5 rounded-lg bg-[#1C1C1C] border border-[#444444] tabular-nums text-gray-300">
                          {deptUsers.length}
                        </span>
                      </div>

                      <div className="space-y-3">
                        {deptUsers.length === 0 ? (
                          <div className="text-center py-6 text-xs text-gray-500 border border-dashed border-[#383838] rounded-xl">
                            لا يوجد مستخدمون في هذا القسم
                          </div>
                        ) : (
                          deptUsers.map((u) => renderUserCard(u, dept.id))
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* General / Unassigned Users */}
                <div className="bg-[#262626] border border-[#383838] border-t-4 border-t-gray-500 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-[#383838]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-gray-400 shrink-0" />
                      <h4 className="text-sm font-bold text-white truncate">عام / بدون قسم محدد</h4>
                    </div>
                    <span className="text-xs px-2.5 py-0.5 rounded-lg bg-[#1C1C1C] border border-[#444444] tabular-nums text-gray-300">
                      {unassignedUsers.length}
                    </span>
                  </div>
                  <div className="space-y-3">
                    {unassignedUsers.length === 0 ? (
                      <div className="text-center py-6 text-xs text-gray-500 border border-dashed border-[#383838] rounded-xl">
                        كل المستخدمين مخصصون لأقسام
                      </div>
                    ) : (
                      unassignedUsers.map((u) => renderUserCard(u, 'unassigned'))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Pending Invites section when viewing 'all' */}
            {accountStatusFilter === 'all' && invites.length > 0 && (
              <div className="bg-[#262626] border border-[#383838] rounded-2xl p-4 sm:p-5 space-y-3">
                <h4 className="text-xs sm:text-sm font-bold text-amber-300 flex items-center gap-1.5">
                  <Mail className="w-4 h-4" />
                  <span>دعوات معلقة بانتظار تسجيل دخول العضو ({invites.length})</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredInvitesList.map((inv) => (
                    <div
                      key={inv.id}
                      className="bg-[#1C1C1C] border border-[#3E3E3E] rounded-xl p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{inv.displayName}</div>
                        <div className="text-[11px] text-gray-400 truncate" dir="ltr">
                          {inv.email}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void adminDeleteInvite(inv.id)}
                        className="p-1.5 rounded-lg hover:bg-rose-500/20 text-gray-400 hover:text-rose-400"
                        title="حذف الدعوة"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Departments Manager Tab */
          <div className="space-y-6">
            <form
              onSubmit={handleAddDepartment}
              className="bg-[#262626] border border-[#383838] rounded-2xl p-5 space-y-4"
            >
              <h3 className="text-sm font-bold text-purple-300 flex items-center gap-2">
                <Building2 className="w-4 h-4" />
                <span>إضافة قسم عمل جديد</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                  placeholder="اسم القسم (مثال: المبيعات، التصميم)..."
                  className="min-h-[42px] px-3 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:border-purple-500"
                />
                <SmoothDropdown
                  size="sm"
                  value={newDeptColor}
                  onChange={setNewDeptColor}
                  options={Object.entries(DEPT_COLORS).map(([k, v]) => ({
                    value: k,
                    label: `لون القسم: ${v.label}`,
                    dotClassName: v.dot,
                  }))}
                />
                <input
                  value={newDeptDesc}
                  onChange={(e) => setNewDeptDesc(e.target.value)}
                  placeholder="وصف مختصر للقسم (اختياري)..."
                  className="min-h-[42px] px-3 py-2.5 bg-[#1C1C1C] border border-[#444444] rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:border-purple-500"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingDept || !newDeptName.trim()}
                  className="min-h-[42px] px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة القسم</span>
                </button>
              </div>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {departments.map((d) => {
                const colTheme = DEPT_COLORS[d.color] || DEPT_COLORS.blue;
                const memberCount = users.filter((u) => u.departmentIds.includes(d.id)).length;
                const isEditing = editingDeptId === d.id;
                return (
                  <div
                    key={d.id}
                    className={`bg-[#262626] border border-[#383838] border-t-4 ${colTheme.border} rounded-2xl p-4 space-y-3`}
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <input
                          value={editDeptName}
                          onChange={(e) => setEditDeptName(e.target.value)}
                          className="w-full p-2.5 bg-[#1C1C1C] border border-purple-500 rounded-lg text-xs text-white"
                        />
                        <SmoothDropdown
                          size="sm"
                          value={editDeptColor}
                          onChange={setEditDeptColor}
                          options={Object.entries(DEPT_COLORS).map(([k, v]) => ({
                            value: k,
                            label: v.label,
                            dotClassName: v.dot,
                          }))}
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleSaveEditDept(d.id)}
                            className="px-3.5 py-2 rounded-lg bg-purple-600 text-white text-xs font-bold"
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingDeptId(null)}
                            className="px-3.5 py-2 rounded-lg bg-[#333333] text-gray-300 text-xs"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`w-2.5 h-2.5 rounded-full ${colTheme.dot}`} />
                            <h4 className="text-sm font-bold text-white truncate">{d.name}</h4>
                          </div>
                          <span className="text-xs text-gray-400 tabular-nums">{memberCount} أعضاء</span>
                        </div>
                        {d.description && (
                          <p className="text-xs text-gray-400 leading-relaxed">{d.description}</p>
                        )}
                        <div className="pt-2 border-t border-[#303030] flex items-center justify-end gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDeptId(d.id);
                              setEditDeptName(d.name);
                              setEditDeptColor(d.color);
                            }}
                            className="text-xs text-blue-300 hover:text-blue-200 flex items-center gap-1 font-semibold"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>تعديل</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteDepartmentFromFirestore(d.id)}
                            className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

// Keep UsersBoardModal wrapper for backwards compatibility (renders full page cleanly without popup overlay)
export function UsersBoardModal(props: UsersManagementPageProps & { isOpen?: boolean; onClose?: () => void }) {
  if (props.isOpen === false) return null;
  return (
    <UsersManagementPage
      {...props}
      onBack={props.onBack || props.onClose || (() => {})}
    />
  );
}

// Re-export LogOut icon helper badge for User Profile Menu in Headers
export function UserHeaderBadge({
  profile,
  isAdmin,
  departments,
  onSignOut,
}: {
  profile: ManagedUserRecord;
  isAdmin: boolean;
  departments: DepartmentRecord[];
  onSignOut: () => void;
}) {
  const userDepts = departments.filter((d) => profile.departmentIds.includes(d.id));
  return (
    <div className="flex items-center gap-2 bg-[#303030] border border-[#444444] rounded-xl px-2.5 py-1.5">
      <div className="hidden md:flex flex-col text-right leading-tight">
        <div className="text-xs font-bold text-white flex items-center gap-1.5">
          <span>{profile.displayName}</span>
          {isAdmin && (
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
              مدير
            </span>
          )}
        </div>
        {userDepts.length > 0 && (
          <div className="text-[10px] text-gray-400 truncate max-w-[140px]">
            {userDepts.map((d) => d.name).join('، ')}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={onSignOut}
        className="p-1.5 rounded-lg hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 transition-colors"
        title="تسجيل الخروج"
      >
        <LogOut className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
