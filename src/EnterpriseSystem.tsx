import React, { useState, useEffect, useMemo } from 'react';
import {
  Filter,
  Share2,
  TableProperties,
  BarChart3,
  BellRing,
  RotateCcw,
  ChevronDown,
  Building2,
  UserCheck,
  Activity,
  Flag,
  Clock,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  ManagedUserRecord,
  DepartmentRecord,
  FirestoreBoardRecord,
  FirestoreCardRecord,
  CardModel,
  BoardAccessType,
  EnterpriseJobRole,
  TaskLifecycleStatus,
  TASK_LIFECYCLE_LABELS,
  EnterpriseNotificationEventType,
  UserNotificationPreferences,
  PushSubscriptionRecord,
  ActivityLogRecord,
  WorkspaceBackupSnapshot,
  getEffectiveJobRole,
  getPersonalBoardIdForUser,
  getInboxParentCardIdForUser,
  changeCurrentUserPassword,
  adminUpdateManagedUser,
  ensureEmployeePersonalBoardAndInbox,
  computeOverallTaskLifecycleStatus,
  canUserChangeTaskExecutionStatus,
  canUserReviewTaskDecision,
  canUserCommentOrAttachOnTask,
  canUserEditTaskDetails,
  routeEnterpriseTaskInFirestore,
  updateAssigneeTaskStatusInFirestore,
  reviewTaskDecisionInFirestore,
  addTaskCommentInFirestore,
  reassignUserTasksInFirestore,
  validateTaskUploadFile,
  getUserNotificationPreferences,
  saveUserNotificationPreferences,
  getUserPushSubscriptions,
  registerServiceWorkerAndEnableWebPush,
  removeCurrentDevicePushSubscription,
  triggerDesktopNotificationViaServiceWorker,
  getLocalActivityLogs,
  getSavedDatabaseBackups,
  createDatabaseBackupSnapshot,
  restoreDatabaseBackupSnapshot,
  updateCardAndSyncSiblingsInFirestore,
} from './firebase';
import { uploadReferenceFileToGofile } from './gofileService';

// ============================================================================
// 1. MANDATORY PASSWORD CHANGE SCREEN ON FIRST LOGIN
// ============================================================================
export const ForcePasswordChangeModal: React.FC<{
  user: ManagedUserRecord;
  onPasswordChanged: () => void;
  onSignOut: () => void;
}> = ({ user, onPasswordChanged, onSignOut }) => {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.trim().length < 6) {
      setError('يجب أن تتكون كلمة المرور الجديدة من 6 أحرف أو أرقام على الأقل.');
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setError('كلمتا المرور غير متطابقتين.');
      return;
    }
    setLoading(true);
    try {
      await changeCurrentUserPassword(newPassword.trim());
      onPasswordChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث كلمة المرور. يرجى إعادة تسجيل الدخول والمحاولة.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#0a0d14] border border-amber-500/40 shadow-2xl overflow-hidden">
        <div className="px-6 py-5 bg-gradient-to-l from-amber-500/20 via-amber-500/5 to-transparent border-b border-white/10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black text-lg shadow">
            <i className="fa-solid fa-key"></i>
          </div>
          <div>
            <h2 className="text-base font-extrabold text-white">تغيير كلمة المرور المؤقتة إجباري</h2>
            <p className="text-xs text-slate-400">
              مرحباً ({user.displayName})، يجب تعيين كلمة مرور خاصة بك عند أول دخول.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs font-bold flex items-center gap-2">
              <i className="fa-solid fa-triangle-exclamation text-rose-400"></i>
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">
              كلمة المرور الجديدة
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="أدخل كلمة مرور قوية (6 أحرف فأكثر)"
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#131824] border border-white/10 text-white text-sm focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">
              تأكيد كلمة المرور الجديدة
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="أعد كتابة كلمة المرور الجديدة"
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#131824] border border-white/10 text-white text-sm focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="pt-2 flex items-center gap-2">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <i className="fa-solid fa-circle-notch fa-spin"></i>
              ) : (
                <i className="fa-solid fa-shield-check"></i>
              )}
              <span>حفظ كلمة المرور والدخول للنظام</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="py-2.5 px-3.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-bold cursor-pointer"
            >
              خروج
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 2. VIEW-AS-USER READ-ONLY BANNER ("عرض الموقع كما يراه هذا المستخدم")
// ============================================================================
export const ViewAsUserBanner: React.FC<{
  targetUser: ManagedUserRecord;
  departments: DepartmentRecord[];
  onExitViewAs: () => void;
}> = ({ targetUser, departments, onExitViewAs }) => {
  const jr = getEffectiveJobRole(targetUser);
  const roleLabel =
    jr === 'admin'
      ? 'المدير'
      : jr === 'sales'
      ? 'موظف المبيعات'
      : jr === 'designer'
      ? 'المصمم'
      : 'موظف';
  const userDeptNames = departments
    .filter((d) => targetUser.departmentIds.includes(d.id))
    .map((d) => d.name)
    .join('، ');

  return (
    <div
      dir="rtl"
      className="w-full bg-gradient-to-l from-amber-500 via-amber-400 to-amber-500 text-slate-950 px-4 py-2 flex flex-wrap items-center justify-between gap-2 shadow-md z-50 border-b border-amber-600/40"
    >
      <div className="flex items-center gap-2.5 text-xs font-extrabold">
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-slate-950 text-amber-400">
          <i className="fa-solid fa-eye"></i>
        </span>
        <span>
          وضع المعاينة للقراءة فقط — تعرض الموقع الآن كما يراه:{' '}
          <strong className="underline">{targetUser.displayName}</strong> ({roleLabel}
          {userDeptNames ? ` • ${userDeptNames}` : ''})
        </span>
        <span className="px-2 py-0.5 rounded-md bg-slate-950/15 text-[11px] font-bold">
          كروت الأب المسموحة: {(targetUser.allowedParentCardIds || []).length} + المهام الواردة
        </span>
      </div>
      <button
        onClick={onExitViewAs}
        className="px-3 py-1 rounded-lg bg-slate-950 hover:bg-slate-900 text-amber-400 text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer shadow"
      >
        <i className="fa-solid fa-xmark"></i>
        <span>إنهاء المعاينة والعودة لحساب المدير</span>
      </button>
    </div>
  );
};

