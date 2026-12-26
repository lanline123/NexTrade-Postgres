export interface ImageLimits {
  maxWidth: number;
  maxHeight: number;
  targetBytes: number;
}

// APNG requires acTL before IDAT. Only inspect chunk headers, never the pixel payload.
async function isStaticImage(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return false;
  const bytes = new DataView(await file.slice(0, 65536).arrayBuffer());
  if (bytes.byteLength < 32) return false;
  if (file.type === 'image/jpeg') return bytes.getUint16(0) === 0xffd8;
  if (file.type === 'image/webp') {
    if (bytes.getUint32(0) !== 0x52494646 || bytes.getUint32(8) !== 0x57454250) return false;
    // WebP animation flag in the extended VP8X header.
    return bytes.getUint32(12) !== 0x56503858 || !(bytes.getUint8(20) & 2);
  }
  if (bytes.getUint32(0) !== 0x89504e47) return false;
  for (let offset = 8; offset + 8 <= file.size; ) {
    const header = offset + 8 <= bytes.byteLength ? bytes
      : new DataView(await file.slice(offset, offset + 8).arrayBuffer());
    const pos = header === bytes ? offset : 0;
    const type = header.getUint32(pos + 4);
    if (type === 0x6163544c) return false; // acTL
    if (type === 0x49444154) return true; // IDAT
    offset += 12 + header.getUint32(pos);
  }
  return false;
}

/** Preserve aspect ratio and alpha. Never upscale or transcode an already suitable file. */
export async function compressImage(file: File, limits: ImageLimits): Promise<File> {
  if (!await isStaticImage(file)) return file;
  const image = new Image();
  const src = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    image.src = src;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    const scale = Math.min(1, limits.maxWidth / width, limits.maxHeight / height);
    if (scale === 1 && file.size <= limits.targetBytes) return file;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('CANVAS_UNAVAILABLE');
    const format = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    let best: Blob | undefined;
    // The byte budget is a soft target. Only the display bounds determine resolution.
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.93, 0.89, 0.85]) {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, format, quality));
      if (!blob?.size) throw new Error('IMAGE_ENCODE_FAILED');
      if (!best || blob.size < best.size) best = blob;
      // Browsers without a WebP encoder fall back to lossless PNG.
      if (best.size <= limits.targetBytes || blob.type === 'image/png') break;
    }
    if (!best) throw new Error('IMAGE_ENCODE_FAILED');
    if (best.size >= file.size && width <= limits.maxWidth && height <= limits.maxHeight) return file;
    const extension = best.type === 'image/jpeg' ? 'jpg' : best.type === 'image/webp' ? 'webp' : 'png';
    return new File([best], file.name.replace(/\.[^.]+$/, '') + '.' + extension, { type: best.type });
  } finally {
    URL.revokeObjectURL(src);
    canvas.width = canvas.height = 0;
  }
}

export function imageSize(bytes: number) {
  return bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(2) + ' MB' : (bytes / 1024).toFixed(1) + ' KB';
}
