import { useState, useEffect } from 'react';
import { Type, Check, ArrowRight, Sparkles } from 'lucide-react';
import { AVAILABLE_FONTS, setUserFontPreference } from './fontManager';

interface FontSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentFontId: string;
  userUid?: string | null;
  onFontChanged?: (fontId: string) => void;
}

export function FontSelectorModal({
  isOpen,
  onClose,
  currentFontId,
  userUid,
  onFontChanged,
}: FontSelectorModalProps) {
  const [selected, setSelected] = useState(currentFontId);

  useEffect(() => {
    if (isOpen) {
      setSelected(currentFontId);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [isOpen, currentFontId]);

  if (!isOpen) return null;

  const handleSelect = (fontId: string) => {
    setSelected(fontId);
    setUserFontPreference(fontId, userUid);
    onFontChanged?.(fontId);
  };

  const activeFont = AVAILABLE_FONTS.find((f) => f.id === (selected || currentFontId)) || AVAILABLE_FONTS[0];

  return (
    <div className="min-h-screen bg-transparent text-white flex flex-col">
      {/* Top Page Header */}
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
              <h1 className="text-base sm:text-lg font-bold text-white truncate">
                تخصيص خط الواجهة
              </h1>
              <p className="text-xs text-gray-400 truncate hidden sm:block">
                يتغير الخط في حسابك وجهازك فقط دون التأثير على باقي المستخدمين
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 sm:px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold transition-colors shrink-0"
          >
            حفظ والعودة
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 md:pl-20 py-6 sm:py-8 pb-28 md:pb-12 space-y-6">
        {/* Live Preview Banner */}
        <section className="bg-[#262626] border border-[#383838] rounded-2xl p-5 sm:p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400">
            <span className="flex items-center gap-2 text-gray-200 font-bold">
              <Type className="w-4 h-4 text-amber-400" />
              <span>معاينة الخط النشط حالياً</span>
            </span>
            <span className="text-blue-300 font-semibold">
              {activeFont.name} · {activeFont.englishName}
            </span>
          </div>
          <div
            className="p-4 sm:p-5 rounded-xl bg-[#1C1C1C] border border-[#3E3E3E] space-y-2"
            style={{ fontFamily: activeFont.cssFamily }}
          >
            <h2 className="text-lg sm:text-2xl font-bold text-white leading-snug">
              إدارة مهام شوشة · إدارة المهام والمشاريع بوضوح وسلاسة
            </h2>
            <p className="text-sm text-gray-300 leading-relaxed">
              هذا نص تجريبي لمعاينة شكل القوائم والعناوين وتفاصيل المهام والأرقام (1234567890) بالخط المختار لحسابك الشخصي.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>يتم حفظ اختيارك وتطبيقه فورياً على جميع صفحات الموقع في حسابك فقط.</span>
          </div>
        </section>

        {/* Font Choices Grid */}
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-gray-200">
            اختر الخط المناسب لك ({AVAILABLE_FONTS.length} خطوط متاحة)
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {AVAILABLE_FONTS.map((font) => {
              const isCurrent = (selected || currentFontId) === font.id;
              return (
                <button
                  key={font.id}
                  type="button"
                  onClick={() => handleSelect(font.id)}
                  className={`w-full text-right p-4 sm:p-5 rounded-2xl border cursor-pointer transition-all flex flex-col gap-3 ${
                    isCurrent
                      ? 'bg-blue-600/15 border-blue-500 ring-1 ring-blue-500/40'
                      : 'bg-[#262626] hover:bg-[#2C2C2C] border-[#383838] hover:border-blue-500/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span
                        className="text-base sm:text-lg font-bold text-white truncate"
                        style={{ fontFamily: font.cssFamily }}
                      >
                        {font.name}
                      </span>
                      <span className="text-xs text-gray-400 shrink-0">{font.englishName}</span>
                    </div>
                    {isCurrent && (
                      <span className="flex items-center gap-1 text-xs font-bold text-blue-300 shrink-0">
                        <Check className="w-4 h-4 text-blue-400" />
                        <span>مفعّل</span>
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-gray-400 leading-relaxed">{font.description}</p>

                  <div
                    className="w-full p-3 rounded-xl bg-[#1C1C1C] border border-[#3E3E3E] text-sm text-gray-200 leading-relaxed"
                    style={{ fontFamily: font.cssFamily }}
                  >
                    لوحة كانبان عربية لإدارة المهام والمشاريع · 12345
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
