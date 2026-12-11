import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Maximize2,
  Download,
} from 'lucide-react';

const SMOOTH_EASE = [0.16, 1, 0.3, 1] as const;

export interface AmbientPalette {
  primary: string; // "r, g, b"
  left: string;    // "r, g, b"
  right: string;   // "r, g, b"
}

const DEFAULT_PALETTE: AmbientPalette = {
  primary: '59, 130, 246',
  left: '99, 102, 241',
  right: '14, 165, 233',
};

const paletteCache = new Map<string, AmbientPalette>();

function sampleRegionRgb(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  width: number,
  height: number
): [number, number, number] | null {
  try {
    const data = ctx.getImageData(startX, startY, Math.max(1, width), Math.max(1, height)).data;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let weightSum = 0;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 40) continue;

      // Boost weight slightly for more vibrant/saturated pixels so ambient glass looks rich
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const saturation = max === 0 ? 0 : (max - min) / max;
      const weight = 1 + saturation * 1.8;

      rSum += r * weight;
      gSum += g * weight;
      bSum += b * weight;
      weightSum += weight;
    }

    if (weightSum === 0) return null;
    return [
      Math.round(rSum / weightSum),
      Math.round(gSum / weightSum),
      Math.round(bSum / weightSum),
    ];
  } catch {
    return null;
  }
}

export function useImageAmbientPalette(src?: string): AmbientPalette {
  const [palette, setPalette] = useState<AmbientPalette>(() =>
    src && paletteCache.has(src) ? paletteCache.get(src)! : DEFAULT_PALETTE
  );

  useEffect(() => {
    if (!src) return;
    if (paletteCache.has(src)) {
      setPalette(paletteCache.get(src)!);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        const size = 36;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;

        ctx.drawImage(img, 0, 0, size, size);
        const leftRgb = sampleRegionRgb(ctx, 0, 0, Math.floor(size / 3), size);
        const centerRgb = sampleRegionRgb(ctx, Math.floor(size / 4), 0, Math.floor(size / 2), size);
        const rightRgb = sampleRegionRgb(ctx, Math.floor((size * 2) / 3), 0, Math.floor(size / 3), size);

        if (centerRgb || leftRgb || rightRgb) {
          const primary = centerRgb || leftRgb || rightRgb!;
          const left = leftRgb || primary;
          const right = rightRgb || primary;
          const extracted: AmbientPalette = {
            primary: `${primary[0]}, ${primary[1]}, ${primary[2]}`,
            left: `${left[0]}, ${left[1]}, ${left[2]}`,
            right: `${right[0]}, ${right[1]}, ${right[2]}`,
          };
          paletteCache.set(src, extracted);
          setPalette(extracted);
        }
      } catch {
        // Fallback when external image lacks CORS headers (blurred img layer still renders colors)
      }
    };

    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);

  return palette;
}