// ============================================================================
// 3. PERMISSIONS MATRIX MODAL ("مصفوفة الصلاحيات: المستخدمون × البوردات وكروت الأب")
// ============================================================================
export const PermissionsMatrixModal: React.FC<{
  users: ManagedUserRecord[];
  departments: DepartmentRecord[];
  boards: FirestoreBoardRecord[];
  allCardsByBoard: Record<string, FirestoreCardRecord[]>;
  onClose: () => void;
  onSelectViewAsUser: (user: ManagedUserRecord) => void;
  onSyncVisibility: () => Promise<void>;
}> = ({
  users,
  departments,
  boards,
  allCardsByBoard,
  onClose,
  onSelectViewAsUser,
  onSyncVisibility,
}) => {
  const [selectedUserId, setSelectedUserId] = useState<string>(
    users.find((u) => u.role !== 'admin')?.uid || users[0]?.uid || ''
  );
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const selectedUser = useMemo(
    () => users.find((u) => u.uid === selectedUserId) || null,
    [users, selectedUserId]
  );

  const handleToggleBoardAccess = async (
    user: ManagedUserRecord,
    boardId: string,
    nextAccess: BoardAccessType | 'none'
  ) => {
    setSavingUid(user.uid);
    setStatusMsg(null);
    try {
      const currentMap = { ...(user.boardAccess || {}) };
      if (nextAccess === 'none') {
        delete currentMap[boardId];
      } else {
        currentMap[boardId] = nextAccess;
      }
      await adminUpdateManagedUser(user.uid, {
        boardAccess: currentMap,
      });
      await onSyncVisibility();
      setStatusMsg(`تم تحديث صلاحية البورد للمستخدم (${user.displayName}) بنجاح.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر حفظ صلاحية البورد');
    } finally {
      setSavingUid(null);
    }
  };

  const handleToggleParentCardAccess = async (
    user: ManagedUserRecord,
    parentCardId: string,
    boardId: string
  ) => {
    setSavingUid(user.uid);
    setStatusMsg(null);
    try {
      const currentParents = new Set(user.allowedParentCardIds || []);
      const currentBoards = { ...(user.boardAccess || {}) };

      if (currentParents.has(parentCardId)) {
        currentParents.delete(parentCardId);
      } else {
        currentParents.add(parentCardId);
        // Grant at least 'view' access on the containing board so the user can enter it
        if (!currentBoards[boardId]) {
          currentBoards[boardId] = getEffectiveJobRole(user) === 'sales' ? 'edit' : 'view';
        }
      }

      await adminUpdateManagedUser(user.uid, {
        allowedParentCardIds: Array.from(currentParents),
        boardAccess: currentBoards,
      });
      await onSyncVisibility();
      setStatusMsg(`تم تحديث صلاحيات كروت الأب للمستخدم (${user.displayName}).`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر تحديث كروت الأب المسموحة');
    } finally {
      setSavingUid(null);
    }
  };

  const handleChangeJobRole = async (user: ManagedUserRecord, jobRole: EnterpriseJobRole) => {
    setSavingUid(user.uid);
    setStatusMsg(null);
    try {
      const nextRole = jobRole === 'admin' ? 'admin' : jobRole === 'sales' ? 'manager' : 'member';
      await adminUpdateManagedUser(
        user.uid,
        {
          role: nextRole,
          jobRole,
        },
        user.email
      );
      setStatusMsg(`تم تغيير الدور الوظيفي للمستخدم (${user.displayName}).`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر تغيير الدور');
    } finally {
      setSavingUid(null);
    }
  };

  const handleProvisionPersonalBoard = async (user: ManagedUserRecord) => {
    setSavingUid(user.uid);
    setStatusMsg(null);
    try {
      await ensureEmployeePersonalBoardAndInbox(user.uid, user.displayName);
      setStatusMsg(`تم إنشاء/تأكيد البورد الشخصي وكارت "المهام الواردة" للموظف (${user.displayName}).`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر تهيئة البورد الشخصي');
    } finally {
      setSavingUid(null);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[140] flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] rounded-2xl bg-[#0a0d14] border border-white/10 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#131824] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center">
              <i className="fa-solid fa-table-cells-large text-lg"></i>
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">
                مصفوفة الصلاحيات الصارمة (المستخدمون × البوردات وكروت الأب)
              </h2>
              <p className="text-xs text-slate-400">
                القاعدة الأساسية: ما لم يُسمح به صراحةً فهو ممنوع. السماح بدخول بورد لا يعني رؤية كل ما فيه؛ يرى المستخدم كروت الأب المحددة له فقط + المهام الواردة.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        {statusMsg && (
          <div className="mx-6 mt-3 px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs font-bold flex items-center justify-between">
            <span>{statusMsg}</span>
            <button onClick={() => setStatusMsg(null)} className="text-amber-300 hover:text-white">
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        )}

        {/* Body: Left/Right Split (Users list + Matrix for selected user & full summary table) */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Users Column */}
          <div className="lg:col-span-4 space-y-2.5">
            <h3 className="text-xs font-extrabold text-amber-400 uppercase tracking-wider mb-2">
              الأعضاء والموظفون ({users.length})
            </h3>
            <div className="space-y-2 max-h-[64vh] overflow-y-auto pr-1">
              {users.map((u) => {
                const jr = getEffectiveJobRole(u);
                const isSelected = u.uid === selectedUserId;
                const deptNames = departments
                  .filter((d) => u.departmentIds.includes(d.id))
                  .map((d) => d.name)
                  .join('، ');
                return (
                  <div
                    key={u.uid}
                    onClick={() => setSelectedUserId(u.uid)}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-500/50 text-white'
                        : 'bg-[#131824]/90 border-white/10 hover:border-white/20 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-sm truncate">{u.displayName}</span>
                          {!u.active && (
                            <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold">
                              معطل
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 truncate">{u.email}</p>
                        {deptNames && (
                          <p className="text-[11px] text-amber-300/90 mt-0.5 truncate">
                            القسم: {deptNames}
                          </p>
                        )}
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-black/40 border border-white/10 text-[11px] font-extrabold text-amber-300 shrink-0">
                        {jr === 'admin'
                          ? 'مدير'
                          : jr === 'sales'
                          ? 'موظف مبيعات'
                          : jr === 'designer'
                          ? 'مصمم'
                          : 'موظف'}
                      </span>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectViewAsUser(u);
                          onClose();
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[11px] flex items-center gap-1.5 transition-all cursor-pointer"
                      >
                        <i className="fa-solid fa-eye"></i>
                        <span>عرض الموقع كما يراه هذا المستخدم</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleProvisionPersonalBoard(u);
                        }}
                        title="تأكيد إنشاء البورد الشخصي وكارت المهام الواردة"
                        className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-[11px] font-bold cursor-pointer"
                      >
                        <i className="fa-solid fa-inbox"></i>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Matrix Column: Boards × Parent Cards for Selected User */}
          <div className="lg:col-span-8 space-y-4">
            {selectedUser ? (
              <>
                <div className="p-4 rounded-xl bg-[#131824] border border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-extrabold text-white">
                        صلاحيات الرؤية التفصيلية للموظف: {selectedUser.displayName}
                      </h3>
                      {savingUid === selectedUser.uid && (
                        <span className="text-xs text-amber-400 flex items-center gap-1">
                          <i className="fa-solid fa-circle-notch fa-spin"></i> جاري الحفظ...
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      البورد الشخصي التلقائي:{' '}
                      <code className="text-amber-300">
                        {getPersonalBoardIdForUser(selectedUser.uid)}
                      </code>{' '}
                      • كارت الأب الافتراضي: <strong className="text-emerald-400">المهام الواردة</strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold text-slate-300">الدور الوظيفي:</label>
                    <select
                      value={getEffectiveJobRole(selectedUser)}
                      onChange={(e) =>
                        void handleChangeJobRole(selectedUser, e.target.value as EnterpriseJobRole)
                      }
                      className="px-3 py-1.5 rounded-xl bg-[#0a0d14] border border-white/15 text-xs font-extrabold text-amber-400 focus:outline-none focus:border-amber-500"
                    >
                      <option value="admin">المدير (صلاحية كاملة)</option>
                      <option value="sales">موظف المبيعات (إنشاء وتوجيه لمصمم)</option>
                      <option value="designer">المصمم (تنفيذ المهام المسندة)</option>
                      <option value="member">موظف قسم آخر (تنفيذ المهام المسندة)</option>
                    </select>
                  </div>
                </div>

                {/* Boards & Parent Cards Grid */}
                <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                  {boards.map((board) => {
                    const isPersonalBoard =
                      board.id === getPersonalBoardIdForUser(selectedUser.uid);
                    const currentAccess: BoardAccessType | 'none' = isPersonalBoard
                      ? getEffectiveJobRole(selectedUser) === 'sales'
                        ? 'edit'
                        : 'view'
                      : selectedUser.boardAccess?.[board.id] || 'none';
                    const boardCards = allCardsByBoard[board.id] || [];
                    const parentCards = boardCards.filter(
                      (r) =>
                        r.card.isParentCard ||
                        r.card.isDefaultInbox ||
                        (r.card.subCards && r.card.subCards.length > 0) ||
                        board.boardKind === 'clients' ||
                        !r.card.parentCardId
                    );

                    return (
                      <div
                        key={board.id}
                        className="p-4 rounded-xl bg-[#131824]/90 border border-white/10 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
                          <div className="flex items-center gap-2">
                            <i className="fa-solid fa-table-columns text-amber-400"></i>
                            <span className="font-extrabold text-sm text-white">{board.title}</span>
                            {isPersonalBoard && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                                البورد الشخصي للموظف
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            {(['none', 'view', 'edit'] as const).map((mode) => (
                              <button
                                key={mode}
                                type="button"
                                disabled={selectedUser.role === 'admin'}
                                onClick={() =>
                                  void handleToggleBoardAccess(selectedUser, board.id, mode)
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                                  currentAccess === mode
                                    ? mode === 'none'
                                      ? 'bg-rose-500 text-white'
                                      : mode === 'view'
                                      ? 'bg-sky-500 text-slate-950'
                                      : 'bg-amber-500 text-slate-950'
                                    : 'bg-white/5 text-slate-400 hover:bg-white/10'
                                }`}
                              >
                                {mode === 'none'
                                  ? 'ممنوع'
                                  : mode === 'view'
                                  ? 'مشاهدة المسموح'
                                  : 'دخول وتعديل'}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Parent Cards inside this Board */}
                        <div>
                          <p className="text-[11px] font-bold text-slate-400 mb-2">
                            كروت الأب داخل هذا البورد (حدد الكروت المسموح للمستخدم رؤيتها):
                          </p>
                          {parentCards.length === 0 ? (
                            <p className="text-xs text-slate-500 italic">
                              لا توجد كروت أب في هذا البورد حالياً.
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                              {parentCards.map((rec) => {
                                const pc = rec.card;
                                const isOwnInbox =
                                  pc.id === getInboxParentCardIdForUser(selectedUser.uid) ||
                                  (isPersonalBoard && pc.title.trim() === 'المهام الواردة');
                                const isAllowed =
                                  selectedUser.role === 'admin' ||
                                  isOwnInbox ||
                                  Boolean(selectedUser.allowedParentCardIds?.includes(pc.id));

                                return (
                                  <label
                                    key={pc.id}
                                    onClick={() => {
                                      if (!isOwnInbox && selectedUser.role !== 'admin') {
                                        void handleToggleParentCardAccess(
                                          selectedUser,
                                          pc.id,
                                          board.id
                                        );
                                      }
                                    }}
                                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold transition-all cursor-pointer ${
                                      isAllowed
                                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                                        : 'bg-[#0a0d14] border-white/10 text-slate-400 hover:border-white/20'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <input
                                        type="checkbox"
                                        checked={isAllowed}
                                        disabled={isOwnInbox || selectedUser.role === 'admin'}
                                        readOnly
                                        className="rounded accent-amber-500"
                                      />
                                      <span className="truncate">{pc.title}</span>
                                    </div>
                                    {isOwnInbox && (
                                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 shrink-0">
                                        افتراضي دائم
                                      </span>
                                    )}
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="p-8 text-center text-slate-400 text-sm">
                اختر مستخدماً من القائمة لعرض وتعديل مصفوفة الصلاحيات الخاصة به.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 4. ENTERPRISE TASK ROUTING MODAL (توجيه المهام بين الأقسام والبوردات)
// ============================================================================
export const EnterpriseTaskRoutingModal: React.FC<{
  actor: ManagedUserRecord;
  sourceBoardId: string;
  initialTaskCard?: CardModel;
  boards: FirestoreBoardRecord[];
  users: ManagedUserRecord[];
  departments: DepartmentRecord[];
  allCardsByBoard: Record<string, FirestoreCardRecord[]>;
  onClose: () => void;
  onRoutedSuccess: (message: string) => void;
}> = ({
  actor,
  sourceBoardId,
  initialTaskCard,
  boards,
  users,
  departments,
  allCardsByBoard,
  onClose,
  onRoutedSuccess,
}) => {
  const actorRole = getEffectiveJobRole(actor);
  const isSales = actorRole === 'sales';

  const [title, setTitle] = useState(initialTaskCard?.title || '');
  const [description, setDescription] = useState(initialTaskCard?.description || '');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>(
    initialTaskCard?.priority || 'medium'
  );
  const [dueDate, setDueDate] = useState(initialTaskCard?.dueDate || '');
  const [tagsInput, setTagsInput] = useState((initialTaskCard?.tags || []).join('، '));

  // Sales routing state: ONE active designer only
  const activeDesigners = useMemo(
    () =>
      users.filter(
        (u) =>
          u.active &&
          (getEffectiveJobRole(u) === 'designer' ||
            u.departmentIds.some(
              (d) =>
                d === 'dept-design' ||
                d.toLowerCase().includes('design') ||
                d.includes('مصمم') ||
                d.includes('تصميم')
            ))
      ),
    [users]
  );
  const [selectedDesignerUid, setSelectedDesignerUid] = useState<string>(
    initialTaskCard?.assignedDesignerId || activeDesigners[0]?.uid || ''
  );

  // Admin routing state: Department filter + "Select entire department" + Multi-board + Parent Card per board
  const [filterDeptId, setFilterDeptId] = useState<string>('all');
  const [selectedTargetBoardIds, setSelectedTargetBoardIds] = useState<string[]>(
    initialTaskCard ? [sourceBoardId] : []
  );
  const [parentCardPerBoard, setParentCardPerBoard] = useState<Record<string, string>>({});
  const [assigneePerBoard, setAssigneePerBoard] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredEmployeesByDept = useMemo(() => {
    if (filterDeptId === 'all') return users.filter((u) => u.active);
    return users.filter((u) => u.active && u.departmentIds.includes(filterDeptId));
  }, [users, filterDeptId]);

  const handleSelectEntireDepartment = (deptId: string) => {
    const deptUsers = users.filter((u) => u.active && u.departmentIds.includes(deptId));
    const personalBoardIds = deptUsers.map((u) => getPersonalBoardIdForUser(u.uid));
    const nextBoards = Array.from(new Set([...selectedTargetBoardIds, ...personalBoardIds]));
    setSelectedTargetBoardIds(nextBoards);

    const nextParents = { ...parentCardPerBoard };
    const nextAssignees = { ...assigneePerBoard };
    deptUsers.forEach((u) => {
      const bId = getPersonalBoardIdForUser(u.uid);
      nextParents[bId] = getInboxParentCardIdForUser(u.uid);
      nextAssignees[bId] = u.uid;
    });
    setParentCardPerBoard(nextParents);
    setAssigneePerBoard(nextAssignees);
  };

  const handleToggleTargetBoard = (boardId: string, ownerUser?: ManagedUserRecord) => {
    if (selectedTargetBoardIds.includes(boardId)) {
      setSelectedTargetBoardIds((prev) => prev.filter((id) => id !== boardId));
    } else {
      setSelectedTargetBoardIds((prev) => [...prev, boardId]);
      if (ownerUser) {
        setParentCardPerBoard((prev) => ({
          ...prev,
          [boardId]: getInboxParentCardIdForUser(ownerUser.uid),
        }));
        setAssigneePerBoard((prev) => ({
          ...prev,
          [boardId]: ownerUser.uid,
        }));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('يرجى إدخال عنوان المهمة.');
      return;
    }

    const parsedTags = tagsInput
      .split(/،|,/)
      .map((t) => t.trim())
      .filter(Boolean);

    const taskModel: CardModel = {
      ...(initialTaskCard || {
        id: `task-${Date.now().toString(36)}`,
        createdAt: new Date().toISOString(),
      }),
      title: title.trim(),
      description: description.trim() || undefined,
      priority,
      dueDate: dueDate || undefined,
      tags: parsedTags,
    };

    setSubmitting(true);
    try {
      if (isSales) {
        const designer = activeDesigners.find((d) => d.uid === selectedDesignerUid);
        if (!designer) {
          throw new Error('يرجى اختيار مصمم نشط واحد لتوجيه المهمة إليه.');
        }
        const designerPersonalBId = getPersonalBoardIdForUser(designer.uid);
        const designerInboxId = getInboxParentCardIdForUser(designer.uid);
        await routeEnterpriseTaskInFirestore({
          actor,
          taskCard: taskModel,
          sourceBoardId,
          targets: [
            {
              boardId: designerPersonalBId,
              parentCardId: designerInboxId,
              assigneeUid: designer.uid,
              assigneeName: designer.displayName,
            },
          ],
          allBoards: boards,
          allUsers: users,
        });
        onRoutedSuccess(
          `تم إنشاء المهمة وتوجيهها إلى "المهام الواردة" لدى المصمم (${designer.displayName}) مع بقائها في بوردك للمتابعة.`
        );
      } else {
        if (selectedTargetBoardIds.length === 0) {
          throw new Error('يرجى اختيار بورد مستهدف واحد على الأقل.');
        }
        const targets = selectedTargetBoardIds.map((bId) => {
          const assigneeUid = assigneePerBoard[bId];
          const assigneeUser = users.find((u) => u.uid === assigneeUid);
          return {
            boardId: bId,
            parentCardId: parentCardPerBoard[bId] || undefined,
            assigneeUid: assigneeUser?.uid || actor.uid,
            assigneeName: assigneeUser?.displayName || boards.find((b) => b.id === bId)?.title || 'مكلّف',
          };
        });
        await routeEnterpriseTaskInFirestore({
          actor,
          taskCard: taskModel,
          sourceBoardId,
          targets,
          allBoards: boards,
          allUsers: users,
        });
        onRoutedSuccess(
          `تم توجيه المهمة كسجل مشترك واحد إلى (${targets.length}) بورد وإرسال إشعارات فورية للمكلّفين.`
        );
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر توجيه المهمة.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[145] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-[#0a0d14] border border-white/10 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-[#131824] border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black">
              <i className="fa-solid fa-share-nodes"></i>
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">
                {initialTaskCard ? 'توجيه المهمة بين الأقسام والبوردات' : 'إنشاء وتوجيه مهمة مشتركة جديدة'}
              </h2>
              <p className="text-xs text-slate-400">
                {isSales
                  ? 'كموظف مبيعات: اختر مصمماً نشطاً واحداً فقط؛ ستظهر المهمة في "المهام الواردة" لديه وتبقى في بوردك للمتابعة.'
                  : 'كمدير: اختر بوردًا أو عدة بوردات، أو حدد قسماً كاملاً، مع تحديد كارت الأب في كل بورد.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs font-bold">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-300 mb-1">عنوان المهمة *</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="مثال: تصميم علبة كرتون عميل رقم 405"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#131824] border border-white/10 text-white text-sm focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-300 mb-1">الوصف المشترك</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="تفاصيل المهمة المشتركة بين البوردات..."
                className="w-full px-3.5 py-2 rounded-xl bg-[#131824] border border-white/10 text-white text-xs focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">الأولوية</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'low' | 'medium' | 'high')}
                className="w-full px-3 py-2 rounded-xl bg-[#131824] border border-white/10 text-white text-xs focus:outline-none focus:border-amber-500"
              >
                <option value="low">منخفضة</option>
                <option value="medium">متوسطة</option>
                <option value="high">عالية وعاجلة</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">الموعد النهائي</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#131824] border border-white/10 text-white text-xs focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-300 mb-1">
                الوسوم (افصل بفاصلة)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="مثال: طباعة أوفست، سلوفان مط، عاجل"
                className="w-full px-3.5 py-2 rounded-xl bg-[#131824] border border-white/10 text-white text-xs focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Target Selection: Sales vs Admin */}
          {isSales ? (
            <div className="p-4 rounded-xl bg-[#131824] border border-amber-500/30 space-y-2.5">
              <label className="block text-xs font-extrabold text-amber-400">
                اختر المصمم المستهدف (مصمم نشط واحد فقط لكل مهمة):
              </label>
              {activeDesigners.length === 0 ? (
                <p className="text-xs text-rose-300">
                  لا يوجد مصممون نشطون حالياً. يرجى إبلاغ المدير لإضافة مصمم إلى قسم التصميم.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeDesigners.map((des) => (
                    <label
                      key={des.uid}
                      onClick={() => setSelectedDesignerUid(des.uid)}
                      className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                        selectedDesignerUid === des.uid
                          ? 'bg-amber-500/20 border-amber-500 text-white'
                          : 'bg-[#0a0d14] border-white/10 text-slate-300 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="sales_designer_target"
                          checked={selectedDesignerUid === des.uid}
                          readOnly
                          className="accent-amber-500"
                        />
                        <div>
                          <div className="text-xs font-extrabold">{des.displayName}</div>
                          <div className="text-[10px] text-slate-400">
                            تُوجّه إلى: المهام الواردة
                          </div>
                        </div>
                      </div>
                      <i className="fa-solid fa-palette text-amber-400 text-xs"></i>
                    </label>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-[#131824] border border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-extrabold text-amber-400">
                  توجيه المدير (اختر بوردًا أو عدة بوردات + كارت الأب):
                </label>
                <div className="flex items-center gap-2">
                  <select
                    value={filterDeptId}
                    onChange={(e) => setFilterDeptId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0a0d14] border border-white/15 text-xs text-white"
                  >
                    <option value="all">كل الأقسام</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        قسم: {d.name}
                      </option>
                    ))}
                  </select>
                  {filterDeptId !== 'all' && (
                    <button
                      type="button"
                      onClick={() => handleSelectEntireDepartment(filterDeptId)}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs cursor-pointer"
                    >
                      تحديد القسم كله
                    </button>
                  )}
                </div>
              </div>

              {/* Employee Personal Boards in Filtered Department */}
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                <p className="text-[11px] font-bold text-slate-400">بوردات الموظفين الشخصية:</p>
                {filteredEmployeesByDept.map((emp) => {
                  const empBoardId = getPersonalBoardIdForUser(emp.uid);
                  const empInboxId = getInboxParentCardIdForUser(emp.uid);
                  const isChecked = selectedTargetBoardIds.includes(empBoardId);
                  const empBoardCards = allCardsByBoard[empBoardId] || [];

                  return (
                    <div
                      key={emp.uid}
                      className={`p-2.5 rounded-xl border transition-all ${
                        isChecked
                          ? 'bg-amber-500/15 border-amber-500/40'
                          : 'bg-[#0a0d14] border-white/10'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          onClick={() => handleToggleTargetBoard(empBoardId, emp)}
                          className="flex items-center gap-2 text-xs font-extrabold text-white cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            readOnly
                            className="accent-amber-500"
                          />
                          <span>بورد - {emp.displayName}</span>
                        </label>

                        {isChecked && (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-400">كارت الأب:</span>
                            <select
                              value={parentCardPerBoard[empBoardId] || empInboxId}
                              onChange={(e) =>
                                setParentCardPerBoard((prev) => ({
                                  ...prev,
                                  [empBoardId]: e.target.value,
                                }))
                              }
                              className="px-2 py-1 rounded bg-[#131824] border border-white/15 text-[11px] text-amber-300"
                            >
                              <option value={empInboxId}>المهام الواردة (افتراضي)</option>
                              {empBoardCards
                                .filter((c) => c.id !== empInboxId)
                                .map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.card.title}
                                  </option>
                                ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                <p className="text-[11px] font-bold text-slate-400 pt-2">البوردات العامة:</p>
                {boards
                  .filter((b) => !b.id.startsWith('board-user-'))
                  .map((b) => {
                    const isChecked = selectedTargetBoardIds.includes(b.id);
                    const bCards = allCardsByBoard[b.id] || [];
                    return (
                      <div
                        key={b.id}
                        className={`p-2.5 rounded-xl border transition-all ${
                          isChecked
                            ? 'bg-amber-500/15 border-amber-500/40'
                            : 'bg-[#0a0d14] border-white/10'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label
                            onClick={() => handleToggleTargetBoard(b.id)}
                            className="flex items-center gap-2 text-xs font-extrabold text-white cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              readOnly
                              className="accent-amber-500"
                            />
                            <span>{b.title}</span>
                          </label>

                          {isChecked && (
                            <div className="flex items-center gap-2">
                              <select
                                value={parentCardPerBoard[b.id] || ''}
                                onChange={(e) =>
                                  setParentCardPerBoard((prev) => ({
                                    ...prev,
                                    [b.id]: e.target.value,
                                  }))
                                }
                                className="px-2 py-1 rounded bg-[#131824] border border-white/15 text-[11px] text-amber-300"
                              >
                                <option value="">كارت مستقل في البورد</option>
                                {bCards.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    كارت الأب: {c.card.title}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-bold cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center gap-2 cursor-pointer"
            >
              {submitting ? (
                <i className="fa-solid fa-circle-notch fa-spin"></i>
              ) : (
                <i className="fa-solid fa-paper-plane"></i>
              )}
              <span>اعتماد وتوجيه المهمة الآن</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 5. TASK LIFECYCLE, PER-ASSIGNEE PROGRESS & SHARED COMMENTS WITH @MENTION
// ============================================================================
export const TaskLifecycleAndCommentsPanel: React.FC<{
  actor: ManagedUserRecord;
  boardId: string;
  card: CardModel;
  allBoards: FirestoreBoardRecord[];
  allUsers: ManagedUserRecord[];
  readOnlyViewAs?: boolean;
  onCardUpdated?: (updates: Partial<CardModel>) => void;
}> = ({
  actor,
  boardId,
  card,
  allBoards,
  allUsers,
  readOnlyViewAs = false,
  onCardUpdated,
}) => {
  const overallStatus = computeOverallTaskLifecycleStatus(
    card.assignments,
    card.lifecycleStatus,
    card.taskStatus,
    card.completed
  );

  const canChangeExecStatus = !readOnlyViewAs && canUserChangeTaskExecutionStatus(actor, card);
  const canReview = !readOnlyViewAs && canUserReviewTaskDecision(actor, card);
  const canComment = !readOnlyViewAs && canUserCommentOrAttachOnTask(actor, card);
  const canEditDetails = !readOnlyViewAs && canUserEditTaskDetails(actor, card);

  const [commentText, setCommentText] = useState('');
  const [selectedMentions, setSelectedMentions] = useState<string[]>([]);
  const [revisionNoteInput, setRevisionNoteInput] = useState('');
  const [showRevisionBox, setShowRevisionBox] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [newTagText, setNewTagText] = useState('');

  const adminUids = useMemo(
    () => allUsers.filter((u) => u.role === 'admin').map((u) => u.uid),
    [allUsers]
  );

  const handleExecutionStatusClick = async (nextStatus: TaskLifecycleStatus) => {
    setBusy(true);
    setFeedback(null);
    try {
      await updateAssigneeTaskStatusInFirestore({
        actor,
        boardId,
        card,
        newStatus: nextStatus,
        allBoards,
        adminUids,
      });
      if (onCardUpdated) {
        onCardUpdated({ lifecycleStatus: nextStatus, completed: nextStatus === 'completed' });
      }
      setFeedback(`تم تحديث حالة المهمة إلى: ${TASK_LIFECYCLE_LABELS[nextStatus]}`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'تعذر تحديث الحالة');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewDecision = async (decision: 'approve' | 'request_revision') => {
    if (decision === 'request_revision' && !revisionNoteInput.trim()) {
      setFeedback('يرجى كتابة سبب وملاحظات التعديل المطلوب قبل الإرسال.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await reviewTaskDecisionInFirestore({
        actor,
        boardId,
        card,
        decision,
        revisionNote: revisionNoteInput.trim() || undefined,
        allBoards,
      });
      const nextStatus: TaskLifecycleStatus =
        decision === 'approve' ? 'completed' : 'revision_requested';
      if (onCardUpdated) {
        onCardUpdated({
          lifecycleStatus: nextStatus,
          completed: decision === 'approve',
          revisionNotes: decision === 'request_revision' ? revisionNoteInput.trim() : card.revisionNotes,
        });
      }
      setShowRevisionBox(false);
      setRevisionNoteInput('');
      setFeedback(
        decision === 'approve'
          ? 'تم اعتماد المهمة كمكتملة وإشعار المكلّف.'
          : 'تم إرجاع المهمة للتنفيذ (مطلوب تعديل) وإشعار المكلّف.'
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'تعذر تنفيذ قرار المراجعة');
    } finally {
      setBusy(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const added = await addTaskCommentInFirestore({
        actor,
        boardId,
        card,
        text: commentText.trim(),
        mentions: selectedMentions,
        allBoards,
      });
      if (onCardUpdated) {
        onCardUpdated({ comments: [...(card.comments || []), added] });
      }
      setCommentText('');
      setSelectedMentions([]);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'تعذر إضافة التعليق');
    } finally {
      setBusy(false);
    }
  };

  const handleAttachFileToComment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateTaskUploadFile(file);
    if (!validation.valid) {
      setFeedback(validation.error || 'ملف غير صالح');
      return;
    }

    setUploadingAttachment(true);
    setFeedback(null);
    try {
      const uploaded = await uploadReferenceFileToGofile(file);
      const added = await addTaskCommentInFirestore({
        actor,
        boardId,
        card,
        text: commentText.trim() || `أرفق ملفاً: ${file.name}`,
        mentions: selectedMentions,
        attachmentUrl: uploaded.downloadPage,
        attachmentName: file.name,
        allBoards,
      });
      if (onCardUpdated) {
        onCardUpdated({ comments: [...(card.comments || []), added] });
      }
      setCommentText('');
      setSelectedMentions([]);
      setFeedback(`تم رفع المرفق (${file.name}) ومشاركته في المهمة.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'تعذر رفع المرفق');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleAddTag = async () => {
    if (!newTagText.trim() || !canEditDetails) return;
    const nextTags = Array.from(new Set([...(card.tags || []), newTagText.trim()]));
    setNewTagText('');
    await updateCardAndSyncSiblingsInFirestore(boardId, card.id, { tags: nextTags }, card, allBoards);
    if (onCardUpdated) onCardUpdated({ tags: nextTags });
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    if (!canEditDetails) return;
    const nextTags = (card.tags || []).filter((t) => t !== tagToRemove);
    await updateCardAndSyncSiblingsInFirestore(boardId, card.id, { tags: nextTags }, card, allBoards);
    if (onCardUpdated) onCardUpdated({ tags: nextTags });
  };

  const toggleMentionUser = (uid: string, name: string) => {
    if (selectedMentions.includes(uid)) {
      setSelectedMentions((prev) => prev.filter((id) => id !== uid));
    } else {
      setSelectedMentions((prev) => [...prev, uid]);
      if (!commentText.includes(`@${name}`)) {
        setCommentText((prev) => `${prev ? prev + ' ' : ''}@${name} `);
      }
    }
  };

  const statusColorClass = (st: TaskLifecycleStatus) => {
    switch (st) {
      case 'completed':
        return 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300';
      case 'in_review':
        return 'bg-purple-500/20 border-purple-500/40 text-purple-300';
      case 'revision_requested':
        return 'bg-rose-500/20 border-rose-500/40 text-rose-300';
      case 'in_progress':
        return 'bg-amber-500/20 border-amber-500/40 text-amber-300';
      default:
        return 'bg-sky-500/20 border-sky-500/40 text-sky-300';
    }
  };

  return (
    <div dir="rtl" className="mt-4 pt-4 border-t border-white/10 space-y-4">
      {/* Lifecycle Header & Pipeline */}
      <div className="p-4 rounded-xl bg-[#0a0d14] border border-white/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-diagram-project text-amber-400"></i>
            <span className="text-xs font-extrabold text-white">دورة حياة المهمة والحالة العامة:</span>
          </div>
          <span
            className={`px-3 py-1 rounded-lg border text-xs font-extrabold ${statusColorClass(
              overallStatus
            )}`}
          >
            {TASK_LIFECYCLE_LABELS[overallStatus]}
          </span>
        </div>

        {/* Visual Pipeline Steps: جديدة ← قيد التنفيذ ← للمراجعة ← مكتملة */}
        <div className="grid grid-cols-4 gap-1.5 text-center text-[11px] font-bold">
          {(['new', 'in_progress', 'in_review', 'completed'] as TaskLifecycleStatus[]).map((step) => {
            const active =
              overallStatus === step ||
              (step === 'in_progress' && overallStatus === 'revision_requested');
            return (
              <div
                key={step}
                className={`py-1.5 px-2 rounded-lg border ${
                  active
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-extrabold'
                    : 'bg-[#131824] text-slate-400 border-white/5'
                }`}
              >
                {TASK_LIFECYCLE_LABELS[step]}
              </div>
            );
          })}
        </div>

        {card.revisionNotes && (
          <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs">
            <strong className="font-extrabold">ملاحظة التعديل المطلوب:</strong> {card.revisionNotes}
          </div>
        )}

        {/* Assignee Execution Buttons (Designer / Assigned Employee / Admin) */}
        {canChangeExecStatus && (
          <div className="pt-2 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-400">تحديث حالة التنفيذ:</span>
            <button
              type="button"
              disabled={busy || overallStatus === 'in_progress'}
              onClick={() => void handleExecutionStatusClick('in_progress')}
              className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-extrabold cursor-pointer disabled:opacity-40"
            >
              <i className="fa-solid fa-play ml-1"></i> بدء التنفيذ (قيد التنفيذ)
            </button>
            <button
              type="button"
              disabled={busy || overallStatus === 'in_review'}
              onClick={() => void handleExecutionStatusClick('in_review')}
              className="px-3 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-300 text-xs font-extrabold cursor-pointer disabled:opacity-40"
            >
              <i className="fa-solid fa-magnifying-glass-check ml-1"></i> إرسال للمراجعة
            </button>
          </div>
        )}

        {/* Creator / Admin Approval or Request Revision */}
        {canReview && (
          <div className="pt-2 border-t border-white/10 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-amber-300">
                قرار المراجعة والاعتماد (منشئ المهمة / المدير):
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReviewDecision('approve')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs cursor-pointer flex items-center gap-1.5"
                >
                  <i className="fa-solid fa-check-double"></i>
                  <span>اعتماد المهمة (مكتملة)</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowRevisionBox((prev) => !prev)}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 font-extrabold text-xs cursor-pointer flex items-center gap-1.5"
                >
                  <i className="fa-solid fa-rotate-left"></i>
                  <span>طلب تعديل (إرجاع للتنفيذ)</span>
                </button>
              </div>
            </div>

            {showRevisionBox && (
              <div className="p-3 rounded-xl bg-[#131824] border border-rose-500/40 space-y-2">
                <textarea
                  value={revisionNoteInput}
                  onChange={(e) => setRevisionNoteInput(e.target.value)}
                  rows={2}
                  placeholder="اكتب ملاحظات التعديل المطلوب للمكلّف..."
                  className="w-full px-3 py-2 rounded-lg bg-[#0a0d14] border border-white/10 text-white text-xs focus:outline-none focus:border-rose-500"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReviewDecision('request_revision')}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-extrabold text-xs cursor-pointer"
                >
                  تأكيد إرسال طلب التعديل
                </button>
              </div>
            )}
          </div>
        )}

        {/* Per-Assignee Progress Table (Visible to Admin & Task Creator) */}
        {card.assignments && card.assignments.length > 0 && (
          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <p className="text-[11px] font-bold text-slate-400">
              تقدم كل مكلَّف على حدة ({card.assignments.length}):
            </p>
            <div className="space-y-1">
              {card.assignments.map((a) => (
                <div
                  key={`${a.assigneeUid}_${a.targetBoardId}`}
                  className="px-3 py-1.5 rounded-lg bg-[#131824] border border-white/5 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2">
                    <i className="fa-solid fa-user-check text-amber-400 text-[11px]"></i>
                    <span className="font-bold text-white">{a.assigneeName}</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-extrabold border ${statusColorClass(
                      a.status
                    )}`}
                  >
                    {TASK_LIFECYCLE_LABELS[a.status]}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Tags (الوسوم) */}
      <div className="p-3.5 rounded-xl bg-[#0a0d14] border border-white/10 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
            <i className="fa-solid fa-tags text-amber-400"></i> الوسوم (Tags)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(card.tags || []).map((t) => (
            <span
              key={t}
              className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-bold flex items-center gap-1.5"
            >
              <span>#{t}</span>
              {canEditDetails && (
                <button
                  type="button"
                  onClick={() => void handleRemoveTag(t)}
                  className="hover:text-rose-400 cursor-pointer"
                >
                  <i className="fa-solid fa-xmark text-[10px]"></i>
                </button>
              )}
            </span>
          ))}
          {canEditDetails && (
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={newTagText}
                onChange={(e) => setNewTagText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddTag();
                  }
                }}
                placeholder="+ وسم جديد"
                className="px-2.5 py-1 rounded-lg bg-[#131824] border border-white/10 text-white text-[11px] w-28 focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={() => void handleAddTag()}
                className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-amber-300 text-[11px] font-bold cursor-pointer"
              >
                إضافة
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Shared Comments & Attachments with @mention */}
      <div className="p-4 rounded-xl bg-[#0a0d14] border border-white/10 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
            <i className="fa-solid fa-comments text-amber-400"></i>
            التعليقات والمرفقات المشتركة ({(card.comments || []).length})
          </span>
        </div>

        {feedback && (
          <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs font-bold">
            {feedback}
          </div>
        )}

        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
          {(!card.comments || card.comments.length === 0) ? (
            <p className="text-xs text-slate-500 italic">لا توجد تعليقات على هذه المهمة بعد.</p>
          ) : (
            card.comments.map((c) => (
              <div
                key={c.id}
                className="p-3 rounded-xl bg-[#131824] border border-white/10 space-y-1"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-extrabold text-amber-400">{c.authorName}</span>
                  <span className="text-slate-500">
                    {new Date(c.createdAt).toLocaleString('ar-EG', {
                      hour: '2-digit',
                      minute: '2-digit',
                      day: '2-digit',
                      month: 'short',
                    })}
                  </span>
                </div>
                <p className="text-xs text-slate-200 whitespace-pre-wrap">{c.text}</p>
                {c.attachmentUrl && (
                  <a
                    href={c.attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px] font-bold hover:bg-sky-500/25 mt-1"
                  >
                    <i className="fa-solid fa-paperclip"></i>
                    <span>{c.attachmentName || 'فتح المرفق'}</span>
                  </a>
                )}
              </div>
            ))
          )}
        </div>

        {canComment ? (
          <form onSubmit={handleAddComment} className="space-y-2 pt-2 border-t border-white/10">
            {/* @mention quick chips */}
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-bold text-slate-400">إشارة @mention:</span>
              {allUsers
                .filter((u) => u.active && u.uid !== actor.uid)
                .slice(0, 8)
                .map((u) => {
                  const mentioned = selectedMentions.includes(u.uid);
                  return (
                    <button
                      key={u.uid}
                      type="button"
                      onClick={() => toggleMentionUser(u.uid, u.displayName)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                        mentioned
                          ? 'bg-amber-500 text-slate-950 font-extrabold'
                          : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      @{u.displayName}
                    </button>
                  );
                })}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="اكتب تعليقاً أو أشر لموظف بـ @..."
                className="flex-1 px-3 py-2 rounded-xl bg-[#131824] border border-white/10 text-white text-xs focus:outline-none focus:border-amber-500"
              />
              <label
                title="إرفاق ملف (يتحقق من النوع والحجم تلقائياً)"
                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-xs font-bold cursor-pointer flex items-center gap-1"
              >
                {uploadingAttachment ? (
                  <i className="fa-solid fa-circle-notch fa-spin text-amber-400"></i>
                ) : (
                  <i className="fa-solid fa-paperclip"></i>
                )}
                <input
                  type="file"
                  onChange={handleAttachFileToComment}
                  disabled={uploadingAttachment}
                  className="hidden"
                />
              </label>
              <button
                type="submit"
                disabled={busy || !commentText.trim()}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs cursor-pointer"
              >
                إرسال
              </button>
            </div>
          </form>
        ) : (
          <p className="text-[11px] text-slate-500">
            التعليق وإرفاق الملفات متاح للمدير، منشئ المهمة، والموظفين المسندة إليهم المهمة.
          </p>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 6. NOTIFICATION SETTINGS & WEB PUSH DESKTOP MODAL (إعدادات الإشعارات و Web Push)
// ============================================================================
export const NotificationSettingsAndWebPushModal: React.FC<{
  user: ManagedUserRecord;
  onClose: () => void;
}> = ({ user, onClose }) => {
  const [prefs, setPrefs] = useState<UserNotificationPreferences>(() =>
    getUserNotificationPreferences(user.uid)
  );
  const [subs, setSubs] = useState<PushSubscriptionRecord[]>(() =>
    getUserPushSubscriptions(user.uid)
  );
  const [browserPermission, setBrowserPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [activatingPush, setActivatingPush] = useState(false);

  const isIOS = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /iPad|iPhone|iPod/.test(navigator.userAgent);
  }, []);

  const handleEnableWebPushClick = async () => {
    setActivatingPush(true);
    setStatusMsg(null);
    try {
      const res = await registerServiceWorkerAndEnableWebPush(user.uid);
      setBrowserPermission(
        typeof window !== 'undefined' && 'Notification' in window
          ? Notification.permission
          : res.status
      );
      setSubs(getUserPushSubscriptions(user.uid));
      setStatusMsg(res.message);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر تفعيل إشعارات سطح المكتب');
    } finally {
      setActivatingPush(false);
    }
  };

  const handleDisableCurrentDevicePush = async () => {
    await removeCurrentDevicePushSubscription(user.uid);
    setSubs(getUserPushSubscriptions(user.uid));
    setStatusMsg('تم إيقاف إشعارات سطح المكتب على هذا الجهاز.');
  };

  const handleTestDesktopPush = async () => {
    await triggerDesktopNotificationViaServiceWorker(user.uid, {
      title: 'اختبار إشعارات إدارة مهام شوشة',
      body: `مرحباً ${user.displayName}، إشعارات سطح المكتب (Web Push) تعمل بنجاح! عند الضغط يُفتح الكارت مباشرة.`,
    });
    setStatusMsg('تم إرسال إشعار تجريبي إلى سطح المكتب.');
  };

  const handleUpdatePrefs = (next: UserNotificationPreferences) => {
    setPrefs(next);
    saveUserNotificationPreferences(user.uid, next);
  };

  const eventLabels: Record<EnterpriseNotificationEventType, string> = {
    task_assigned: 'مهمة جديدة مسندة إليّ',
    task_started: 'بدء تنفيذ مهمة أنشأتها',
    task_in_review: 'إرسال مهمة للمراجعة والاعتماد',
    task_revision_requested: 'طلب تعديل على مهمة',
    task_approved: 'اعتماد المهمة كمكتملة',
    task_comment_or_attachment: 'تعليق أو مرفق جديد في مهمة أشارك بها',
    user_mentioned: 'إشارة @mention باسمي في تعليق',
    task_updated: 'تعديل الموعد النهائي أو الأولوية أو الإلغاء',
    deadline_approaching: 'اقتراب الموعد النهائي (قبل 24 ساعة)',
    task_overdue: 'تأخر المهمة عن موعد التسليم',
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-[#0a0d14] border border-white/10 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-[#131824] border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center">
              <i className="fa-solid fa-bell-concierge text-lg"></i>
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">
                إعدادات الإشعارات وإشعارات سطح المكتب (Web Push)
              </h2>
              <p className="text-xs text-slate-400">
                تحكم في إشعارات النظام والصوت وساعات عدم الإزعاج وتفعيل Web Push عبر Service Worker.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {statusMsg && (
            <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs font-bold">
              {statusMsg}
            </div>
          )}

          {/* Web Push Activation Box */}
          <div className="p-4 rounded-xl bg-[#131824] border border-amber-500/30 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <i className="fa-solid fa-desktop text-amber-400"></i>
                  <span>إشعارات سطح المكتب (Web Push API + Service Worker + VAPID)</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  تصل في خلفية النظام حتى لو كان التبويب غير نشط، وعند الضغط على الإشعار تُفتح المهمة مباشرة.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activatingPush}
                  onClick={() => void handleEnableWebPushClick()}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-2 cursor-pointer shadow"
                >
                  {activatingPush ? (
                    <i className="fa-solid fa-circle-notch fa-spin"></i>
                  ) : (
                    <i className="fa-solid fa-bell"></i>
                  )}
                  <span>تفعيل الإشعارات</span>
                </button>
                {subs.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleTestDesktopPush()}
                      className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold cursor-pointer"
                    >
                      تجربة إشعار
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDisableCurrentDevicePush()}
                      className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-xs font-bold cursor-pointer"
                    >
                      إيقاف على هذا الجهاز
                    </button>
                  </>
                )}
              </div>
            </div>

            {browserPermission === 'denied' && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs space-y-1">
                <div className="font-extrabold flex items-center gap-1.5">
                  <i className="fa-solid fa-circle-info"></i>
                  <span>إذن الإشعارات محظور في المتصفح (Denied):</span>
                </div>
                <p>
                  لإعادة تفعيله: اضغط على أيقونة القفل 🔒 بجانب شريط العنوان في المتصفح ← اختر{' '}
                  <strong>الإشعارات (Notifications)</strong> ← غيّرها إلى{' '}
                  <strong>سماح (Allow)</strong> ثم أعد تحميل الصفحة.
                </p>
              </div>
            )}

            {(isIOS || true) && (
              <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/25 text-sky-200 text-xs flex items-start gap-2">
                <i className="fa-brands fa-apple text-base mt-0.5 text-sky-400"></i>
                <div>
                  <strong>دعم أجهزة iPhone / iPad (iOS PWA):</strong> لتلقي إشعارات Web Push على نظام
                  iOS، اضغط على زر <strong>المشاركة (Share)</strong> في متصفح Safari ثم اختر{' '}
                  <strong>«إضافة إلى الشاشة الرئيسية» (Add to Home Screen)</strong> وافتح التطبيق من
                  الشاشة الرئيسية ثم اضغط زر «تفعيل الإشعارات».
                </div>
              </div>
            )}

            {/* Registered Multi-Device Subscriptions */}
            {subs.length > 0 && (
              <div className="pt-2 border-t border-white/10 space-y-1.5">
                <p className="text-[11px] font-bold text-slate-400">
                  الأجهزة المشتركة في إشعارات حسابك ({subs.length}):
                </p>
                {subs.map((s) => (
                  <div
                    key={s.id}
                    className="px-3 py-1.5 rounded-lg bg-[#0a0d14] border border-white/5 flex items-center justify-between text-[11px]"
                  >
                    <span className="text-slate-300 truncate max-w-md">
                      <i className="fa-solid fa-laptop ml-1.5 text-emerald-400"></i>
                      {s.id} — {s.userAgent.slice(0, 65)}...
                    </span>
                    <span className="text-emerald-400 font-bold">نشط</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sound & Do Not Disturb Hours */}
          <div className="p-4 rounded-xl bg-[#131824] border border-white/10 space-y-3">
            <h3 className="text-xs font-extrabold text-amber-400">الصوت وساعات عدم الإزعاج</h3>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <label className="flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.soundEnabled}
                  onChange={(e) =>
                    handleUpdatePrefs({ ...prefs, soundEnabled: e.target.checked })
                  }
                  className="accent-amber-500"
                />
                <span>تشغيل نغمة صوتية عند وصول إشعار جديد</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.dndEnabled}
                  onChange={(e) =>
                    handleUpdatePrefs({ ...prefs, dndEnabled: e.target.checked })
                  }
                  className="accent-amber-500"
                />
                <span>تفعيل ساعات عدم الإزعاج (كتم الصوت وسطح المكتب)</span>
              </label>
            </div>

            {prefs.dndEnabled && (
              <div className="flex items-center gap-3 pt-2">
                <div className="flex items-center gap-1.5 text-xs text-slate-300">
                  <span>من الساعة:</span>
                  <input
                    type="time"
                    value={prefs.dndStart}
                    onChange={(e) => handleUpdatePrefs({ ...prefs, dndStart: e.target.value })}
                    className="px-2.5 py-1 rounded-lg bg-[#0a0d14] border border-white/15 text-white"
                  />
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-300">
                  <span>إلى الساعة:</span>
                  <input
                    type="time"
                    value={prefs.dndEnd}
                    onChange={(e) => handleUpdatePrefs({ ...prefs, dndEnd: e.target.value })}
                    className="px-2.5 py-1 rounded-lg bg-[#0a0d14] border border-white/15 text-white"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Notification Event Types */}
          <div className="p-4 rounded-xl bg-[#131824] border border-white/10 space-y-2.5">
            <h3 className="text-xs font-extrabold text-amber-400">
              أنواع الإشعارات المفعّلة (8 أحداث رئيسية):
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(Object.keys(eventLabels) as EnterpriseNotificationEventType[]).map((evKey) => (
                <label
                  key={evKey}
                  className="p-2.5 rounded-xl bg-[#0a0d14] border border-white/10 flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={prefs.enabledTypes[evKey] !== false}
                    onChange={(e) =>
                      handleUpdatePrefs({
                        ...prefs,
                        enabledTypes: {
                          ...prefs.enabledTypes,
                          [evKey]: e.target.checked,
                        },
                      })
                    }
                    className="accent-amber-500"
                  />
                  <span>{eventLabels[evKey]}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 7. ADMIN ENTERPRISE DASHBOARD, TASK REASSIGNMENT, BACKUP & ACTIVITY LOG
// ============================================================================
export const AdminEnterpriseDashboardModal: React.FC<{
  actor: ManagedUserRecord;
  users: ManagedUserRecord[];
  departments: DepartmentRecord[];
  boards: FirestoreBoardRecord[];
  allCardsByBoard: Record<string, FirestoreCardRecord[]>;
  onClose: () => void;
}> = ({ actor, users, departments, boards, allCardsByBoard, onClose }) => {
  const [activeTab, setActiveTab] = useState<'analytics' | 'reassign' | 'backup' | 'activity'>(
    'analytics'
  );
  const [fromUserUid, setFromUserUid] = useState<string>(
    users.find((u) => !u.active)?.uid || users[0]?.uid || ''
  );
  const [toUserUid, setToUserUid] = useState<string>(
    users.find((u) => u.active && u.uid !== fromUserUid)?.uid || ''
  );
  const [backupLabel, setBackupLabel] = useState('');
  const [backups, setBackups] = useState<WorkspaceBackupSnapshot[]>(() =>
    getSavedDatabaseBackups()
  );
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>(() =>
    getLocalActivityLogs()
  );
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setActivityLogs(getLocalActivityLogs());
    setBackups(getSavedDatabaseBackups());
  }, [activeTab]);

  // Deduplicated tasks across all boards
  const allUniqueTasks = useMemo(() => {
    const map = new Map<string, { card: CardModel; boardId: string }>();
    for (const [bId, records] of Object.entries(allCardsByBoard)) {
      for (const r of records) {
        if (r.card.isParentCard || r.card.isDefaultInbox || r.card.archived) continue;
        const key = r.card.syncId || r.card.id;
        if (!map.has(key)) {
          map.set(key, { card: r.card, boardId: bId });
        }
      }
    }
    return Array.from(map.values());
  }, [allCardsByBoard]);

  const overdueTasks = useMemo(() => {
    const now = Date.now();
    return allUniqueTasks.filter(({ card }) => {
      const st = computeOverallTaskLifecycleStatus(
        card.assignments,
        card.lifecycleStatus,
        card.taskStatus,
        card.completed
      );
      if (st === 'completed' || !card.dueDate) return false;
      const t = new Date(card.dueDate).getTime();
      return !Number.isNaN(t) && t < now;
    });
  }, [allUniqueTasks]);

  const employeeWorkload = useMemo(() => {
    return users.map((u) => {
      const assigned = allUniqueTasks.filter(
        ({ card }) =>
          card.assignedDesignerId === u.uid ||
          (card.assignments || []).some((a) => a.assigneeUid === u.uid)
      );
      const completed = assigned.filter(
        ({ card }) =>
          computeOverallTaskLifecycleStatus(
            card.assignments,
            card.lifecycleStatus,
            card.taskStatus,
            card.completed
          ) === 'completed'
      ).length;
      const inProgress = assigned.length - completed;
      return {
        user: u,
        total: assigned.length,
        inProgress,
        completed,
      };
    });
  }, [users, allUniqueTasks]);

  const departmentPerformance = useMemo(() => {
    return departments.map((dept) => {
      const deptUsers = users.filter((u) => u.departmentIds.includes(dept.id));
      const deptUids = new Set(deptUsers.map((u) => u.uid));
      const deptTasks = allUniqueTasks.filter(
        ({ card }) =>
          (card.assignedDesignerId && deptUids.has(card.assignedDesignerId)) ||
          (card.createdByUid && deptUids.has(card.createdByUid)) ||
          (card.assignments || []).some((a) => deptUids.has(a.assigneeUid))
      );
      const completed = deptTasks.filter(
        ({ card }) =>
          computeOverallTaskLifecycleStatus(
            card.assignments,
            card.lifecycleStatus,
            card.taskStatus,
            card.completed
          ) === 'completed'
      ).length;
      const rate = deptTasks.length > 0 ? Math.round((completed / deptTasks.length) * 100) : 100;
      return {
        dept,
        membersCount: deptUsers.length,
        totalTasks: deptTasks.length,
        completedTasks: completed,
        completionRate: rate,
      };
    });
  }, [departments, users, allUniqueTasks]);

  const handleReassignTasks = async () => {
    const targetUser = users.find((u) => u.uid === toUserUid);
    if (!fromUserUid || !targetUser || fromUserUid === toUserUid) {
      setStatusMsg('يرجى اختيار موظف مصدر وموظف مستلم مختلفين.');
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const count = await reassignUserTasksInFirestore({
        actor,
        fromUserUid,
        toUser: targetUser,
        allBoards: boards,
      });
      setStatusMsg(`تم إعادة إسناد (${count}) سجل مهمة إلى الموظف (${targetUser.displayName}) بنجاح.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر إعادة إسناد المهام');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBackup = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const snap = await createDatabaseBackupSnapshot(
        backupLabel.trim() || `نسخة احتياطية يدوية - ${new Date().toLocaleTimeString('ar-EG')}`
      );
      setBackups(getSavedDatabaseBackups());
      setBackupLabel('');
      setStatusMsg(`تم حفظ النسخة الاحتياطية (${snap.id}) بنجاح (${snap.boardsCount} بورد، ${snap.cardsCount} كارت).`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر إنشاء نسخة احتياطية');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreBackup = async (snapshotId: string) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      await restoreDatabaseBackupSnapshot(snapshotId);
      setStatusMsg('تم استعادة النسخة الاحتياطية (Rollback) بنجاح.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر استعادة النسخة الاحتياطية');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[148] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] rounded-2xl bg-[#0a0d14] border border-white/10 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-[#131824] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black">
              <i className="fa-solid fa-chart-pie"></i>
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">
                لوحة قيادة المدير، الأداء، النسخ الاحتياطي، وسجل النشاطات
              </h2>
              <p className="text-xs text-slate-400">
                متابعة المهام المتأخرة، عبء العمل لكل موظف، أداء الأقسام، إعادة إسناد المهام، والنسخ الاحتياطي القابل للتراجع.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 py-2.5 bg-[#0f131d] border-b border-white/10 flex flex-wrap items-center gap-2">
          {[
            { id: 'analytics', label: 'إحصائيات الأداء والمهام المتأخرة', icon: 'fa-chart-line' },
            { id: 'reassign', label: 'إعادة إسناد مهام الموظفين', icon: 'fa-people-arrows' },
            { id: 'backup', label: 'النسخ الاحتياطي و Migrations', icon: 'fa-database' },
            { id: 'activity', label: 'سجل النشاطات (Activity Log)', icon: 'fa-clock-rotate-left' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as typeof activeTab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === t.id
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <i className={`fa-solid ${t.icon}`}></i>
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {statusMsg && (
          <div className="mx-6 mt-3 p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs font-bold">
            {statusMsg}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === 'analytics' && (
            <>
              {/* KPI Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-[#131824] border border-white/10">
                  <div className="text-xs text-slate-400 font-bold">إجمالي المهام النشطة</div>
                  <div className="text-2xl font-black text-white mt-1">{allUniqueTasks.length}</div>
                </div>
                <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30">
                  <div className="text-xs text-rose-300 font-bold">المهام المتأخرة (Overdue)</div>
                  <div className="text-2xl font-black text-rose-400 mt-1">{overdueTasks.length}</div>
                </div>
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30">
                  <div className="text-xs text-amber-300 font-bold">الأعضاء النشطون</div>
                  <div className="text-2xl font-black text-amber-400 mt-1">
                    {users.filter((u) => u.active).length} / {users.length}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                  <div className="text-xs text-emerald-300 font-bold">الأقسام العاملة</div>
                  <div className="text-2xl font-black text-emerald-400 mt-1">{departments.length}</div>
                </div>
              </div>

              {/* Overdue Tasks List */}
              <div className="p-4 rounded-xl bg-[#131824] border border-white/10 space-y-2.5">
                <h3 className="text-xs font-extrabold text-rose-400 flex items-center gap-2">
                  <i className="fa-solid fa-triangle-exclamation"></i>
                  <span>المهام المتأخرة عن الموعد النهائي ({overdueTasks.length})</span>
                </h3>
                {overdueTasks.length === 0 ? (
                  <p className="text-xs text-emerald-400 font-bold">
                    ممتاز! لا توجد أي مهام متأخرة حالياً.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {overdueTasks.map(({ card }) => (
                      <div
                        key={card.id}
                        className="px-3 py-2 rounded-lg bg-[#0a0d14] border border-rose-500/30 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-extrabold text-white">{card.title}</span>
                          {card.assignedDesignerName && (
                            <span className="text-slate-400 mr-2">
                              • المكلّف: {card.assignedDesignerName}
                            </span>
                          )}
                        </div>
                        <span className="text-rose-400 font-bold">الموعد: {card.dueDate}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Workload per Employee & Department Performance */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[#131824] border border-white/10 space-y-2.5">
                  <h3 className="text-xs font-extrabold text-amber-400">
                    عبء العمل لكل موظف (Workload)
                  </h3>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {employeeWorkload.map((w) => (
                      <div
                        key={w.user.uid}
                        className="p-2.5 rounded-lg bg-[#0a0d14] border border-white/5 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-extrabold text-white">{w.user.displayName}</span>
                          {!w.user.active && (
                            <span className="mr-1.5 text-[10px] text-rose-400">(معطل)</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] font-bold">
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                            قيد العمل: {w.inProgress}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                            مكتملة: {w.completed}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#131824] border border-white/10 space-y-2.5">
                  <h3 className="text-xs font-extrabold text-amber-400">أداء الأقسام</h3>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {departmentPerformance.map((dp) => (
                      <div
                        key={dp.dept.id}
                        className="p-2.5 rounded-lg bg-[#0a0d14] border border-white/5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-extrabold text-white">
                            {dp.dept.name} ({dp.membersCount} عضو)
                          </span>
                          <span className="text-emerald-400 font-extrabold">
                            إنجاز {dp.completionRate}% ({dp.completedTasks}/{dp.totalTasks})
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full bg-emerald-500"
                            style={{ width: `${dp.completionRate}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {activeTab === 'reassign' && (
            <div className="p-5 rounded-xl bg-[#131824] border border-white/10 space-y-4">
              <h3 className="text-sm font-extrabold text-white">
                إعادة إسناد مهام موظف (عند تعطيل حسابه أو إعادة توزيع العمل)
              </h3>
              <p className="text-xs text-slate-400">
                عند تعطيل مستخدم تنتهي جلساته فوراً، وتبقى مهامه وسجله، ويمكنك هنا نقل وإعادة إسناد جميع مهامه إلى موظف نشط آخر بضغطة واحدة.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    نقل المهام من الموظف:
                  </label>
                  <select
                    value={fromUserUid}
                    onChange={(e) => setFromUserUid(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#0a0d14] border border-white/15 text-white text-xs"
                  >
                    {users.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} ({u.active ? 'نشط' : 'معطل'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    إسنادها إلى الموظف النشط:
                  </label>
                  <select
                    value={toUserUid}
                    onChange={(e) => setToUserUid(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#0a0d14] border border-white/15 text-white text-xs"
                  >
                    <option value="">-- اختر موظفاً نشطاً --</option>
                    {users
                      .filter((u) => u.active && u.uid !== fromUserUid)
                      .map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.displayName}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <button
                type="button"
                disabled={busy || !fromUserUid || !toUserUid}
                onClick={() => void handleReassignTasks()}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs cursor-pointer"
              >
                نقل وإعادة إسناد كافة المهام الآن
              </button>
            </div>
          )}

          {activeTab === 'backup' && (
            <div className="space-y-4">
              <div className="p-5 rounded-xl bg-[#131824] border border-white/10 space-y-3">
                <h3 className="text-sm font-extrabold text-white">
                  أخذ نسخة احتياطية فورية (Snapshot & Reversible Migration)
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={backupLabel}
                    onChange={(e) => setBackupLabel(e.target.value)}
                    placeholder="وصف النسخة الاحتياطية (مثال: قبل تعديل هيكلة الأقسام)"
                    className="flex-1 px-3.5 py-2 rounded-xl bg-[#0a0d14] border border-white/15 text-white text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCreateBackup()}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs cursor-pointer flex items-center gap-1.5"
                  >
                    <i className="fa-solid fa-floppy-disk"></i>
                    <span>أخذ نسخة احتياطية الآن</span>
                  </button>
                </div>
              </div>

              <div className="p-5 rounded-xl bg-[#131824] border border-white/10 space-y-3">
                <h3 className="text-xs font-extrabold text-amber-400">
                  النسخ الاحتياطية المحفوظة والقابلة للاسترجاع ({backups.length}):
                </h3>
                {backups.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    لا توجد نسخ احتياطية محفوظة بعد. اضغط «أخذ نسخة احتياطية الآن» لحفظ الحالة الحالية.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {backups.map((b) => (
                      <div
                        key={b.id}
                        className="p-3 rounded-xl bg-[#0a0d14] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-extrabold text-white">{b.label}</div>
                          <div className="text-[11px] text-slate-400">
                            {new Date(b.createdAt).toLocaleString('ar-EG')} • {b.boardsCount} بورد •{' '}
                            {b.cardsCount} كارت
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRestoreBackup(b.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-extrabold cursor-pointer"
                        >
                          <i className="fa-solid fa-rotate-left ml-1"></i>
                          استعادة هذه النسخة (Rollback)
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'activity' && (
            <div className="p-4 rounded-xl bg-[#131824] border border-white/10 space-y-3">
              <h3 className="text-xs font-extrabold text-amber-400">
                سجل النشاطات غير القابل للتعديل (Immutable Activity Log)
              </h3>
              {activityLogs.length === 0 ? (
                <p className="text-xs text-slate-400">لا توجد نشاطات مسجلة بعد.</p>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {activityLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl bg-[#0a0d14] border border-white/5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-extrabold text-amber-400">{log.actorName}</span>
                        <span className="text-white font-bold mx-1.5">— {log.action}</span>
                        <p className="text-[11px] text-slate-400 mt-0.5">{log.details}</p>
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {new Date(log.createdAt).toLocaleString('ar-EG')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 8. ENTERPRISE SIDEBAR & TOP HEADER TRIGGER
// ============================================================================
export interface EnterpriseFilterState {
  departmentId: string;
  employeeUid: string;
  lifecycleStatus: string;
  priority: string;
  deadlineFilter: 'all' | 'overdue' | 'upcoming_24h';
}

export const DEFAULT_ENTERPRISE_FILTERS: EnterpriseFilterState = {
  departmentId: 'all',
  employeeUid: 'all',
  lifecycleStatus: 'all',
  priority: 'all',
  deadlineFilter: 'all',
};

export const EnterpriseSidebarTriggerButton: React.FC<{
  filters: EnterpriseFilterState;
  onOpenSidebar: () => void;
}> = ({ filters, onOpenSidebar }) => {
  const activeFilterCount = [
    filters.departmentId !== 'all',
    filters.employeeUid !== 'all',
    filters.lifecycleStatus !== 'all',
    filters.priority !== 'all',
    filters.deadlineFilter !== 'all',
  ].filter(Boolean).length;

  return (
    <button
      type="button"
      onClick={onOpenSidebar}
      title="فتح القائمة الجانبية للفلترة وأدوات النظام"
      className="relative inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#242424] hover:bg-[#2E2E2E] border border-[#383838] text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
    >
      <SlidersHorizontal className="w-4 h-4 text-amber-400" />
      <span className="hidden sm:inline">القائمة والفلترة</span>
      {activeFilterCount > 0 && (
        <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-md bg-amber-500 text-black font-extrabold text-[10px]">
          {activeFilterCount}
        </span>
      )}
    </button>
  );
};

export const EnterpriseSearchFilterBar: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  filters: EnterpriseFilterState;
  onChangeFilters: (next: EnterpriseFilterState) => void;
  departments: DepartmentRecord[];
  users: ManagedUserRecord[];
  canRouteTask: boolean;
  onOpenRouteTaskModal: () => void;
  isAdmin: boolean;
  onOpenPermissionsMatrix: () => void;
  onOpenEnterpriseDashboard: () => void;
  onOpenNotificationSettings: () => void;
}> = ({
  isOpen,
  onClose,
  filters,
  onChangeFilters,
  departments,
  users,
  canRouteTask,
  onOpenRouteTaskModal,
  isAdmin,
  onOpenPermissionsMatrix,
  onOpenEnterpriseDashboard,
  onOpenNotificationSettings,
}) => {
  const activeFilterCount = [
    filters.departmentId !== 'all',
    filters.employeeUid !== 'all',
    filters.lifecycleStatus !== 'all',
    filters.priority !== 'all',
    filters.deadlineFilter !== 'all',
  ].filter(Boolean).length;

  const hasActiveFilter = activeFilterCount > 0;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[85] flex justify-start" dir="rtl">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* Slide-over Sidebar Drawer (Right side in RTL) */}
      <aside className="relative z-10 w-full max-w-xs sm:max-w-sm h-full bg-[#141414] border-l border-[#2A2A2A] text-white flex flex-col shadow-2xl overflow-hidden">
        {/* Sidebar Header */}
        <div className="px-5 py-4 border-b border-[#2A2A2A] flex items-center justify-between gap-3 bg-[#181818]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">أدوات النظام والفلترة</h2>
              <p className="text-[11px] text-gray-400">توجيه المهام، الصلاحيات، وتصفية العرض</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-[#242424] hover:bg-[#2F2F2F] border border-[#383838] flex items-center justify-center text-gray-300 hover:text-white transition-colors cursor-pointer"
            title="إغلاق القائمة الجانبية"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sidebar Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Quick Enterprise Actions Section */}
          <div className="space-y-2.5">
            <div className="text-[11px] font-extrabold text-gray-400 uppercase tracking-wider px-1">
              الإجراءات السريعة والإدارة
            </div>

            {canRouteTask && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRouteTaskModal();
                }}
                className="w-full px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-xs flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Share2 className="w-4 h-4 stroke-[2.5]" />
                  <span>توجيه مهمة جديدة</span>
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-black/15 font-bold">
                  إرسال فوري
                </span>
              </button>
            )}

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPermissionsMatrix();
                  }}
                  className="w-full px-4 py-3 rounded-xl bg-[#1E1E1E] hover:bg-[#262626] border border-amber-500/35 text-amber-300 font-bold text-xs flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <TableProperties className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>مصفوفة الصلاحيات والمعاينة</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenEnterpriseDashboard();
                  }}
                  className="w-full px-4 py-3 rounded-xl bg-[#1E1E1E] hover:bg-[#262626] border border-[#2E2E2E] text-gray-200 font-bold text-xs flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <BarChart3 className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>لوحة الأداء والنسخ الاحتياطي</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenNotificationSettings();
              }}
              className="w-full px-4 py-3 rounded-xl bg-[#1E1E1E] hover:bg-[#262626] border border-[#2E2E2E] text-gray-200 font-bold text-xs flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              <BellRing className="w-4 h-4 text-amber-400 shrink-0" />
              <span>إعدادات الإشعارات وتنبيهات المكتب</span>
            </button>
          </div>

          <div className="border-t border-[#262626]" />

          {/* Filters Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-400">
                <Filter className="w-3.5 h-3.5" />
                <span>فلترة المهام المعروضة</span>
                {hasActiveFilter && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-md bg-amber-500 text-black font-extrabold text-[10px]">
                    {activeFilterCount}
                  </span>
                )}
              </div>

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => onChangeFilters(DEFAULT_ENTERPRISE_FILTERS)}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>إعادة ضبط</span>
                </button>
              )}
            </div>

            {/* Department Filter */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-gray-400 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-gray-400" />
                <span>القسم</span>
              </label>
              <div className="relative flex items-center">
                <select
                  value={filters.departmentId}
                  onChange={(e) => onChangeFilters({ ...filters, departmentId: e.target.value })}
                  className={`w-full appearance-none pr-3.5 pl-8 py-2.5 rounded-xl bg-[#1E1E1E] hover:bg-[#252525] border text-xs font-medium transition-colors focus:outline-none cursor-pointer ${
                    filters.departmentId !== 'all'
                      ? 'border-amber-500/60 text-amber-300 bg-amber-500/10'
                      : 'border-[#2E2E2E] text-gray-200 focus:border-amber-500/50'
                  }`}
                >
                  <option value="all" className="bg-[#1E1E1E] text-gray-200">كل الأقسام</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id} className="bg-[#1E1E1E] text-gray-200">
                      {d.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-gray-400 absolute left-3 pointer-events-none" />
              </div>
            </div>

            {/* Employee Filter */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-gray-400 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-gray-400" />
                <span>الموظف</span>
              </label>
              <div className="relative flex items-center">
                <select
                  value={filters.employeeUid}
                  onChange={(e) => onChangeFilters({ ...filters, employeeUid: e.target.value })}
                  className={`w-full appearance-none pr-3.5 pl-8 py-2.5 rounded-xl bg-[#1E1E1E] hover:bg-[#252525] border text-xs font-medium transition-colors focus:outline-none cursor-pointer ${
                    filters.employeeUid !== 'all'
                      ? 'border-amber-500/60 text-amber-300 bg-amber-500/10'
                      : 'border-[#2E2E2E] text-gray-200 focus:border-amber-500/50'
                  }`}
                >
                  <option value="all" className="bg-[#1E1E1E] text-gray-200">كل الموظفين</option>
                  {users
                    .filter((u) => u.active)
                    .map((u) => (
                      <option key={u.uid} value={u.uid} className="bg-[#1E1E1E] text-gray-200">
                        {u.displayName}
                      </option>
                    ))}
                </select>
                <ChevronDown className="w-4 h-4 text-gray-400 absolute left-3 pointer-events-none" />
              </div>
            </div>

            {/* Lifecycle Status Filter */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-gray-400 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-gray-400" />
                <span>حالة المهمة</span>
              </label>
              <div className="relative flex items-center">
                <select
                  value={filters.lifecycleStatus}
                  onChange={(e) => onChangeFilters({ ...filters, lifecycleStatus: e.target.value })}
                  className={`w-full appearance-none pr-3.5 pl-8 py-2.5 rounded-xl bg-[#1E1E1E] hover:bg-[#252525] border text-xs font-medium transition-colors focus:outline-none cursor-pointer ${
                    filters.lifecycleStatus !== 'all'
                      ? 'border-amber-500/60 text-amber-300 bg-amber-500/10'
                      : 'border-[#2E2E2E] text-gray-200 focus:border-amber-500/50'
                  }`}
                >
                  <option value="all" className="bg-[#1E1E1E] text-gray-200">كل الحالات</option>
                  <option value="new" className="bg-[#1E1E1E] text-gray-200">جديدة</option>
                  <option value="in_progress" className="bg-[#1E1E1E] text-gray-200">قيد التنفيذ</option>
                  <option value="in_review" className="bg-[#1E1E1E] text-gray-200">للمراجعة</option>
                  <option value="revision_requested" className="bg-[#1E1E1E] text-gray-200">مطلوب تعديل</option>
                  <option value="completed" className="bg-[#1E1E1E] text-gray-200">مكتملة</option>
                </select>
                <ChevronDown className="w-4 h-4 text-gray-400 absolute left-3 pointer-events-none" />
              </div>
            </div>

            {/* Priority Filter */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-gray-400 flex items-center gap-1.5">
                <Flag className="w-3.5 h-3.5 text-gray-400" />
                <span>الأولوية</span>
              </label>
              <div className="relative flex items-center">
                <select
                  value={filters.priority}
                  onChange={(e) => onChangeFilters({ ...filters, priority: e.target.value })}
                  className={`w-full appearance-none pr-3.5 pl-8 py-2.5 rounded-xl bg-[#1E1E1E] hover:bg-[#252525] border text-xs font-medium transition-colors focus:outline-none cursor-pointer ${
                    filters.priority !== 'all'
                      ? 'border-amber-500/60 text-amber-300 bg-amber-500/10'
                      : 'border-[#2E2E2E] text-gray-200 focus:border-amber-500/50'
                  }`}
                >
                  <option value="all" className="bg-[#1E1E1E] text-gray-200">كل الأولويات</option>
                  <option value="high" className="bg-[#1E1E1E] text-gray-200">أولوية عالية</option>
                  <option value="medium" className="bg-[#1E1E1E] text-gray-200">أولوية متوسطة</option>
                  <option value="low" className="bg-[#1E1E1E] text-gray-200">أولوية منخفضة</option>
                </select>
                <ChevronDown className="w-4 h-4 text-gray-400 absolute left-3 pointer-events-none" />
              </div>
            </div>

            {/* Deadline Filter */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-gray-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-gray-400" />
                <span>الموعد النهائي</span>
              </label>
              <div className="relative flex items-center">
                <select
                  value={filters.deadlineFilter}
                  onChange={(e) =>
                    onChangeFilters({
                      ...filters,
                      deadlineFilter: e.target.value as EnterpriseFilterState['deadlineFilter'],
                    })
                  }
                  className={`w-full appearance-none pr-3.5 pl-8 py-2.5 rounded-xl bg-[#1E1E1E] hover:bg-[#252525] border text-xs font-medium transition-colors focus:outline-none cursor-pointer ${
                    filters.deadlineFilter !== 'all'
                      ? 'border-amber-500/60 text-amber-300 bg-amber-500/10'
                      : 'border-[#2E2E2E] text-gray-200 focus:border-amber-500/50'
                  }`}
                >
                  <option value="all" className="bg-[#1E1E1E] text-gray-200">كل المواعيد النهائية</option>
                  <option value="overdue" className="bg-[#1E1E1E] text-gray-200">مهام متأخرة</option>
                  <option value="upcoming_24h" className="bg-[#1E1E1E] text-gray-200">تستحق خلال 24 ساعة</option>
                </select>
                <ChevronDown className="w-4 h-4 text-gray-400 absolute left-3 pointer-events-none" />
              </div>
            </div>
          </div>
        </div>

        {/* Sidebar Footer */}
        <div className="p-4 border-t border-[#2A2A2A] bg-[#181818] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-[#262626] hover:bg-[#303030] border border-[#3A3A3A] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            إغلاق القائمة
          </button>
        </div>
      </aside>
    </div>
  );
};
