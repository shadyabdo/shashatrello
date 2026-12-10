import { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

export interface DropdownOption {
  value: string;
  label: string;
  subtitle?: string;
  dotClassName?: string;
}

interface SmoothDropdownProps {
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  size?: 'sm' | 'md';
}

export function SmoothDropdown({
  value,
  onChange,
  options,
  placeholder = 'اختر...',
  disabled = false,
  className = '',
  size = 'md',
}: SmoothDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((o) => o.value === value);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 bg-[#1A1A1A] hover:bg-[#222222] border transition-all text-right rounded-xl text-white disabled:opacity-50 disabled:cursor-not-allowed ${
          isOpen ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-[#404040] hover:border-[#555555]'
        } ${size === 'sm' ? 'px-3 py-2 text-xs' : 'px-3.5 py-2.5 text-sm'}`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {selectedOption?.dotClassName && (
            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${selectedOption.dotClassName}`} />
          )}
          <span className={selectedOption ? 'text-white truncate font-medium' : 'text-gray-400 truncate'}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-gray-400 flex-shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-blue-400' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="absolute z-[100] mt-1.5 w-full min-w-[180px] bg-[#222222]/98 backdrop-blur-md border border-[#444444] rounded-xl shadow-2xl overflow-hidden py-1.5 max-h-60 overflow-y-auto scrollbar-thin"
          >
            {options.length === 0 ? (
              <div className="px-3 py-2 text-xs text-gray-500 text-center">لا توجد خيارات متاحة</div>
            ) : (
              options.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setIsOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-right flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? 'bg-blue-600/20 text-blue-300 font-semibold'
                        : 'text-gray-200 hover:bg-[#2F2F2F] hover:text-white'
                    } ${size === 'sm' ? 'text-xs' : 'text-sm'}`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {opt.dotClassName && (
                        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${opt.dotClassName}`} />
                      )}
                      <div className="min-w-0 flex-1 truncate">
                        <div className="truncate">{opt.label}</div>
                        {opt.subtitle && (
                          <div className="text-[10px] text-gray-400 truncate" dir="ltr">
                            {opt.subtitle}
                          </div>
                        )}
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-blue-400 flex-shrink-0" />}
                  </button>
                );
              })
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