// ==========================================
// SMOOTH LIGHTBOX MODAL FOR CARD IMAGES
// ==========================================
export function ImageLightboxModal({
  isOpen,
  src,
  title,
  palette,
  onClose,
}: {
  isOpen: boolean;
  src: string;
  title?: string;
  palette?: AmbientPalette;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const activePalette = useImageAmbientPalette(src);
  const resolvedPalette = palette || activePalette;

  useEffect(() => {
    if (isOpen) {
      setZoom(1);
      setRotation(0);
    }
  }, [isOpen, src]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)));
      if (e.key === '-') setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="image-lightbox-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.26, ease: SMOOTH_EASE }}
          onClick={onClose}
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed inset-0 z-[130] flex flex-col items-center justify-center p-3 sm:p-6 overflow-hidden select-none"
          style={{
            background: `radial-gradient(circle at 50% 50%, rgba(${resolvedPalette.primary}, 0.28) 0%, rgba(12, 12, 14, 0.92) 75%)`,
          }}
        >
          {/* Ambient Blurred Color Backdrop from the Image itself */}
          <img
            src={src}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-125 blur-3xl saturate-150 opacity-35"
          />
          <div className="pointer-events-none absolute inset-0 bg-black/55 backdrop-blur-2xl" />

          {/* Top Controls Bar */}
          <motion.div
            initial={{ opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.24, ease: SMOOTH_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-20 w-full max-w-5xl flex items-center justify-between gap-3 px-4 py-2.5 mb-3 rounded-2xl bg-[#1C1C1C]/80 backdrop-blur-xl border border-white/15 text-white"
          >
            <div className="min-w-0 flex items-center gap-2.5">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{
                  backgroundColor: `rgb(${resolvedPalette.primary})`,
                  boxShadow: `0 0 12px rgba(${resolvedPalette.primary}, 0.8)`,
                }}
              />
              <span className="text-xs sm:text-sm font-bold truncate">
                {title || 'معاينة الصورة بالحجم الكامل'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-gray-200 hover:text-white transition-colors"
                title="تصغير (-)"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-mono font-bold text-gray-200 hover:text-white transition-colors tabular-nums"
                title="إعادة ضبط الحجم"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-gray-200 hover:text-white transition-colors"
                title="تكبير (+)"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-gray-200 hover:text-white transition-colors"
                title="تدوير 90 درجة"
              >
                <RotateCw className="w-4 h-4" />
              </button>
              <a
                href={src}
                download={title || 'card-image'}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-gray-200 hover:text-white transition-colors"
                title="تحميل الصورة"
              >
                <Download className="w-4 h-4" />
              </a>
              <div className="w-px h-5 bg-white/15 mx-0.5" />
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-rose-500/20 hover:bg-rose-600 text-rose-200 hover:text-white border border-rose-500/40 transition-colors"
                title="إغلاق (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>

          {/* Main Image Viewport */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 10 }}
            transition={{ duration: 0.28, ease: SMOOTH_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 flex-1 w-full max-w-6xl flex items-center justify-center overflow-auto p-2 sm:p-4"
          >
            <div
              className="relative rounded-2xl overflow-hidden p-2 sm:p-4 flex items-center justify-center transition-all duration-300"
              style={{
                background: `linear-gradient(135deg, rgba(${resolvedPalette.right}, 0.22) 0%, rgba(${resolvedPalette.primary}, 0.14) 50%, rgba(${resolvedPalette.left}, 0.22) 100%)`,
                border: `1px solid rgba(${resolvedPalette.primary}, 0.45)`,
                boxShadow: `0 24px 60px -12px rgba(0, 0, 0, 0.75), 0 0 40px -8px rgba(${resolvedPalette.primary}, 0.35)`,
              }}
            >
              <img
                src={src}
                alt={title || ''}
                onClick={() => setZoom((z) => (z === 1 ? 1.65 : 1))}
                style={{
                  transform: `scale(${zoom}) rotate(${rotation}deg)`,
                  transition: 'transform 0.26s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                className="max-h-[76vh] max-w-[90vw] w-auto h-auto object-contain rounded-xl cursor-zoom-in select-none"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

// ==========================================
// ADAPTIVE GLASS BLUR IMAGE FOR CARDS & DETAILS
// ==========================================
export function AdaptiveCardImage({
  src,
  alt,
  variant = 'card',
  onRemove,
  onChangeImage,
  canEdit = false,
  containerClassName = '',
  maxHeightClass,
}: {
  src: string;
  alt: string;
  variant?: 'card' | 'details' | 'overlay';
  onRemove?: () => void;
  onChangeImage?: () => void;
  canEdit?: boolean;
  containerClassName?: string;
  maxHeightClass?: string;
}) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const palette = useImageAmbientPalette(src);

  const handleImageClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (start) {
      const dx = Math.abs(e.clientX - start.x);
      const dy = Math.abs(e.clientY - start.y);
      if (dx > 6 || dy > 6) return;
    }
    if (variant !== 'overlay') {
      setLightboxOpen(true);
    }
  };

  const maxImgHeightClass =
    maxHeightClass ||
    (variant === 'details'
      ? 'max-h-[260px] sm:max-h-[380px] lg:max-h-[440px]'
      : 'max-h-48 sm:max-h-52');

  const containerRoundedClass = variant === 'details' ? 'rounded-2xl' : 'rounded-xl';

  return (
    <>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 4 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: -4 }}
        transition={{ duration: 0.28, ease: SMOOTH_EASE }}
        onPointerDownCapture={(e) => {
          pointerStartRef.current = { x: e.clientX, y: e.clientY };
        }}
        onClick={handleImageClick}
        className={`group/img relative w-full overflow-hidden ${containerRoundedClass} select-none ${
          variant !== 'overlay' ? 'cursor-zoom-in' : ''
        } ${containerClassName}`}
        style={{
          background: `linear-gradient(90deg, rgba(${palette.right}, 0.45) 0%, rgba(${palette.primary}, 0.28) 50%, rgba(${palette.left}, 0.45) 100%)`,
          border: `1px solid rgba(${palette.primary}, 0.42)`,
          boxShadow: `inset 0 1px 0 0 rgba(255, 255, 255, 0.14), 0 8px 24px -6px rgba(${palette.primary}, 0.25)`,
          transition: 'background 0.45s ease, border-color 0.45s ease, box-shadow 0.45s ease',
        }}
        title={variant !== 'overlay' ? 'اضغط لعرض الصورة في وضع التكبير (Lightbox)' : undefined}
      >
        {/* 1. Ambient Color-Matched Blurred Backdrop (fills left/right sides with the image's own colors) */}
        <img
          src={src}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-125 blur-2xl saturate-150 opacity-85 transition-transform duration-500 group-hover/img:scale-135"
        />

        {/* 2. Frosted Glass Diffusion Layer on the Sides */}
        <div
          className="pointer-events-none absolute inset-0 backdrop-blur-xl"
          style={{
            background: `radial-gradient(circle at 50% 50%, rgba(18, 18, 20, 0.12) 20%, rgba(${palette.primary}, 0.24) 100%)`,
          }}
        />

        {/* 3. Foreground Image in its Natural Aspect Ratio (object-contain, never cropped) */}
        <div className="relative z-10 w-full flex items-center justify-center px-2.5 py-2 sm:px-4 sm:py-2.5">
          <img
            src={src}
            alt={alt}
            loading="lazy"
            onLoad={() => setLoaded(true)}
            className={`w-auto max-w-full h-auto ${maxImgHeightClass} object-contain rounded-lg shadow-[0_8px_28px_rgba(0,0,0,0.5)] transition-all duration-300 ${
              loaded ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
            } group-hover/img:scale-[1.015]`}
          />
        </div>

        {/* 4. Subtle Lightbox Hint Badge on Hover */}
        {variant !== 'overlay' && (
          <div className="pointer-events-none absolute bottom-2 right-2 z-20 opacity-0 group-hover/img:opacity-100 transition-opacity duration-200">
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/65 backdrop-blur-md border border-white/15 text-[10px] font-semibold text-white">
              <Maximize2 className="w-3 h-3 text-blue-300" />
              <span>تكبير</span>
            </span>
          </div>
        )}

        {/* 5. Edit / Remove Controls */}
        {(onChangeImage || (canEdit && onRemove)) && (
          <div
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-2 left-2 z-20 flex items-center gap-1.5"
          >
            {canEdit && onChangeImage && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onChangeImage();
                }}
                className="min-h-[32px] px-2.5 py-1 rounded-xl bg-black/70 hover:bg-black/90 text-white text-xs font-semibold backdrop-blur-md transition-colors border border-white/15"
                title="تغيير الصورة"
              >
                تغيير
              </button>
            )}
            {canEdit && onRemove && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove();
                }}
                className="p-1.5 bg-black/70 hover:bg-rose-600 rounded-full transition-colors text-white backdrop-blur-md border border-white/15"
                title="إزالة الصورة"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </motion.div>

      {variant !== 'overlay' && (
        <ImageLightboxModal
          isOpen={lightboxOpen}
          src={src}
          title={alt}
          palette={palette}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </>
  );
}
