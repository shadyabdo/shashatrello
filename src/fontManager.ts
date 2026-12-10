export interface FontOption {
  id: string;
  name: string;
  englishName: string;
  cssFamily: string;
  description: string;
}

export const AVAILABLE_FONTS: FontOption[] = [
  {
    id: 'tajawal',
    name: 'خط تجوال',
    englishName: 'Tajawal',
    cssFamily: "'Tajawal', sans-serif",
    description: 'خط عربي كلاسيكي حديث وواضح ومريح للقراءة',
  },
  {
    id: 'cairo',
    name: 'خط كايرو',
    englishName: 'Cairo',
    cssFamily: "'Cairo', sans-serif",
    description: 'خط هندسي عصري وجذاب ومناسب للشركات وإدارة المهام',
  },
  {
    id: 'almarai',
    name: 'خط المراعي',
    englishName: 'Almarai',
    cssFamily: "'Almarai', sans-serif",
    description: 'خط ناعم وأنيق ذو حضور هادئ ومريح للعين',
  },
  {
    id: 'readex',
    name: 'خط ريدكس برو',
    englishName: 'Readex Pro',
    cssFamily: "'Readex Pro', sans-serif",
    description: 'خط تصميم تقني حديث وممتاز لواجهات التطبيقات الرقمية',
  },
  {
    id: 'alexandria',
    name: 'خط الإسكندرية',
    englishName: 'Alexandria',
    cssFamily: "'Alexandria', sans-serif",
    description: 'خط متوازن ذو دقة بصرية عالية وشخصية مميزة',
  },
  {
    id: 'ibm',
    name: 'خط آي بي إم بلكس',
    englishName: 'IBM Plex Sans Arabic',
    cssFamily: "'IBM Plex Sans Arabic', sans-serif",
    description: 'خط أعمال احترافي ومثالي للمدراء وفرق العمل',
  },
];

const STORAGE_PREFIX = 'taskflow-font-pref-';

export function getFontStorageKey(userUid?: string | null): string {
  if (userUid && userUid.trim()) {
    return `${STORAGE_PREFIX}${userUid.trim()}`;
  }
  return `${STORAGE_PREFIX}default`;
}

export function getUserFontPreference(userUid?: string | null): string {
  try {
    const key = getFontStorageKey(userUid);
    const saved = localStorage.getItem(key);
    if (saved && AVAILABLE_FONTS.some((f) => f.id === saved)) {
      return saved;
    }
    const defaultSaved = localStorage.getItem(`${STORAGE_PREFIX}default`);
    if (defaultSaved && AVAILABLE_FONTS.some((f) => f.id === defaultSaved)) {
      return defaultSaved;
    }
  } catch {
    // fallback
  }
  return 'tajawal';
}

export function applyFontToDOM(fontId: string): void {
  const font = AVAILABLE_FONTS.find((f) => f.id === fontId) || AVAILABLE_FONTS[0];
  const cssValue = `${font.cssFamily}, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--app-font-family', cssValue);
    document.body.style.fontFamily = cssValue;
    document.documentElement.setAttribute('data-user-font', font.id);
  }
}

export function setUserFontPreference(fontId: string, userUid?: string | null): void {
  try {
    const key = getFontStorageKey(userUid);
    localStorage.setItem(key, fontId);
    // Also save as latest used locally
    localStorage.setItem(`${STORAGE_PREFIX}default`, fontId);
  } catch {
    // ignore quota/security errors
  }
  applyFontToDOM(fontId);
}
