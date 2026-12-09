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
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  DEFAULT_ROLE_PERMISSIONS,
  EMPTY_VISIBILITY,
  canUserSeeCard,
  canUserSeeBoard,
  canUserSeeColumn,
  signInWithEmailPassword,
  signInWithGoogle,
  autoSetupAdminWithGoogle,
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
      text: 'مزود تسجيل الدخول بالبريد وكلمة المرور (Email/Password) غير مفعّل حالياً في Firebase Console. يمكنك تفعيله من إعدادات Authentication أو استخدام الدخول التلقائي السريع عبر Google أدناه.',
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
  if (code === 'auth/popup-closed-by-user') {
    return { isOperationNotAllowed: false, text: 'تم إغلاق نافذة Google قبل إتمام تسجيل الدخول.' };
  }
  if (code === 'auth/popup-blocked') {
    return {
      isOperationNotAllowed: false,
      text: 'تم حظر نافذة تسجيل الدخول المنبثقة بواسطة المتصفح. يرجى السماح بالنوافذ المنبثقة لهذا الموقع ثم المحاولة مرة أخرى.',
    };
  }
  if (code === 'auth/cancelled-popup-request') {
    return {
      isOperationNotAllowed: false,
      text: 'تم إلغاء طلب تسجيل الدخول السابق. يرجى المحاولة مرة أخرى.',
    };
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
  if (msg.includes('Pending promise was never set')) {
    return {
      isOperationNotAllowed: false,
      text: 'تعذر إكمال نافذة تسجيل الدخول عبر Google. يرجى التأكد من السماح بالنوافذ المنبثقة والمحاولة مرة أخرى.',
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
      const res = await autoSetupAdminWithEmailPassword(adminEmail, adminPassword, adminName);
      if (res.needsVerification) {
        setInfoNotice(
          'تم إنشاء حساب المدير وإرسال رابط التحقق لبريدك. فعّل الرابط ثم حدّث الصفحة، أو اضغط زر Google بالأسفل للدخول كمدير فوراً.'
        );
      }
      onSessionUpdated?.();
    } catch (err) {
      setErrorInfo(formatAuthErrorArabic(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async (isAdminFlow: boolean) => {
    setErrorInfo(null);
    setInfoNotice(null);
    setLoading(true);
    try {
      if (isAdminFlow) {
        await autoSetupAdminWithGoogle();
      } else {
        await signInWithGoogle();
      }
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
            <span>دخول المدير التلقائي</span>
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
            <>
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
                  <span>تسجيل الدخول</span>
                </button>
              </form>

              <div className="relative py-1 flex items-center">
                <div className="flex-1 border-t border-[#3A3A3A]" />
                <span className="px-3 text-[11px] text-gray-500">أو عبر حساب Google</span>
                <div className="flex-1 border-t border-[#3A3A3A]" />
              </div>

              <button
                type="button"
                onClick={() => handleGoogleLogin(false)}
                disabled={loading}
                className="w-full py-2.5 bg-[#303030] hover:bg-[#3A3A3A] border border-[#464646] text-white rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4 text-blue-400" />
                <span>الدخول بحساب Gmail (Google)</span>
              </button>
            </>
          ) : (
            <>
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-amber-300">
                  <Shield className="w-4 h-4" />
                  <span>تهيئة حساب المدير التلقائي</span>
                </div>
                <p className="text-[11px] text-amber-200/85 leading-relaxed">
                  عند تسجيل الدخول ببريد المدير المعتمد (
                  <span className="font-mono text-white" dir="ltr">
                    {BOOTSTRAP_ADMIN_EMAIL}
                  </span>
                  )، يقوم النظام بإنشاء حساب المدير وتجهيز الأقسام الافتراضية تلقائياً وفتح لوحة التحكم الكاملة لك.
                </p>
              </div>

              {/* 1-Click Google Admin Button (Immediate, works even before Email/Password toggle) */}
              <button
                type="button"
                onClick={() => handleGoogleLogin(true)}
                disabled={loading}
                className="w-full py-3 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
                <span>فتح حساب المدير تلقائياً (Google)</span>
              </button>

              <div className="relative py-1 flex items-center">
                <div className="flex-1 border-t border-[#3A3A3A]" />
                <span className="px-3 text-[11px] text-gray-500">أو بالبريد وكلمة المرور</span>
                <div className="flex-1 border-t border-[#3A3A3A]" />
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
                  <label className="block text-xs font-medium text-gray-300 mb-1">بريد المدير</label>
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
                  className="w-full py-2.5 bg-[#303030] hover:bg-[#3A3A3A] border border-amber-500/40 text-amber-200 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <KeyRound className="w-4 h-4 text-amber-400" />
                  <span>إنشاء / دخول المدير بالبريد والباسوورد</span>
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
                        <select
                          value={selectedDeptId}
                          onChange={(e) => setSelectedDeptId(e.target.value)}
                          className="w-full p-2 bg-[#1A1A1A] border border-[#444444] rounded-xl text-xs text-white"
                        >
                          <option value="">اختر القسم...</option>
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      )}

                      {targetScope === 'user' && (
                        <select
                          value={selectedUserId}
                          onChange={(e) => setSelectedUserId(e.target.value)}
                          className="w-full p-2 bg-[#1A1A1A] border border-[#444444] rounded-xl text-xs text-white"
                        >
                          <option value="">اختر المستخدم...</option>
                          {users.map((u) => (
                            <option key={u.uid} value={u.uid}>
                              {u.displayName} ({u.email})
                            </option>
                          ))}
                        </select>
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
    if (targetType === 'board') return canUserSeeBoard(u, draftVis);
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
      draftVis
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
              <select
                value={colDeptId}
                onChange={(e) => setColDeptId(e.target.value)}
                className="w-full p-2.5 bg-[#161616] border border-[#444444] rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
              >
                <option value="">عام (بدون تقييد بقسم واحد)</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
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
// 4. USERS BOARD & DEPARTMENTS MANAGEMENT MODAL (ADMIN ONLY)
// ==========================================
export function UsersBoardModal({
  isOpen,
  currentAdminUid,
  departments,
  users,
  invites,
  boards,
  onSyncVisibility,
  onClose,
}: {
  isOpen: boolean;
  currentAdminUid: string;
  departments: DepartmentRecord[];
  users: ManagedUserRecord[];
  invites: UserInviteRecord[];
  boards: FirestoreBoardRecord[];
  onSyncVisibility: (nextUsers: ManagedUserRecord[], targetBoards?: FirestoreBoardRecord[]) => Promise<void>;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'users' | 'departments'>('users');

  // Add User state
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('member');
  const [newUserDepts, setNewUserDepts] = useState<string[]>([]);
  const [newUserPerms, setNewUserPerms] = useState<UserPermissions>(DEFAULT_ROLE_PERMISSIONS.member);
  const [creatingUser, setCreatingUser] = useState(false);
  const [userFeedback, setUserFeedback] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Edit User state
  const [editingUser, setEditingUser] = useState<ManagedUserRecord | null>(null);
  const [savingUser, setSavingUser] = useState(false);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  // Add/Edit Department state
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptColor, setNewDeptColor] = useState('blue');
  const [newDeptDesc, setNewDeptDesc] = useState('');
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [editDeptName, setEditDeptName] = useState('');
  const [editDeptColor, setEditDeptColor] = useState('blue');
  const [savingDept, setSavingDept] = useState(false);

  if (!isOpen) return null;

  const handleRoleSelectForNew = (r: UserRole) => {
    setNewUserRole(r);
    setNewUserPerms({ ...DEFAULT_ROLE_PERMISSIONS[r] });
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
      });

      if (result.status === 'created' && result.uid) {
        const createdRecord: ManagedUserRecord = {
          uid: result.uid,
          email: newUserEmail.trim().toLowerCase(),
          displayName: newUserName.trim() || newUserEmail.split('@')[0],
          role: newUserRole,
          departmentIds: newUserDepts,
          permissions: newUserPerms,
          active: true,
          createdAt: new Date().toISOString(),
        };
        await onSyncVisibility([...users, createdRecord], boards);
        setUserFeedback({ kind: 'ok', text: `تم إضافة المستخدم "${createdRecord.displayName}" وتحديث صلاحيات البوردات.` });
        setNewUserName('');
        setNewUserEmail('');
        setNewUserPassword('');
        setNewUserDepts([]);
        setShowAddUser(false);
      } else {
        setUserFeedback({
          kind: 'warn',
          text: result.message || 'تم حفظ الدعوة للمستخدم.',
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
          active: editingUser.active,
        },
        editingUser.email
      );
      const nextUsers = users.map((u) => (u.uid === editingUser.uid ? editingUser : u));
      await onSyncVisibility(nextUsers, boards);
      await sendNotificationInFirestore(editingUser.uid, {
        title: 'تم تحديث صلاحياتك وأقسامك',
        message: `قام المدير بتحديث بياناتك (${ROLE_LABELS[editingUser.role].label}).`,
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

  // Group users into Kanban columns by Department
  const unassignedUsers = users.filter((u) => u.departmentIds.length === 0);

  const renderUserCard = (u: ManagedUserRecord, keyPrefix: string) => {
    const isSelf = u.uid === currentAdminUid;
    const roleMeta = ROLE_LABELS[u.role];
    return (
      <div
        key={`${keyPrefix}-${u.uid}`}
        className="bg-[#2D2D2D] border border-[#424242] rounded-xl p-3 space-y-2.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-bold text-white flex items-center gap-1.5 truncate">
              <span className="truncate">{u.displayName}</span>
              {isSelf && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  أنت
                </span>
              )}
            </div>
            <div className="text-[11px] text-gray-400 truncate" dir="ltr">
              {u.email}
            </div>
          </div>

          <span className={`text-[10px] px-2 py-0.5 rounded-md border flex-shrink-0 ${roleMeta.className}`}>
            {roleMeta.label}
          </span>
        </div>

        {/* Permissions Summary */}
        <div className="flex flex-wrap gap-1 text-[10px]">
          <span
            className={`px-1.5 py-0.5 rounded border ${
              u.active
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
            }`}
          >
            {u.active ? 'نشط' : 'موقوف'}
          </span>
          {u.permissions.canCreateCards && (
            <span className="px-1.5 py-0.5 rounded bg-[#222222] border border-[#3E3E3E] text-gray-300">
              إنشاء
            </span>
          )}
          {u.permissions.canEditCards && (
            <span className="px-1.5 py-0.5 rounded bg-[#222222] border border-[#3E3E3E] text-gray-300">
              تعديل
            </span>
          )}
          {u.permissions.canMoveCards && (
            <span className="px-1.5 py-0.5 rounded bg-[#222222] border border-[#3E3E3E] text-gray-300">
              نقل
            </span>
          )}
          {u.permissions.canDeleteCards && (
            <span className="px-1.5 py-0.5 rounded bg-[#222222] border border-[#3E3E3E] text-gray-300">
              حذف
            </span>
          )}
        </div>

        {/* Assigned Departments */}
        {u.departmentIds.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {u.departmentIds.map((dId) => {
              const dept = departments.find((d) => d.id === dId);
              if (!dept) return null;
              const colMeta = DEPT_COLORS[dept.color] || DEPT_COLORS.blue;
              return (
                <span key={dId} className={`text-[10px] px-1.5 py-0.5 rounded border ${colMeta.badge}`}>
                  {dept.name}
                </span>
              );
            })}
          </div>
        )}

        {/* Actions */}
        <div className="pt-1.5 border-t border-[#3B3B3B] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setEditingUser({ ...u, permissions: { ...u.permissions }, departmentIds: [...u.departmentIds] })}
            className="text-[11px] text-blue-300 hover:text-blue-200 flex items-center gap-1"
          >
            <Edit3 className="w-3 h-3" />
            <span>تعديل الصلاحيات والأقسام</span>
          </button>

          {!isSelf && (
            confirmDeleteUid === u.uid ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handleDeleteUser(u.uid)}
                  className="text-[10px] px-2 py-0.5 rounded bg-rose-600 text-white"
                >
                  تأكيد
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteUid(null)}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-[#3A3A3A] text-gray-300"
                >
                  إلغاء
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteUid(u.uid)}
                className="p-1 rounded hover:bg-rose-500/20 text-gray-400 hover:text-rose-400"
                title="حذف المستخدم"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-[#242424] border border-[#3E3E3E] rounded-2xl w-full max-w-6xl max-h-[92vh] flex flex-col text-white overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="p-4 sm:p-5 border-b border-[#343434] flex flex-wrap items-center justify-between gap-3 bg-[#202020]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold">بورد المستخدمين وإدارة الأقسام</h2>
              <p className="text-[11px] text-gray-400">
                المدير يحدد الأقسام، يضيف المستخدمين، ويمنح الصلاحيات على مستوى كل قسم والسيستم
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                tab === 'users'
                  ? 'bg-blue-600 border-blue-500 text-white'
                  : 'bg-[#2C2C2C] border-[#404040] text-gray-300 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>بورد المستخدمين ({users.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('departments')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                tab === 'departments'
                  ? 'bg-purple-600 border-purple-500 text-white'
                  : 'bg-[#2C2C2C] border-[#404040] text-gray-300 hover:text-white'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>الأقسام ({departments.length})</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 hover:bg-[#333333] rounded-xl text-gray-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 scrollbar-thin">
          {tab === 'users' ? (
            <>
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-gray-300">
                  <span className="px-2.5 py-1 rounded-lg bg-[#2C2C2C] border border-[#3E3E3E]">
                    المستخدمون: <strong className="text-white">{users.length}</strong>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#2C2C2C] border border-[#3E3E3E]">
                    الأقسام: <strong className="text-purple-300">{departments.length}</strong>
                  </span>
                  {invites.length > 0 && (
                    <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300">
                      دعوات معلقة: <strong>{invites.length}</strong>
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowAddUser(!showAddUser);
                    setUserFeedback(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{showAddUser ? 'إغلاق نموذج الإضافة' : 'إضافة مستخدم جديد'}</span>
                </button>
              </div>

              {userFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs border ${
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
                    <div className="bg-[#1D1D1D] border border-blue-500/40 rounded-2xl p-4 sm:p-5 space-y-4">
                      <h3 className="text-sm font-bold text-blue-300 flex items-center gap-2">
                        <UserPlus className="w-4 h-4" />
                        <span>إضافة مستخدم وتحديد قسمه وصلاحياته</span>
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] text-gray-400 mb-1">الاسم</label>
                          <input
                            value={newUserName}
                            onChange={(e) => setNewUserName(e.target.value)}
                            placeholder="أحمد محمد"
                            className="w-full p-2.5 bg-[#141414] border border-[#404040] rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-gray-400 mb-1">البريد الإلكتروني (Gmail)</label>
                          <input
                            type="email"
                            value={newUserEmail}
                            onChange={(e) => setNewUserEmail(e.target.value)}
                            placeholder="user@gmail.com"
                            dir="ltr"
                            className="w-full p-2.5 bg-[#141414] border border-[#404040] rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-gray-400 mb-1">كلمة المرور</label>
                          <input
                            type="password"
                            value={newUserPassword}
                            onChange={(e) => setNewUserPassword(e.target.value)}
                            placeholder="6 أحرف فأكثر"
                            dir="ltr"
                            className="w-full p-2.5 bg-[#141414] border border-[#404040] rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-gray-400 mb-1">الدور الوظيفي</label>
                          <select
                            value={newUserRole}
                            onChange={(e) => handleRoleSelectForNew(e.target.value as UserRole)}
                            className="w-full p-2.5 bg-[#141414] border border-[#404040] rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
                          >
                            <option value="member">عضو</option>
                            <option value="manager">مشرف قسم</option>
                            <option value="viewer">مشاهد فقط</option>
                            <option value="admin">مدير نظام</option>
                          </select>
                        </div>
                      </div>

                      {/* Departments Assignment */}
                      <div className="space-y-1.5">
                        <label className="block text-[11px] text-gray-300 font-bold">
                          تحديد الأقسام التي ينتمي إليها المستخدم:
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
                                    ? 'bg-purple-500/20 border-purple-500 text-purple-200 font-bold'
                                    : 'bg-[#262626] border-[#404040] text-gray-300'
                                }`}
                              >
                                <span
                                  className={`w-2 h-2 rounded-full ${(DEPT_COLORS[d.color] || DEPT_COLORS.blue).dot}`}
                                />
                                <span>{d.name}</span>
                                {checked && <Check className="w-3 h-3" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Granular Permissions */}
                      <div className="space-y-1.5">
                        <label className="block text-[11px] text-gray-300 font-bold">صلاحيات الكروت:</label>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {(
                            [
                              { key: 'canCreateCards', label: 'إنشاء كروت' },
                              { key: 'canEditCards', label: 'تعديل كروت' },
                              { key: 'canMoveCards', label: 'نقل وسحب كروت' },
                              { key: 'canDeleteCards', label: 'حذف كروت' },
                            ] as const
                          ).map((perm) => (
                            <label
                              key={perm.key}
                              className="flex items-center gap-2 p-2.5 rounded-xl bg-[#262626] border border-[#3C3C3C] text-xs text-gray-200 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={newUserPerms[perm.key]}
                                onChange={(e) =>
                                  setNewUserPerms((prev) => ({ ...prev, [perm.key]: e.target.checked }))
                                }
                                className="accent-blue-500 rounded"
                              />
                              <span>{perm.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="submit"
                          disabled={creatingUser}
                          className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                        >
                          {creatingUser ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                          <span>إنشاء المستخدم وحفظ الصلاحيات</span>
                        </button>
                      </div>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>

              {/* Kanban Users Board by Department */}
              <div className="flex gap-4 overflow-x-auto pb-2 items-start">
                {departments.map((dept) => {
                  const deptUsers = users.filter((u) => u.departmentIds.includes(dept.id));
                  const colTheme = DEPT_COLORS[dept.color] || DEPT_COLORS.blue;
                  return (
                    <div
                      key={dept.id}
                      className={`min-w-[290px] max-w-[290px] bg-[#1D1D1D] border border-[#383838] border-t-4 ${colTheme.border} rounded-2xl p-3.5 space-y-3 shrink-0`}
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#323232]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2.5 h-2.5 rounded-full ${colTheme.dot} flex-shrink-0`} />
                          <h4 className="text-sm font-bold text-white truncate">{dept.name}</h4>
                        </div>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-[#2C2C2C] border border-[#424242] font-mono text-gray-300">
                          {deptUsers.length}
                        </span>
                      </div>

                      <div className="space-y-2.5 max-h-[420px] overflow-y-auto scrollbar-thin">
                        {deptUsers.length === 0 ? (
                          <div className="text-center py-6 text-[11px] text-gray-500 border border-dashed border-[#343434] rounded-xl">
                            لا يوجد مستخدمون في هذا القسم
                          </div>
                        ) : (
                          deptUsers.map((u) => renderUserCard(u, dept.id))
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Unassigned / System General Users Column */}
                <div className="min-w-[290px] max-w-[290px] bg-[#1D1D1D] border border-[#383838] border-t-4 border-t-gray-500 rounded-2xl p-3.5 space-y-3 shrink-0">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#323232]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-gray-400 flex-shrink-0" />
                      <h4 className="text-sm font-bold text-white truncate">عام / بدون قسم محدد</h4>
                    </div>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-[#2C2C2C] border border-[#424242] font-mono text-gray-300">
                      {unassignedUsers.length}
                    </span>
                  </div>
                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto scrollbar-thin">
                    {unassignedUsers.length === 0 ? (
                      <div className="text-center py-6 text-[11px] text-gray-500 border border-dashed border-[#343434] rounded-xl">
                        كل المستخدمين موزّعون على الأقسام
                      </div>
                    ) : (
                      unassignedUsers.map((u) => renderUserCard(u, 'unassigned'))
                    )}
                  </div>
                </div>
              </div>

              {/* Pending Invites */}
              {invites.length > 0 && (
                <div className="bg-[#1D1D1D] border border-[#383838] rounded-2xl p-4 space-y-3">
                  <h4 className="text-xs font-bold text-amber-300">دعوات بانتظار تسجيل دخول المستخدم</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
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
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Tab 2: Departments Manager */
            <div className="space-y-5">
              <form
                onSubmit={handleAddDepartment}
                className="bg-[#1D1D1D] border border-[#383838] rounded-2xl p-4 space-y-3"
              >
                <h3 className="text-sm font-bold text-purple-300 flex items-center gap-2">
                  <Building2 className="w-4 h-4" />
                  <span>إضافة قسم جديد</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    value={newDeptName}
                    onChange={(e) => setNewDeptName(e.target.value)}
                    placeholder="اسم القسم (مثال: المبيعات، الدعم الفني)..."
                    className="p-2.5 bg-[#141414] border border-[#404040] rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                  />
                  <select
                    value={newDeptColor}
                    onChange={(e) => setNewDeptColor(e.target.value)}
                    className="p-2.5 bg-[#141414] border border-[#404040] rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                  >
                    {Object.entries(DEPT_COLORS).map(([k, v]) => (
                      <option key={k} value={k}>
                        لون القسم: {v.label}
                      </option>
                    ))}
                  </select>
                  <input
                    value={newDeptDesc}
                    onChange={(e) => setNewDeptDesc(e.target.value)}
                    placeholder="وصف مختصر للقسم (اختياري)..."
                    className="p-2.5 bg-[#141414] border border-[#404040] rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingDept || !newDeptName.trim()}
                    className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة القسم</span>
                  </button>
                </div>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {departments.map((d) => {
                  const colTheme = DEPT_COLORS[d.color] || DEPT_COLORS.blue;
                  const memberCount = users.filter((u) => u.departmentIds.includes(d.id)).length;
                  const isEditing = editingDeptId === d.id;
                  return (
                    <div
                      key={d.id}
                      className={`bg-[#1D1D1D] border border-[#383838] border-t-4 ${colTheme.border} rounded-2xl p-4 space-y-2.5`}
                    >
                      {isEditing ? (
                        <div className="space-y-2">
                          <input
                            value={editDeptName}
                            onChange={(e) => setEditDeptName(e.target.value)}
                            className="w-full p-2 bg-[#141414] border border-purple-500 rounded-lg text-xs text-white"
                          />
                          <select
                            value={editDeptColor}
                            onChange={(e) => setEditDeptColor(e.target.value)}
                            className="w-full p-2 bg-[#141414] border border-[#404040] rounded-lg text-xs text-white"
                          >
                            {Object.entries(DEPT_COLORS).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v.label}
                              </option>
                            ))}
                          </select>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSaveEditDept(d.id)}
                              className="px-3 py-1 rounded-lg bg-purple-600 text-white text-xs"
                            >
                              حفظ
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDeptId(null)}
                              className="px-3 py-1 rounded-lg bg-[#333333] text-gray-300 text-xs"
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
                            <span className="text-[11px] text-gray-400">{memberCount} أعضاء</span>
                          </div>
                          {d.description && (
                            <p className="text-xs text-gray-400 leading-relaxed">{d.description}</p>
                          )}
                          <div className="pt-2 border-t border-[#323232] flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDeptId(d.id);
                                setEditDeptName(d.name);
                                setEditDeptColor(d.color);
                              }}
                              className="text-xs text-blue-300 hover:text-blue-200 flex items-center gap-1"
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
        </div>
      </div>

      {/* Inline Edit User Sub-Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 bg-black/75 flex items-center justify-center z-[60] p-4"
          onClick={() => setEditingUser(null)}
        >
          <div
            className="bg-[#262626] border border-[#444444] rounded-2xl w-[480px] max-w-[95vw] p-5 space-y-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">تعديل صلاحيات وأقسام: {editingUser.displayName}</h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 text-gray-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-400 mb-1">الاسم</label>
                <input
                  value={editingUser.displayName}
                  onChange={(e) => setEditingUser({ ...editingUser, displayName: e.target.value })}
                  className="w-full p-2.5 bg-[#1A1A1A] border border-[#404040] rounded-xl text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">الدور</label>
                  <select
                    value={editingUser.role}
                    disabled={editingUser.uid === currentAdminUid}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      setEditingUser({
                        ...editingUser,
                        role: nextRole,
                        permissions: { ...DEFAULT_ROLE_PERMISSIONS[nextRole] },
                      });
                    }}
                    className="w-full p-2.5 bg-[#1A1A1A] border border-[#404040] rounded-xl text-white disabled:opacity-60"
                  >
                    <option value="member">عضو</option>
                    <option value="manager">مشرف قسم</option>
                    <option value="viewer">مشاهد فقط</option>
                    <option value="admin">مدير نظام</option>
                  </select>
                </div>

                <div>
                  <label className="block text-gray-400 mb-1">حالة الحساب</label>
                  <button
                    type="button"
                    disabled={editingUser.uid === currentAdminUid}
                    onClick={() => setEditingUser({ ...editingUser, active: !editingUser.active })}
                    className={`w-full p-2.5 rounded-xl border font-bold ${
                      editingUser.active
                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                        : 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                    } disabled:opacity-60`}
                  >
                    {editingUser.active ? 'نشط ومفعّل' : 'موقوف مؤقتاً'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-gray-300 font-bold mb-1.5">الأقسام المحددة للمستخدم:</label>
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
                        className={`px-2.5 py-1 rounded-lg border flex items-center gap-1.5 ${
                          selected
                            ? 'bg-purple-500/25 border-purple-500 text-purple-200 font-bold'
                            : 'bg-[#1D1D1D] border-[#404040] text-gray-400'
                        }`}
                      >
                        <span>{d.name}</span>
                        {selected && <Check className="w-3 h-3" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-gray-300 font-bold mb-1.5">صلاحيات العمل:</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { key: 'canCreateCards', label: 'إنشاء كروت' },
                      { key: 'canEditCards', label: 'تعديل كروت' },
                      { key: 'canMoveCards', label: 'نقل الكروت' },
                      { key: 'canDeleteCards', label: 'حذف كروت' },
                    ] as const
                  ).map((perm) => (
                    <label
                      key={perm.key}
                      className="flex items-center gap-2 p-2 rounded-lg bg-[#1D1D1D] border border-[#3B3B3B] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={editingUser.permissions[perm.key]}
                        onChange={(e) =>
                          setEditingUser({
                            ...editingUser,
                            permissions: {
                              ...editingUser.permissions,
                              [perm.key]: e.target.checked,
                            },
                          })
                        }
                        className="accent-blue-500"
                      />
                      <span>{perm.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#363636]">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 rounded-xl border border-[#444444] text-xs text-gray-300"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={savingUser}
                onClick={() => void handleSaveEditUser()}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold disabled:opacity-50"
              >
                {savingUser ? 'جاري الحفظ...' : 'حفظ التعديلات'}
              </button>
            </div>
          </div>
        </div>
      )}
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
