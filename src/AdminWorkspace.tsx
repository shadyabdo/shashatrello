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
  signInWithGoogle,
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

  const handleGoogleSignIn = async () => {
    setErrorInfo(null);
    setInfoNotice(null);
    setLoading(true);
    try {
      await signInWithGoogle();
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
          <div className="w-12 h-12 rounded-2xl bg-blue-600/20 border border-blue-500/40 text-blue-400 flex items-center justify-center mx-auto mb-3">
            <FolderKanban className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-white">نظام TaskFlow الإداري</h1>
          <p className="text-xs text-gray-400 mt-1">
            إدارة الأقسام، المستخدمين، وصلاحيات رؤية الكروت على مستوى السيستم
          </p>
        </div>

        {/* Quick Google Sign In */}
        <div className="p-4 pb-0">
          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleSignIn}
            className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-gray-100 text-gray-900 font-bold text-xs sm:text-sm flex items-center justify-center gap-2.5 transition-colors shadow-sm disabled:opacity-50"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
            </svg>
            <span>تسجيل الدخول السريع بحساب Google</span>
          </button>
          <div className="flex items-center gap-2 my-3 text-[11px] text-gray-500">
            <div className="flex-1 h-px bg-[#383838]"></div>
            <span>أو تسجيل الدخول اليدوي</span>
            <div className="flex-1 h-px bg-[#383838]"></div>
          </div>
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
                    <div className="bg-[#1C1C1C] border border-[#3C3C3C] rounded-lg p-2.5 text-[11px] text-gray-300 leading-relaxed">
                      لتفعيل الإيميل والباسوورد: افتح Firebase Console ← Authentication ← Sign-in method ← فعّل{' '}
                      <span className="text-white font-mono">Email/Password</span>.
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
// 2. NOTIFICATIONS & ALERTS BELL ICON + DRAWER
// ==========================================
export function NotificationsBell({
  notifications,
  isAdmin,
  users,
  departments,
}: {
  notifications: NotificationRecord[];
  isAdmin: boolean;
  users: ManagedUserRecord[];
  departments: DepartmentRecord[];
}) {
  const [isOpen, setIsOpen] = useState(false);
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
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="relative p-2 rounded-xl bg-[#303030] hover:bg-[#3A3A3A] border border-[#444444] text-gray-200 hover:text-white transition-colors"
        title="التنبيهات والإشعارات"
      >
        <Bell className="w-4 h-4 text-amber-400" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center border border-[#242424]">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            onClick={() => setIsOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.22, ease: SMOOTH_EASE }}
              className="bg-[#262626] border border-[#3E3E3E] rounded-2xl w-[500px] max-w-[95vw] max-h-[85vh] flex flex-col text-white overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="p-4 sm:p-5 border-b border-[#343434] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold">التنبيهات والإشعارات</h3>
                    <p className="text-[11px] text-gray-400">
                      {unreadCount > 0 ? `${unreadCount} تنبيهات غير مقروءة` : 'كل التنبيهات مقروءة'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void markAllNotificationsReadInFirestore(unreadIds)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#303030] hover:bg-[#3A3A3A] border border-[#444444] text-[11px] text-blue-300 transition-colors"
                    >
                      قراءة الكل
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setShowBroadcast(!showBroadcast)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors flex items-center gap-1 ${
                        showBroadcast
                          ? 'bg-blue-600 border-blue-500 text-white'
                          : 'bg-blue-500/15 border-blue-500/30 text-blue-300 hover:bg-blue-500/25'
                      }`}
                    >
                      <Send className="w-3 h-3" />
                      <span>إرسال تنبيه</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="p-1.5 hover:bg-[#333333] rounded-xl text-gray-400 hover:text-white transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Admin Broadcast Form */}
              <AnimatePresence initial={false}>
                {isAdmin && showBroadcast && (
                  <motion.form
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    onSubmit={handleSendAlert}
                    className="overflow-hidden border-b border-[#343434] bg-[#202020]"
                  >
                    <div className="p-4 space-y-3">
                      <div className="text-xs font-bold text-blue-300 flex items-center gap-1.5">
                        <Send className="w-3.5 h-3.5" />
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
                            className={`py-1.5 px-2 rounded-lg text-[11px] border transition-colors ${
                              targetScope === opt.id
                                ? 'bg-blue-600/25 border-blue-500 text-white font-bold'
                                : 'bg-[#262626] border-[#3C3C3C] text-gray-400'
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
                        className="w-full p-2 bg-[#1A1A1A] border border-[#444444] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                      />
                      <textarea
                        value={alertMessage}
                        onChange={(e) => setAlertMessage(e.target.value)}
                        rows={2}
                        placeholder="نص الإشعار أو التعليمات..."
                        className="w-full p-2 bg-[#1A1A1A] border border-[#444444] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 resize-none"
                      />
                      {sentFeedback && <p className="text-[11px] text-emerald-400">{sentFeedback}</p>}
                      <button
                        type="submit"
                        disabled={sending || !alertTitle.trim() || !alertMessage.trim()}
                        className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition-colors disabled:opacity-40"
                      >
                        {sending ? 'جاري الإرسال...' : 'إرسال الإشعار الآن'}
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>

              {/* Notifications List */}
              <div className="flex-1 overflow-y-auto p-4 space-y-2.5 scrollbar-thin">
                {notifications.length === 0 ? (
                  <div className="text-center py-12 text-gray-500 text-xs">
                    <Bell className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    لا توجد تنبيهات حالياً
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => {
                        if (!n.read) void markNotificationReadInFirestore(n.id);
                      }}
                      className={`p-3.5 rounded-xl border transition-colors cursor-pointer ${
                        n.read
                          ? 'bg-[#202020] border-[#333333] text-gray-300'
                          : 'bg-blue-600/10 border-blue-500/40 text-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {!n.read && <span className="w-2 h-2 rounded-full bg-blue-400 flex-shrink-0" />}
                          <h4 className="text-xs font-bold">{n.title}</h4>
                        </div>
                        <span className="text-[10px] text-gray-500 font-mono flex-shrink-0">
                          {new Date(n.createdAt).toLocaleDateString('ar', {
                            day: 'numeric',
                            month: 'short',
                          })}
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 mt-1.5 leading-relaxed">{n.message}</p>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// ==========================================
// 3. VISIBILITY CONTROL MODAL (SYSTEM / DEPT / COLUMN / CARD / USER)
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

  // Preview who among non-admin active users will see this item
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
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#262626] border border-[#3E3E3E] rounded-2xl w-[640px] max-w-[96vw] max-h-[90vh] flex flex-col text-white overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b border-[#343434] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-400">
              <Eye className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">{typeLabel}</h3>
              <p className="text-xs text-gray-400 truncate">{targetTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-[#333333] rounded-xl text-gray-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 scrollbar-thin">
          {/* Column Department Assignment */}
          {targetType === 'column' && (
            <div className="bg-[#1F1F1F] border border-[#363636] rounded-xl p-4 space-y-2">
              <label className="text-xs font-bold text-gray-200 flex items-center gap-1.5">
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
              <p className="text-[11px] text-gray-400">
                عند ربط القائمة بقسم، تظهر القائمة وكروتها تلقائياً لأعضاء هذا القسم (ما لم يتم استبعادهم أو تحديد وضع خاص).
              </p>
            </div>
          )}

          {/* System vs Restricted Mode */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-gray-200">نطاق الرؤية على مستوى السيستم</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setVisibilityMode('system')}
                className={`p-3 rounded-xl border text-right transition-colors ${
                  visibilityMode === 'system'
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-white'
                    : 'bg-[#1F1F1F] border-[#383838] text-gray-400 hover:text-white'
                }`}
              >
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>عام على مستوى السيستم</span>
                </div>
                <p className="text-[11px] text-gray-400 mt-1">
                  يرى الجميع هذا العنصر ما عدا الأقسام أو المستخدمين المستبعدين بالأسفل.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setVisibilityMode('restricted')}
                className={`p-3 rounded-xl border text-right transition-colors ${
                  visibilityMode === 'restricted'
                    ? 'bg-amber-500/15 border-amber-500/50 text-white'
                    : 'bg-[#1F1F1F] border-[#383838] text-gray-400 hover:text-white'
                }`}
              >
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-amber-400" />
                  <span>مقيد (للمحددين فقط)</span>
                </div>
                <p className="text-[11px] text-gray-400 mt-1">
                  لا يرى هذا العنصر إلا المدير + الأقسام والمستخدمون المسموح لهم فقط.
                </p>
              </button>
            </div>
          </div>

          {/* Department-Level Controls */}
          <div className="bg-[#1F1F1F] border border-[#363636] rounded-xl p-4 space-y-4">
            <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-purple-400" />
              <span>التحكم على مستوى الأقسام (من يرى ومن لا يرى)</span>
            </h4>

            {departments.length === 0 ? (
              <p className="text-xs text-gray-500">لا توجد أقسام مضافة بعد. أضف أقساماً من بورد المستخدمين.</p>
            ) : (
              <>
                {visibilityMode === 'restricted' && (
                  <div className="space-y-2">
                    <div className="text-[11px] text-emerald-300 font-medium">أقسام مسموح لها بالرؤية:</div>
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
                            className={`px-3 py-1.5 rounded-xl text-xs border flex items-center gap-1.5 transition-colors ${
                              selected
                                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200 font-bold'
                                : 'bg-[#262626] border-[#404040] text-gray-300 hover:border-gray-500'
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${(DEPT_COLORS[d.color] || DEPT_COLORS.blue).dot}`}
                            />
                            <span>{d.name}</span>
                            {selected && <Check className="w-3 h-3" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-[11px] text-rose-300 font-medium flex items-center gap-1">
                    <Ban className="w-3 h-3" />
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
                          className={`px-3 py-1.5 rounded-xl text-xs border flex items-center gap-1.5 transition-colors ${
                            denied
                              ? 'bg-rose-500/20 border-rose-500 text-rose-200 font-bold'
                              : 'bg-[#262626] border-[#404040] text-gray-300 hover:border-rose-500/50'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${(DEPT_COLORS[d.color] || DEPT_COLORS.blue).dot}`}
                          />
                          <span>{d.name}</span>
                          {denied && <Ban className="w-3 h-3 text-rose-400" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* User-Level Controls */}
          <div className="bg-[#1F1F1F] border border-[#363636] rounded-xl p-4 space-y-4">
            <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
              <Users className="w-4 h-4 text-blue-400" />
              <span>التحكم على مستوى المستخدمين (من يرى ومن لا يرى)</span>
            </h4>

            {nonAdminUsers.length === 0 ? (
              <p className="text-xs text-gray-500">
                لا يوجد مستخدمون غير المدير حالياً. أضف مستخدمين من "بورد المستخدمين" لتخصيص صلاحياتهم.
              </p>
            ) : (
              <>
                {visibilityMode === 'restricted' && (
                  <div className="space-y-2">
                    <div className="text-[11px] text-emerald-300 font-medium">مستخدمون مسموح لهم بالرؤية:</div>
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
                            className={`px-3 py-1.5 rounded-xl text-xs border flex items-center gap-1.5 transition-colors ${
                              selected
                                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200 font-bold'
                                : 'bg-[#262626] border-[#404040] text-gray-300 hover:border-gray-500'
                            }`}
                          >
                            <span>{u.displayName}</span>
                            {selected && <Check className="w-3 h-3" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-[11px] text-rose-300 font-medium flex items-center gap-1">
                    <Ban className="w-3 h-3" />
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
                          className={`px-3 py-1.5 rounded-xl text-xs border flex items-center gap-1.5 transition-colors ${
                            denied
                              ? 'bg-rose-500/20 border-rose-500 text-rose-200 font-bold'
                              : 'bg-[#262626] border-[#404040] text-gray-300 hover:border-rose-500/50'
                          }`}
                        >
                          <span>{u.displayName}</span>
                          {denied && <Ban className="w-3 h-3 text-rose-400" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Live Visibility Preview */}
          <div className="bg-[#1C1C1C] border border-[#343434] rounded-xl p-3.5 text-xs space-y-1.5">
            <div className="font-bold text-gray-200 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-blue-400" />
              <span>ملخص من يستطيع الرؤية الآن:</span>
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">
              مدير النظام دائماً يرى الكل
              {nonAdminUsers.length > 0 && (
                <>
                  {' '}
                  · بالإضافة إلى{' '}
                  <span className="text-blue-300 font-bold">{previewVisibleUsers.length}</span> من أصل{' '}
                  {nonAdminUsers.length} مستخدم نشط
                  {previewVisibleUsers.length > 0 &&
                    `: (${previewVisibleUsers.map((u) => u.displayName).join('، ')})`}
                </>
              )}
            </p>
            <label className="flex items-center gap-2 pt-1.5 text-[11px] text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyAllowed}
                onChange={(e) => setNotifyAllowed(e.target.checked)}
                className="accent-blue-500 rounded"
              />
              <span>إرسال تنبيه للمستخدمين المسموح لهم بتحديث صلاحية الوصول</span>
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[#343434] flex items-center justify-end gap-2.5 bg-[#222222]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#444444] text-xs text-gray-300 hover:bg-[#333333] transition-colors"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draftVis, targetType === 'column' ? colDeptId || undefined : undefined, notifyAllowed);
              onClose();
            }}
            className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors flex items-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>حفظ وتطبيق الصلاحيات</span>
          </button>
        </div>
      </div>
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
}

export function UsersManagementPage({
  currentAdminUid,
  departments,
  users,
  invites,
  boards,
  onSyncVisibility,
  onBack,
}: UsersManagementPageProps) {
  const [tab, setTab] = useState<'users' | 'departments'>('users');

  // Add User state
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('member');
  const [newUserDepts, setNewUserDepts] = useState<string[]>([]);
  const [newUserPerms, setNewUserPerms] = useState<UserPermissions>(DEFAULT_ROLE_PERMISSIONS.member);
  const [newUserBoardAccess, setNewUserBoardAccess] = useState<Record<string, BoardAccessType>>({});
  const [creatingUser, setCreatingUser] = useState(false);
  const [userFeedback, setUserFeedback] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Edit User state
  const [editingUser, setEditingUser] = useState<ManagedUserRecord | null>(null);
  const [editingBoardAccess, setEditingBoardAccess] = useState<Record<string, BoardAccessType>>({});
  const [savingUser, setSavingUser] = useState(false);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  // Search filter state
  const [userSearchQuery, setUserSearchQuery] = useState('');

  // Purge boards state
  const [showPurgeConfirm, setShowPurgeConfirm] = useState(false);
  const [purgingBoards, setPurgingBoards] = useState(false);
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
          departmentIds: newUserDepts,
          permissions: newUserPerms,
          boardAccess: newUserBoardAccess,
          active: true,
          createdAt: new Date().toISOString(),
        };
        await onSyncVisibility([...users, createdRecord], boards);
        setUserFeedback({
          kind: 'ok',
          text: `تم إضافة المستخدم "${createdRecord.displayName}" وتعيين صلاحيات البوردات بنجاح.`,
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

  const [purgeMode, setPurgeMode] = useState<'all' | 'exceptClients'>('exceptClients');

  const handlePurgeBoards = async () => {
    setPurgingBoards(true);
    setPurgeFeedback(null);
    try {
      if (purgeMode === 'all') {
        const deletedBoardIds = await purgeAllWorkspaceBoards(users);
        const remainingBoards = boards.filter((b) => !deletedBoardIds.includes(b.id));
        await onSyncVisibility(users, remainingBoards);
        setPurgeFeedback({
          kind: 'ok',
          text: 'تم بنجاح حذف كافة البوردات والكروت من الفايربيز وتهيئة مساحة عمل نظيفة تماماً.',
        });
      } else {
        const deletedBoardIds = await purgeAllBoardsExceptClients(users);
        const remainingBoards = boards.filter((b) => !deletedBoardIds.includes(b.id));
        await onSyncVisibility(users, remainingBoards);
        setPurgeFeedback({
          kind: 'ok',
          text: 'تم بنجاح إلغاء وحذف كافة البوردات الأخرى من الفايربيز مع الإبقاء على بورد العملاء فقط.',
        });
      }
      setShowPurgeConfirm(false);
    } catch (err) {
      setPurgeFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'حدث خطأ أثناء حذف البوردات',
      });
    } finally {
      setPurgingBoards(false);
    }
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

  const filteredUsersList = users.filter((u) => {
    const q = userSearchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q)
    );
  });

  const unassignedUsers = filteredUsersList.filter((u) => u.departmentIds.length === 0);

  const renderUserCard = (u: ManagedUserRecord, keyPrefix: string) => {
    const isSelf = u.uid === currentAdminUid;
    const roleMeta = ROLE_LABELS[u.role];
    const userAccessMap = u.boardAccess || {};
    const grantedBoards = boards.filter((b) => userAccessMap[b.id]);

    return (
      <div
        key={`${keyPrefix}-${u.uid}`}
        className="bg-[#262626] border border-[#3E3E3E] rounded-2xl p-4 space-y-3 hover:border-[#525252] transition-colors"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-bold text-white flex items-center gap-1.5 truncate">
              <span className="truncate">{u.displayName}</span>
              {isSelf && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  أنت (المدير)
                </span>
              )}
            </div>
            <div className="text-xs text-gray-400 truncate" dir="ltr">
              {u.email}
            </div>
          </div>

          <span className={`text-[10px] px-2.5 py-0.5 rounded-full border flex-shrink-0 font-medium ${roleMeta.className}`}>
            {roleMeta.label}
          </span>
        </div>

        {/* Permissions & Status Summary */}
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          <span
            className={`px-2 py-0.5 rounded-md border font-semibold ${
              u.active
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
            }`}
          >
            {u.active ? 'نشط' : 'موقوف'}
          </span>
          {u.permissions.canCreateCards && (
            <span className="px-1.5 py-0.5 rounded bg-[#1C1C1C] border border-[#383838] text-gray-300">
              إنشاء كروت
            </span>
          )}
          {u.permissions.canEditCards && (
            <span className="px-1.5 py-0.5 rounded bg-[#1C1C1C] border border-[#383838] text-gray-300">
              تعديل
            </span>
          )}
          {u.permissions.canMoveCards && (
            <span className="px-1.5 py-0.5 rounded bg-[#1C1C1C] border border-[#383838] text-gray-300">
              سحب ونقل
            </span>
          )}
          {u.permissions.canDeleteCards && (
            <span className="px-1.5 py-0.5 rounded bg-[#1C1C1C] border border-[#383838] text-gray-300">
              حذف
            </span>
          )}
        </div>

        {/* Assigned Departments */}
        {u.departmentIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] text-gray-400 font-semibold ml-1">الأقسام:</span>
            {u.departmentIds.map((dId) => {
              const dept = departments.find((d) => d.id === dId);
              if (!dept) return null;
              const colMeta = DEPT_COLORS[dept.color] || DEPT_COLORS.blue;
              return (
                <span key={dId} className={`text-[10px] px-2 py-0.5 rounded-md border ${colMeta.badge}`}>
                  {dept.name}
                </span>
              );
            })}
          </div>
        )}

        {/* Granted Boards Access Summary */}
        <div className="pt-2 border-t border-[#333333] space-y-1">
          <div className="text-[11px] font-bold text-gray-300 flex items-center justify-between">
            <span className="flex items-center gap-1">
              <FolderKanban className="w-3.5 h-3.5 text-blue-400" />
              <span>البوردات المصرح بدخولها:</span>
            </span>
            {u.role === 'admin' ? (
              <span className="text-[10px] text-amber-300 font-bold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                وصول كامل (مدير نظام)
              </span>
            ) : (
              <span className="text-[10px] text-gray-400 font-mono">
                {grantedBoards.length} بورد
              </span>
            )}
          </div>

          {u.role !== 'admin' && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {grantedBoards.length === 0 ? (
                <span className="text-[10px] text-gray-500 italic">
                  لم يتم تحديد بوردات مخصصة (يعتمد على الأقسام)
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
                      <span className="text-[9px] opacity-80">({isEdit ? 'تعديل' : 'مشاهدة فقط'})</span>
                    </span>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="pt-2 border-t border-[#333333] flex items-center justify-between gap-2">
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
            className="text-xs text-blue-300 hover:text-blue-200 flex items-center gap-1 font-semibold"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>تعديل الصلاحيات والبوردات</span>
          </button>

          {!isSelf && (
            confirmDeleteUid === u.uid ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handleDeleteUser(u.uid)}
                  className="text-xs px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold"
                >
                  تأكيد الحذف
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteUid(null)}
                  className="text-xs px-2 py-1 rounded-lg bg-[#3A3A3A] text-gray-300"
                >
                  إلغاء
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteUid(u.uid)}
                className="p-1.5 rounded-lg hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 transition-colors"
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
    <div className="min-h-screen bg-[#181818] text-white flex flex-col font-sans">
      {/* Top Header Navigation (Desktop/Tablet only - Mobile uses bottom icon bar) */}
      <header className="hidden md:block sticky top-0 z-30 bg-[#202020]/95 backdrop-blur-md border-b border-[#333333] px-4 sm:px-8 py-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onBack?.()}
              className="px-3.5 py-2 rounded-xl bg-[#2A2A2A] hover:bg-[#353535] border border-[#404040] text-gray-200 hover:text-white text-xs font-bold flex items-center gap-2 transition-colors"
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
                <h1 className="text-base sm:text-lg font-bold">إدارة المستخدمين وصلاحيات البوردات</h1>
                <p className="text-[11px] text-gray-400">
                  صفحة مخصصة للمدير لاختيار البوردات المسموحة لكل مستخدم (تعديل أو مشاهدة فقط) وإدارة الأقسام
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Purge boards button */}
            <button
              type="button"
              onClick={() => {
                setPurgeMode('exceptClients');
                setShowPurgeConfirm(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-rose-950/40 hover:bg-rose-900/60 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-1.5 transition-colors"
              title="حذف كافة البوردات ما عدا لوحة العملاء (للمدير والسيلز فقط)"
            >
              <Trash2 className="w-4 h-4 text-rose-400" />
              <span>حذف كل اللوحات ما عدا العملاء</span>
            </button>

            {/* Tab switchers */}
            <div className="flex items-center bg-[#282828] p-1 rounded-xl border border-[#3E3E3E]">
              <button
                type="button"
                onClick={() => setTab('users')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  tab === 'users'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-300 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>المستخدمون ({users.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('departments')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  tab === 'departments'
                    ? 'bg-purple-600 text-white shadow-sm'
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
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-8 pb-24 md:pb-8 space-y-6">
        {/* Mobile Controls (No top header on mobile) */}
        <div className="md:hidden space-y-2.5">
          <div className="flex items-center bg-[#242424] p-1 rounded-xl border border-[#383838]">
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'users'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-gray-300 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>المستخدمون ({users.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('departments')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'departments'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-gray-300 hover:text-white'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>الأقسام ({departments.length})</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setPurgeMode('exceptClients');
              setShowPurgeConfirm(true);
            }}
            className="w-full py-2 px-3 rounded-xl bg-rose-950/40 hover:bg-rose-900/60 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
          >
            <Trash2 className="w-4 h-4 text-rose-400" />
            <span>حذف كل اللوحات ما عدا العملاء</span>
          </button>
        </div>
        {purgeFeedback && (
          <div
            className={`p-4 rounded-2xl text-xs border flex items-center justify-between gap-3 ${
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
            {/* Stats & Action Toolbar */}
            <div className="bg-[#202020] border border-[#333333] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs">
                <span className="px-3 py-1.5 rounded-xl bg-[#282828] border border-[#3E3E3E] text-gray-300">
                  المستخدمون المسجلون: <strong className="text-white text-sm">{users.length}</strong>
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-[#282828] border border-[#3E3E3E] text-gray-300">
                  البوردات المتاحة: <strong className="text-blue-400 text-sm">{boards.length}</strong>
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-[#282828] border border-[#3E3E3E] text-gray-300">
                  الأقسام: <strong className="text-purple-300 text-sm">{departments.length}</strong>
                </span>
                {invites.length > 0 && (
                  <span className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300">
                    دعوات بانتظار الدخول: <strong>{invites.length}</strong>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowAddUser(!showAddUser);
                  setUserFeedback(null);
                }}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-2 transition-colors shadow-lg shadow-blue-600/20"
              >
                <UserPlus className="w-4 h-4" />
                <span>{showAddUser ? 'إغلاق نموذج الإضافة' : 'إضافة مستخدم جديد وتحديد بورداته'}</span>
              </button>
            </div>

            {userFeedback && (
              <div
                className={`p-3.5 rounded-xl text-xs border ${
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

            {/* Add User Form */}
            <AnimatePresence initial={false}>
              {showAddUser && (
                <motion.form
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  onSubmit={handleCreateUser}
                  className="overflow-hidden"
                >
                  <div className="bg-[#202020] border-2 border-blue-500/40 rounded-2xl p-5 sm:p-6 space-y-5">
                    <div className="flex items-center justify-between pb-3 border-b border-[#333333]">
                      <h3 className="text-sm sm:text-base font-bold text-blue-300 flex items-center gap-2">
                        <UserPlus className="w-5 h-5" />
                        <span>إضافة مستخدم جديد مع تحديد صلاحيات الدخول للبوردات المضافة</span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowAddUser(false)}
                        className="p-1 hover:bg-[#303030] rounded-lg text-gray-400"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-gray-300 mb-1.5">الاسم الكامل</label>
                        <input
                          value={newUserName}
                          onChange={(e) => setNewUserName(e.target.value)}
                          placeholder="مثال: يوسف أحمد"
                          className="w-full p-2.5 bg-[#161616] border border-[#3E3E3E] rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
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
                          className="w-full p-2.5 bg-[#161616] border border-[#3E3E3E] rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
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
                          className="w-full p-2.5 bg-[#161616] border border-[#3E3E3E] rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-300 mb-1.5">الدور الوظيفي</label>
                        <SmoothDropdown
                          size="sm"
                          value={newUserRole}
                          onChange={(val) => handleRoleSelectForNew(val as UserRole)}
                          options={[
                            { value: 'member', label: 'عضو', dotClassName: 'bg-blue-400' },
                            { value: 'manager', label: 'مشرف قسم', dotClassName: 'bg-purple-400' },
                            { value: 'viewer', label: 'مشاهد فقط', dotClassName: 'bg-gray-400' },
                            { value: 'admin', label: 'مدير نظام', dotClassName: 'bg-amber-400' },
                          ]}
                        />
                      </div>
                    </div>

                    {/* Department Selection */}
                    <div className="space-y-2">
                      <label className="block text-xs text-gray-300 font-bold">
                        الأقسام التابع لها المستخدم:
                      </label>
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
                              className={`px-3 py-1.5 rounded-xl text-xs border flex items-center gap-1.5 transition-colors ${
                                checked
                                  ? 'bg-purple-500/25 border-purple-500 text-purple-200 font-bold'
                                  : 'bg-[#181818] border-[#3E3E3E] text-gray-300 hover:border-gray-500'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${(DEPT_COLORS[d.color] || DEPT_COLORS.blue).dot}`}
                              />
                              <span>{d.name}</span>
                              {checked && <Check className="w-3.5 h-3.5" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Board Access Permissions Selector */}
                    <div className="space-y-2.5 bg-[#181818] border border-[#333333] rounded-2xl p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <label className="block text-xs text-blue-300 font-bold flex items-center gap-1.5">
                            <FolderKanban className="w-4 h-4 text-blue-400" />
                            <span>تحديد البوردات المصرح بالدخول إليها ومستوى الصلاحية (تعديل / مشاهدة فقط):</span>
                          </label>
                          <p className="text-[11px] text-gray-400">
                            اختر بورد أو أكثر يسمح بهذا العضو بالدخول إليها وحدد صلاحية التعديل أو المشاهدة فقط لكل بورد.
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                        {boards.map((b) => {
                          const isAllowed = Boolean(newUserBoardAccess[b.id]);
                          const currentMode = newUserBoardAccess[b.id] || 'edit';
                          const isClients = b.id === FIXED_CLIENTS_BOARD_ID || b.boardKind === 'clients';

                          return (
                            <div
                              key={b.id}
                              className={`p-3.5 rounded-xl border transition-all ${
                                isAllowed
                                  ? 'bg-[#222222] border-blue-500/60 shadow-sm'
                                  : 'bg-[#1C1C1C] border-[#363636] opacity-75'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={isAllowed}
                                    onChange={() => toggleNewUserBoard(b.id)}
                                    className="w-4 h-4 accent-blue-500 rounded cursor-pointer"
                                  />
                                  <span className="text-xs font-bold text-white">{b.title}</span>
                                  {isClients && (
                                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                      خاص بالعملاء (مدير / سيلز)
                                    </span>
                                  )}
                                </label>

                                {isAllowed && (
                                  <div className="flex items-center bg-[#141414] border border-[#404040] rounded-lg p-0.5">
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
                                      مشاهدة فقط
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t border-[#333333]">
                      <button
                        type="button"
                        onClick={() => setShowAddUser(false)}
                        className="px-4 py-2 rounded-xl border border-[#404040] text-xs text-gray-300 hover:bg-[#2A2A2A]"
                      >
                        إلغاء
                      </button>
                      <button
                        type="submit"
                        disabled={creatingUser}
                        className="px-6 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-50 transition-colors"
                      >
                        {creatingUser ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                        <span>إنشاء المستخدم وحفظ صلاحيات البوردات</span>
                      </button>
                    </div>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Kanban Columns of Users by Department */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-gray-200 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-400" />
                  <span>قائمة المستخدمين وصلاحيات البوردات حسب الأقسام:</span>
                </h3>
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={userSearchQuery}
                    onChange={(e) => setUserSearchQuery(e.target.value)}
                    placeholder="ابحث بالاسم أو البريد..."
                    className="w-full pr-8 pl-3 py-2 bg-[#202020] border border-[#3E3E3E] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
                {departments.map((dept) => {
                  const deptUsers = filteredUsersList.filter((u) => u.departmentIds.includes(dept.id));
                  const colTheme = DEPT_COLORS[dept.color] || DEPT_COLORS.blue;
                  return (
                    <div
                      key={dept.id}
                      className={`bg-[#202020] border border-[#333333] border-t-4 ${colTheme.border} rounded-2xl p-4 space-y-3`}
                    >
                      <div className="flex items-center justify-between pb-2 border-b border-[#2E2E2E]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2.5 h-2.5 rounded-full ${colTheme.dot} shrink-0`} />
                          <h4 className="text-sm font-bold text-white truncate">{dept.name}</h4>
                        </div>
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#181818] border border-[#3E3E3E] font-mono text-gray-300">
                          {deptUsers.length}
                        </span>
                      </div>

                      <div className="space-y-3">
                        {deptUsers.length === 0 ? (
                          <div className="text-center py-6 text-xs text-gray-500 border border-dashed border-[#343434] rounded-xl">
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
                <div className="bg-[#202020] border border-[#333333] border-t-4 border-t-gray-500 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-[#2E2E2E]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-gray-400 shrink-0" />
                      <h4 className="text-sm font-bold text-white truncate">عام / بدون قسم محدد</h4>
                    </div>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#181818] border border-[#3E3E3E] font-mono text-gray-300">
                      {unassignedUsers.length}
                    </span>
                  </div>
                  <div className="space-y-3">
                    {unassignedUsers.length === 0 ? (
                      <div className="text-center py-6 text-xs text-gray-500 border border-dashed border-[#343434] rounded-xl">
                        كل المستخدمين مخصصون لأقسام
                      </div>
                    ) : (
                      unassignedUsers.map((u) => renderUserCard(u, 'unassigned'))
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Pending Invites */}
            {invites.length > 0 && (
              <div className="bg-[#202020] border border-[#333333] rounded-2xl p-4 sm:p-5 space-y-3">
                <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Mail className="w-4 h-4" />
                  <span>دعوات معلقة بانتظار تسجيل دخول العضو</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {invites.map((inv) => (
                    <div
                      key={inv.id}
                      className="bg-[#262626] border border-[#3C3C3C] rounded-xl p-3 flex items-center justify-between gap-2"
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
              className="bg-[#202020] border border-[#333333] rounded-2xl p-5 space-y-4"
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
                  className="p-2.5 bg-[#141414] border border-[#3E3E3E] rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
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
                  className="p-2.5 bg-[#141414] border border-[#3E3E3E] rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingDept || !newDeptName.trim()}
                  className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 transition-colors"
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
                    className={`bg-[#202020] border border-[#333333] border-t-4 ${colTheme.border} rounded-2xl p-4 space-y-3`}
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <input
                          value={editDeptName}
                          onChange={(e) => setEditDeptName(e.target.value)}
                          className="w-full p-2 bg-[#141414] border border-purple-500 rounded-lg text-xs text-white"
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
                            className="px-3 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-bold"
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingDeptId(null)}
                            className="px-3 py-1.5 rounded-lg bg-[#333333] text-gray-300 text-xs"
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
                          <span className="text-xs text-gray-400 font-mono">{memberCount} أعضاء</span>
                        </div>
                        {d.description && (
                          <p className="text-xs text-gray-400 leading-relaxed">{d.description}</p>
                        )}
                        <div className="pt-2 border-t border-[#303030] flex items-center justify-end gap-2">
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

      {/* Edit User Modal Dialog */}
      {editingUser && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[70] p-4"
          onClick={() => setEditingUser(null)}
        >
          <div
            className="bg-[#222222] border border-[#444444] rounded-2xl w-[600px] max-w-[95vw] max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#363636]">
              <div>
                <h3 className="text-base font-bold">تعديل المستخدم: {editingUser.displayName}</h3>
                <p className="text-xs text-gray-400">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 text-gray-400 hover:text-white rounded-lg hover:bg-[#333333]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-gray-300 font-semibold mb-1">الاسم</label>
                <input
                  value={editingUser.displayName}
                  onChange={(e) => setEditingUser({ ...editingUser, displayName: e.target.value })}
                  className="w-full p-2.5 bg-[#161616] border border-[#3E3E3E] rounded-xl text-white text-xs focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">الدور الوظيفي</label>
                  <SmoothDropdown
                    size="sm"
                    value={editingUser.role}
                    disabled={editingUser.uid === currentAdminUid}
                    onChange={(val) => {
                      const nextRole = val as UserRole;
                      setEditingUser({
                        ...editingUser,
                        role: nextRole,
                        permissions: { ...DEFAULT_ROLE_PERMISSIONS[nextRole] },
                      });
                    }}
                    options={[
                      { value: 'member', label: 'عضو', dotClassName: 'bg-blue-400' },
                      { value: 'manager', label: 'مشرف قسم', dotClassName: 'bg-purple-400' },
                      { value: 'viewer', label: 'مشاهد فقط', dotClassName: 'bg-gray-400' },
                      { value: 'admin', label: 'مدير نظام', dotClassName: 'bg-amber-400' },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">حالة الحساب</label>
                  <button
                    type="button"
                    disabled={editingUser.uid === currentAdminUid}
                    onClick={() => setEditingUser({ ...editingUser, active: !editingUser.active })}
                    className={`w-full p-2.5 rounded-xl border font-bold text-xs ${
                      editingUser.active
                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                        : 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                    } disabled:opacity-50`}
                  >
                    {editingUser.active ? 'نشط ومفعّل' : 'موقوف مؤقتاً'}
                  </button>
                </div>
              </div>

              {/* Granular Card Permissions */}
              {editingUser.role !== 'admin' && (
                <div className="bg-[#181818] border border-[#383838] rounded-xl p-3 space-y-2">
                  <label className="block text-gray-200 font-bold text-xs">الصلاحيات التفصيلية للمهام:</label>
                  <div className="grid grid-cols-2 gap-2">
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
                          className={`px-2.5 py-2 rounded-lg border text-[11px] font-medium flex items-center justify-between transition-colors ${
                            active
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                              : 'bg-[#141414] border-[#333333] text-gray-400'
                          }`}
                        >
                          <span>{perm.label}</span>
                          {active && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Department assignment */}
              <div>
                <label className="block text-gray-300 font-bold mb-1.5">الأقسام المحددة:</label>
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
                        className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 text-xs ${
                          selected
                            ? 'bg-purple-500/25 border-purple-500 text-purple-200 font-bold'
                            : 'bg-[#181818] border-[#3E3E3E] text-gray-400'
                        }`}
                      >
                        <span>{d.name}</span>
                        {selected && <Check className="w-3.5 h-3.5" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Board Access Permissions Selector */}
              <div className="space-y-2 bg-[#181818] border border-[#383838] rounded-xl p-3.5">
                <label className="block text-blue-300 font-bold text-xs flex items-center gap-1.5">
                  <FolderKanban className="w-4 h-4 text-blue-400" />
                  <span>تحديد البوردات المسموحة لهذا المستخدم وصلاحيته:</span>
                </label>
                <p className="text-[11px] text-gray-400">
                  حدد البوردات التي يحق لهذا المستخدم الوصول إليها، واختر هل صلاحيته &quot;تعديل&quot; أم &quot;مشاهدة فقط&quot;.
                </p>

                <div className="space-y-2 pt-1 max-h-48 overflow-y-auto pr-1">
                  {boards.map((b) => {
                    const isAllowed = Boolean(editingBoardAccess[b.id]);
                    const currentMode = editingBoardAccess[b.id] || 'edit';
                    const isClients = b.id === FIXED_CLIENTS_BOARD_ID || b.boardKind === 'clients';

                    return (
                      <div
                        key={b.id}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                          isAllowed
                            ? 'bg-[#222222] border-blue-500/50'
                            : 'bg-[#161616] border-[#343434] opacity-70'
                        }`}
                      >
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isAllowed}
                            onChange={() => toggleEditUserBoard(b.id)}
                            className="w-4 h-4 accent-blue-500 rounded cursor-pointer"
                          />
                          <span className="text-xs font-bold text-white">{b.title}</span>
                          {isClients && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                              العملاء
                            </span>
                          )}
                        </label>

                        {isAllowed && (
                          <div className="flex items-center bg-[#141414] border border-[#3E3E3E] rounded-lg p-0.5">
                            <button
                              type="button"
                              onClick={() => setEditUserBoardMode(b.id, 'edit')}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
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
                              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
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
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#363636]">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 rounded-xl border border-[#444444] text-xs text-gray-300 hover:bg-[#2A2A2A]"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={savingUser}
                onClick={() => void handleSaveEditUser()}
                className="px-6 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold disabled:opacity-50"
              >
                {savingUser ? 'جاري الحفظ...' : 'حفظ التعديلات'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Purging Boards */}
      {showPurgeConfirm && (
        <div
          className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center z-[80] p-4"
          onClick={() => !purgingBoards && setShowPurgeConfirm(false)}
        >
          <div
            className="bg-[#222222] border-2 border-rose-500/60 rounded-2xl w-[480px] max-w-[95vw] p-6 space-y-4 text-white text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <h3 className="text-base sm:text-lg font-bold text-white">
              {purgeMode === 'all'
                ? 'تأكيد حذف كافة البوردات والبدء على نضافة'
                : 'تأكيد حذف البوردات والإبقاء على بورد العملاء فقط'}
            </h3>

            {/* Mode selection buttons */}
            <div className="grid grid-cols-2 gap-2 bg-[#1A1A1A] p-1.5 rounded-xl border border-[#383838]">
              <button
                type="button"
                onClick={() => setPurgeMode('all')}
                className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-colors ${
                  purgeMode === 'all'
                    ? 'bg-rose-600 text-white shadow'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                حذف كل البوردات (البدء على نضافة)
              </button>
              <button
                type="button"
                onClick={() => setPurgeMode('exceptClients')}
                className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-colors ${
                  purgeMode === 'exceptClients'
                    ? 'bg-rose-600 text-white shadow'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                الإبقاء على بورد العملاء
              </button>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed text-right bg-[#1A1A1A] p-3 rounded-xl border border-[#383838]">
              {purgeMode === 'all' ? (
                <>
                  بناءً على طلبك، سيتم حذف <strong>كافة البوردات والقوائم والمهام</strong> والكروت من الفايربيز نهائياً وتصفير مساحة العمل للبدء على نضافة من الصفر تماماً.
                </>
              ) : (
                <>
                  سيتم حذف كل البوردات الأخرى وكافة كروتها من الفايربيز نهائياً ما عدا بورد العملاء الثابت، وسيقتصر ظهور بورد العملاء على المدير وفريق المبيعات.
                </>
              )}
              <br />
              <strong className="text-rose-400">هذا الإجراء نهائي ولا يمكن التراجع عنه.</strong>
            </p>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={purgingBoards}
                onClick={() => void handlePurgeBoards()}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                {purgingBoards ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                <span>نعم، نفّذ الحذف الآن</span>
              </button>
              <button
                type="button"
                disabled={purgingBoards}
                onClick={() => setShowPurgeConfirm(false)}
                className="px-5 py-2.5 rounded-xl border border-[#444444] text-xs text-gray-300 hover:bg-[#2A2A2A]"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Keep UsersBoardModal wrapper for backwards compatibility
export function UsersBoardModal(props: UsersManagementPageProps & { isOpen?: boolean; onClose?: () => void }) {
  if (props.isOpen === false) return null;
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#181818]">
      <UsersManagementPage
        {...props}
        onBack={props.onBack || props.onClose || (() => {})}
      />
    </div>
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
