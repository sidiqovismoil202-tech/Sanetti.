export interface CompressedImageResult {
  dataUrl: string;
  originalKB: number;
  compressedKB: number;
  width: number;
  height: number;
}

const MAX_DATA_URL_LENGTH = 185_000;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Rasmni o'qib bo'lmadi. JPG, PNG yoki WebP formatidagi rasm tanlang."));
    };
    img.src = objectUrl;
  });
}

function estimateBase64Bytes(dataUrl: string): number {
  const base64 = dataUrl.split(',')[1] || '';
  return Math.round((base64.length * 3) / 4);
}

export async function compressProductImage(file: File): Promise<CompressedImageResult> {
  if (!ALLOWED_MIME_TYPES.includes(file.type.toLowerCase()) && !file.type.startsWith('image/')) {
    throw new Error("Faqat rasm faylini (JPG, PNG, WebP) yuklash mumkin.");
  }

  if (file.size > 15 * 1024 * 1024) {
    throw new Error("Rasm hajmi juda katta (maksimum 15 MB).");
  }

  const originalKB = Math.max(1, Math.round(file.size / 1024));
  const img = await loadImage(file);

  const dimensionSteps = [760, 640, 520, 420];
  const qualitySteps = [0.78, 0.66, 0.54, 0.42];

  let bestDataUrl = '';
  let bestWidth = img.naturalWidth;
  let bestHeight = img.naturalHeight;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error("Brauzerda rasmni siqish imkoni bo'lmadi.");
  }

  for (const maxDim of dimensionSteps) {
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    canvas.width = width;
    canvas.height = height;

    // Fill neutral studio background so transparent PNGs look crisp
    ctx.fillStyle = '#F2F1EE';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of qualitySteps) {
      const jpegUrl = canvas.toDataURL('image/jpeg', quality);
      bestDataUrl = jpegUrl;
      bestWidth = width;
      bestHeight = height;

      if (jpegUrl.length <= MAX_DATA_URL_LENGTH) {
        return {
          dataUrl: jpegUrl,
          originalKB,
          compressedKB: Math.max(1, Math.round(estimateBase64Bytes(jpegUrl) / 1024)),
          width,
          height,
        };
      }
    }
  }

  if (bestDataUrl.length > 215_000) {
    throw new Error("Rasmni yetarlicha siqib bo'lmadi. Kichikroq rasm tanlang.");
  }

  return {
    dataUrl: bestDataUrl,
    originalKB,
    compressedKB: Math.max(1, Math.round(estimateBase64Bytes(bestDataUrl) / 1024)),
    width: bestWidth,
    height: bestHeight,
  };
}
