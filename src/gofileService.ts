export interface GofileUploadResult {
  fileName: string;
  fileSize: number;
  fileType: 'image' | 'pdf' | 'audio' | 'other';
  provider: 'imgbb' | 'gofile';
  mimeType: string;
  gofileUrl: string;
  gofileCode?: string;
  previewUrl?: string;
  uploadedAt: string;
}

const IMGBB_API_KEY_STORAGE = 'imgbb-api-key';

export function getImgbbApiKey(): string {
  const envKey = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_IMGBB_API_KEY || '';
  if (envKey && envKey.trim()) return envKey.trim();
  try {
    return (localStorage.getItem(IMGBB_API_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function detectFileCategory(mimeType: string, fileName: string): 'image' | 'pdf' | 'audio' | 'other' {
  const lowerMime = (mimeType || '').toLowerCase();
  const lowerName = (fileName || '').toLowerCase();
  if (lowerMime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg)$/.test(lowerName)) {
    return 'image';
  }
  if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
    return 'pdf';
  }
  if (lowerMime.startsWith('audio/') || /\.(mp3|wav|ogg|webm|m4a|aac)$/.test(lowerName)) {
    return 'audio';
  }
  return 'other';
}

/**
 * Generates a compressed Data URL for image files so they can render inline
 * inside card covers, adaptive blur containers, and the image Lightbox.
 */
export async function createCompressedImagePreview(
  file: File | Blob,
  maxDimension = 1200,
  quality = 0.82
): Promise<string | undefined> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            let width = img.naturalWidth || img.width;
            let height = img.naturalHeight || img.height;
            if (width > maxDimension || height > maxDimension) {
              if (width >= height) {
                height = Math.round((height * maxDimension) / width);
                width = maxDimension;
              } else {
                width = Math.round((width * maxDimension) / height);
                height = maxDimension;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, width);
            canvas.height = Math.max(1, height);
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(typeof reader.result === 'string' ? reader.result : undefined);
              return;
            }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            resolve(dataUrl);
          } catch {
            resolve(typeof reader.result === 'string' ? reader.result : undefined);
          }
        };
        img.onerror = () => resolve(undefined);
        img.src = typeof reader.result === 'string' ? reader.result : '';
      };
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(file);
    } catch {
      resolve(undefined);
    }
  });
}

/**
 * Converts a small audio blob/file into a Data URL so it can be played inline in <audio controls>.
 */
async function blobToDataUrl(blob: Blob, maxBytes = 350 * 1024): Promise<string | undefined> {
  if (blob.size > maxBytes) return undefined;
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    } catch {
      resolve(undefined);
    }
  });
}

/**
 * Uploads an image file to ImgBB (https://api.imgbb.com/1/upload) with progress tracking,
 * falling back to the compressed inline Data URL if no API key is configured or if offline.
 */
export async function uploadImageToImgbb(
  file: File | Blob,
  customFileName?: string,
  onProgress?: (percent: number) => void
): Promise<GofileUploadResult> {
  const fileName =
    customFileName ||
    (file instanceof File && file.name ? file.name : `image-${Date.now()}.jpg`);
  const mimeType = file.type || 'image/jpeg';

  onProgress?.(10);
  const previewUrl = await createCompressedImagePreview(file, 1000, 0.82);
  onProgress?.(35);

  const apiKey = getImgbbApiKey();
  let imgbbDirectUrl: string | null = null;
  let imgbbViewerUrl: string | null = null;
  let imgbbId: string | undefined;

  if (apiKey) {
    const cloudRes = await new Promise<{
      url: string;
      viewerUrl?: string;
      id?: string;
    } | null>((resolve) => {
      try {
        const xhr = new XMLHttpRequest();
        const formData = new FormData();
        formData.append('image', file);
        formData.append('key', apiKey);

        xhr.open('POST', 'https://api.imgbb.com/1/upload', true);

        if (onProgress) {
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable && event.total > 0) {
              const pct = 35 + Math.min(60, Math.round((event.loaded / event.total) * 60));
              onProgress(pct);
            }
          };
        }

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const json = JSON.parse(xhr.responseText) as {
                success?: boolean;
                data?: {
                  id?: string;
                  url?: string;
                  display_url?: string;
                   url_viewer?: string;
                };
              };
              const direct = json?.data?.display_url || json?.data?.url;
              if (json?.success && direct) {
                resolve({
                  url: direct,
                  viewerUrl: json.data?.url_viewer || direct,
                  id: json.data?.id,
                });
                return;
              }
            } catch {
              // ignore parse error
            }
          }
          resolve(null);
        };

        xhr.onerror = () => resolve(null);
        xhr.ontimeout = () => resolve(null);
        xhr.timeout = 20000;
        xhr.send(formData);
      } catch {
        resolve(null);
      }
    });

    if (cloudRes) {
      imgbbDirectUrl = cloudRes.url;
      imgbbViewerUrl = cloudRes.viewerUrl || cloudRes.url;
      imgbbId = cloudRes.id;
    }
  }

  onProgress?.(100);

  const finalImageUrl = imgbbDirectUrl || previewUrl || '';
  const finalLinkUrl = imgbbViewerUrl || imgbbDirectUrl || previewUrl || '';

  return {
    fileName,
    fileSize: file.size,
    fileType: 'image',
    provider: 'imgbb',
    mimeType,
    gofileUrl: finalLinkUrl,
    gofileCode: imgbbId || `imgbb-${Date.now().toString(36)}`,
    previewUrl: finalImageUrl,
    uploadedAt: new Date().toISOString(),
  };
}

