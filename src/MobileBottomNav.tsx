import { Home, Kanban, PlusCircle, Type, Users, ArrowRight, LogOut } from 'lucide-react';

interface MobileBottomNavProps {
  currentView: 'home' | 'board' | 'task' | 'users';
  onNavigateHome: () => void;
  onOpenBoardsSwitcher: () => void;
  onOpenAddParentCard?: () => void;
  onOpenFontSelector: () => void;
  onOpenUsersBoard?: () => void;
  onBackFromTask?: () => void;
  onSignOut?: () => void;
  isAdmin: boolean;
  activeBoardTitle?: string;
}

export function MobileBottomNav({
  currentView,
  onNavigateHome,
  onOpenBoardsSwitcher,
  onOpenAddParentCard,
  onOpenFontSelector,
  onOpenUsersBoard,
  onBackFromTask,
  onSignOut,
  isAdmin,
  activeBoardTitle,
}: MobileBottomNavProps) {
  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-[70] bg-[#1C1C1C]/95 backdrop-blur-md border-t border-[#363636] px-1.5 py-1.5 shadow-2xl safe-area-pb">
      <div className="flex items-center justify-around gap-0.5 max-w-md mx-auto">
        {/* Back button when inside a task details page, otherwise Home */}
        {currentView === 'task' && onBackFromTask ? (
          <button
            type="button"
            onClick={onBackFromTask}
            className="flex flex-col items-center justify-center py-1 px-2 rounded-xl text-blue-400 bg-blue-500/15 font-bold transition-all active:scale-95"
            title="رجوع للبورد أو الكارت الأب"
          >
            <ArrowRight className="w-5 h-5 mb-0.5" />
            <span className="text-[10px]">رجوع</span>
          </button>
        ) : null}

        {/* Home */}
        <button
          type="button"
          onClick={onNavigateHome}
          className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl transition-all active:scale-95 ${
            currentView === 'home'
              ? 'text-blue-400 bg-blue-500/15 font-bold scale-105'
              : 'text-gray-400 hover:text-white'
          }`}
          title="الصفحة الرئيسية"
        >
          <Home className="w-5 h-5 mb-0.5" />
          <span className="text-[10px]">الرئيسية</span>
        </button>

        {/* Boards Switcher */}
        <button
          type="button"
          onClick={onOpenBoardsSwitcher}
          className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl transition-all active:scale-95 ${
            currentView === 'board'
              ? 'text-blue-400 bg-blue-500/15 font-bold scale-105'
              : 'text-gray-400 hover:text-white'
          }`}
          title="التنقل بين البوردات"
        >
          <Kanban className="w-5 h-5 mb-0.5" />
          <span className="text-[10px] truncate max-w-[58px]">
            {activeBoardTitle ? activeBoardTitle : 'البوردات'}
          </span>
        </button>

        {/* Add Parent Card (Highlight Button) */}
        {onOpenAddParentCard && (
          <button
            type="button"
            onClick={onOpenAddParentCard}
            className="flex flex-col items-center justify-center -mt-4 py-1.5 px-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/30 active:scale-95 transition-all"
            title="إضافة كارت أب جديد"
          >
            <PlusCircle className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] font-bold">كارت أب</span>
          </button>
        )}

        {/* Users & Permissions (Admin only) */}
        {isAdmin && onOpenUsersBoard && (
          <button
            type="button"
            onClick={onOpenUsersBoard}
            className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl transition-all active:scale-95 ${
              currentView === 'users'
                ? 'text-purple-300 bg-purple-500/20 font-bold scale-105'
                : 'text-gray-400 hover:text-white'
            }`}
            title="المستخدمون والصلاحيات"
          >
            <Users className="w-5 h-5 mb-0.5 text-purple-400" />
            <span className="text-[10px]">المستخدمين</span>
          </button>
        )}

        {/* Font Customization */}
        <button
          type="button"
          onClick={onOpenFontSelector}
          className="flex flex-col items-center justify-center py-1 px-2 rounded-xl text-gray-400 hover:text-white transition-all active:scale-95"
          title="تغيير خط الموقع لحسابك"
        >
          <Type className="w-5 h-5 mb-0.5 text-amber-400" />
          <span className="text-[10px]">الخط</span>
        </button>

        {/* Sign Out */}
        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="flex flex-col items-center justify-center py-1 px-2 rounded-xl text-gray-400 hover:text-rose-400 transition-all active:scale-95"
            title="تسجيل الخروج"
          >
            <LogOut className="w-5 h-5 mb-0.5 text-rose-400/80" />
            <span className="text-[10px]">خروج</span>
          </button>
        )}
      </div>
    </nav>
  );
}
