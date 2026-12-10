import { useState, useEffect } from 'react';
import { Type, Check, X, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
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
    }
  }, [isOpen, currentFontId]);

  if (!isOpen) return null;

  const handleSelect = (fontId: string) => {
    setSelected(fontId);
    setUserFontPreference(fontId, userUid);
    onFontChanged?.(fontId);
  };

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="bg-[#242424] border border-[#3E3E3E] rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
        >
          {/* Header */}
          <div className="p-5 border-b border-[#333333] flex items-center justify-between bg-[#202020]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/40 text-blue-400 flex items-center justify-center">
                <Type className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <span>تخصيص خط الواجهة</span>
                  <span className="text-[10px] bg-blue-500/20 text-blue-300 border border-blue-500/40 px-2 py-0.5 rounded-full font-mono">
                    خاص بحسابك
                  </span>
                </h3>
                <p className="text-xs text-gray-400">
                  يتغير الخط في حسابك وجهازك فقط دون التأثير على باقي المستخدمين
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-[#333333] text-gray-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Font List */}
          <div className="p-4 space-y-2.5 overflow-y-auto flex-1 scrollbar-thin">
            {AVAILABLE_FONTS.map((font) => {
              const isCurrent = (selected || currentFontId) === font.id;
              return (
                <div
                  key={font.id}
                  onClick={() => handleSelect(font.id)}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    isCurrent
                      ? 'bg-blue-600/15 border-blue-500 shadow-sm'
                      : 'bg-[#1C1C1C] hover:bg-[#282828] border-[#363636] hover:border-[#4A4A4A]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="text-base font-bold text-white"
                        style={{ fontFamily: font.cssFamily }}
                      >
                        {font.name}
                      </span>
                      <span className="text-xs text-gray-400">({font.englishName})</span>
                    </div>
                    {isCurrent && (
                      <span className="flex items-center gap-1 text-xs font-bold text-blue-400 bg-blue-500/20 px-2.5 py-0.5 rounded-md border border-blue-500/30">
                        <Check className="w-3.5 h-3.5" />
                        الخط النشط
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-gray-400 mb-2">{font.description}</p>

                  {/* Visual sample in the actual font */}
                  <div
                    className="p-2.5 rounded-lg bg-black/40 border border-[#303030] text-sm text-gray-200 text-right leading-relaxed"
                    style={{ fontFamily: font.cssFamily }}
                  >
                    لوحة كانبان عربية لإدارة المهام والمشاريع · 12345
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-[#333333] bg-[#202020] flex items-center justify-between">
            <span className="text-xs text-gray-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              يتم الحفظ تلقائياً في جلستك
            </span>
            <button
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors"
            >
              تم
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