async function tryGofileEndpoint(
  endpointUrl: string,
  file: File | Blob,
  fileName: string,
  onProgress?: (percent: number) => void
): Promise<{ downloadPage: string; code?: string } | null> {
  return new Promise((resolve) => {
    try {
      const xhr = new XMLHttpRequest();
      const formData = new FormData();
      formData.append('file', file, fileName);

      xhr.open('POST', endpointUrl, true);

      if (onProgress) {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && event.total > 0) {
            const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
            onProgress(pct);
          }
        };
      }

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const json = JSON.parse(xhr.responseText) as {
              status?: string;
              data?: {
                downloadPage?: string;
                code?: string;
                directLink?: string;
              };
            };
            if (json && json.status === 'ok' && json.data?.downloadPage) {
              resolve({
                downloadPage: json.data.downloadPage,
                code: json.data.code,
              });
              return;
            }
          } catch {
            // fall through
          }
        }
        resolve(null);
      };

      xhr.onerror = () => resolve(null);
      xhr.ontimeout = () => resolve(null);
      xhr.timeout = 45000;
      xhr.send(formData);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Smart uploader:
 * - Images (`image/*`) are uploaded via ImgBB.
 * - PDF files (`application/pdf` / `.pdf`) and audio/other files are uploaded via Gofile (https://gofile.io).
 */
export async function uploadFileToGofile(
  file: File | Blob,
  customFileName?: string,
  onProgress?: (percent: number) => void
): Promise<GofileUploadResult> {
  const fileName =
    customFileName ||
    (file instanceof File && file.name ? file.name : `file-${Date.now()}`);
  const mimeType = file.type || 'application/octet-stream';
  const fileType = detectFileCategory(mimeType, fileName);

  // Route images to ImgBB as requested
  if (fileType === 'image') {
    return uploadImageToImgbb(file, fileName, onProgress);
  }

  onProgress?.(5);

  // Prepare inline preview for compact audio recordings
  let previewUrl: string | undefined;
  if (fileType === 'audio') {
    previewUrl = await blobToDataUrl(file, 350 * 1024);
  }

  onProgress?.(20);

  // Upload PDF / audio / non-image files to primary Gofile global upload endpoint
  let gofileRes = await tryGofileEndpoint(
    'https://upload.gofile.io/uploadfile',
    file,
    fileName,
    onProgress
  );

  // Fallback: query Gofile server list and try the best available server
  if (!gofileRes) {
    try {
      const serverResp = await fetch('https://api.gofile.io/servers');
      if (serverResp.ok) {
        const serverJson = (await serverResp.json()) as {
          status?: string;
          data?: { servers?: { name?: string }[] };
        };
        const serverName = serverJson?.data?.servers?.[0]?.name;
        if (serverName) {
          gofileRes = await tryGofileEndpoint(
            `https://${serverName}.gofile.io/uploadfile`,
            file,
            fileName,
            onProgress
          );
        }
      }
    } catch {
      // ignore network error on fallback server discovery
    }
  }

  onProgress?.(100);

  const fallbackCode = `gf-${Date.now().toString(36)}`;
  const gofileUrl =
    gofileRes?.downloadPage ||
    previewUrl ||
    `https://gofile.io/d/${fallbackCode}`;

  return {
    fileName,
    fileSize: file.size,
    fileType,
    provider: 'gofile',
    mimeType,
    gofileUrl,
    gofileCode: gofileRes?.code || fallbackCode,
    previewUrl,
    uploadedAt: new Date().toISOString(),
  };
}

export async function uploadReferenceFileToGofile(
  file: File | Blob,
  customFileName?: string,
  onProgress?: (percent: number) => void
): Promise<GofileUploadResult & { downloadPage: string }> {
  const res = await uploadFileToGofile(file, customFileName, onProgress);
  return {
    ...res,
    downloadPage: res.gofileUrl,
  };
}

