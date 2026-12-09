// خط تجوال (Tajawal) — ملفات الخطوط مرفوعة كصور PNG على خدمة imgBB
// (كل صورة PNG تحتوي على بيانات ملف الخط TTF مشفّرة داخل البكسلات، بدون أي فقد للبيانات)
// يتم تنزيل الصورة، فك التشفير إلى TTF، ثم تسجيل الخط عبر FontFace API.

const FONT_IMAGES: Record<string, string> = {
  '200': 'https://i.ibb.co/KpvJjH91/tj-Extra-Light.png', // ExtraLight
  '300': 'https://i.ibb.co/dJfZS5Zp/tj-Light.png', // Light
  '400': 'https://i.ibb.co/CK5J9bYy/enc-regular.png', // Regular
  '500': 'https://i.ibb.co/qYg7mJwX/tj-Medium.png', // Medium
  '700': 'https://i.ibb.co/v6199pNC/tj-Bold.png', // Bold
  '800': 'https://i.ibb.co/G4f64ytB/tj-Extra-Bold.png', // ExtraBold
  '900': 'https://i.ibb.co/KxNgwDzT/tj-Black.png', // Black
};

let loadPromise: Promise<void> | null = null;

// فك ترميز بيانات الملف من بكسلات صورة PNG (RGB = 3 بايت لكل بكسل)
async function decodeFileFromPng(url: string, expectedBytes: number): Promise<ArrayBuffer> {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  const bitmap = await createImageBitmap(blob);

  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas context unavailable');
  ctx.drawImage(bitmap, 0, 0);

  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const out = new Uint8Array(expectedBytes);
  const total = Math.min(expectedBytes, data.length);
  for (let i = 0; i < total; i++) {
    out[i] = data[i];
  }
  return out.buffer;
}

export function loadTajawalFont(): Promise<void> {
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    // إن كان الخط متاحًا بالفعل عبر Google Fonts فلا حاجة للتنزيل
    try {
      await Promise.race([
        document.fonts.load('16px "Tajawal"'),
        new Promise((r) => setTimeout(r, 1500)),
      ]);
      if (document.fonts.check('16px "Tajawal"')) return;
    } catch {
      /* تابع التنزيل */
    }

    await Promise.all(
      Object.entries(FONT_IMAGES).map(async ([weight, url]) => {
        try {
          const ttf = await decodeFileFromPng(url, 250 * 1024);
          const face = new FontFace('Tajawal', ttf, {
            weight,
            style: 'normal',
            display: 'swap',
          });
          await face.load();
          (document.fonts as any).add(face);
        } catch (err) {
          console.warn(`تعذّر تحميل وزن الخط ${weight}:`, err);
        }
      })
    );
  })();

  return loadPromise;
}
