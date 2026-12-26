import { compressImage, imageSize, type ImageLimits } from '../utils/compressImage';
import { apiPost, apiUpload } from '../api';

const videoNameFromFile = (file: File) => {
  const base = file.name.replace(/\.[^.]+$/, '');
  return (base || file.name).slice(0, 20);
};

const readVideoDuration = (file: File) =>
  new Promise<string>((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const done = (value: string) => {
      URL.revokeObjectURL(url);
      video.remove();
      resolve(value);
    };
    video.preload = 'metadata';
    video.onloadedmetadata = () => done(String(Math.round(video.duration || 0)));
    video.onerror = () => done('');
    video.src = url;
  });

export async function uploadGalleryFile(file: File, isVideo: boolean, targetGalleryId = 0) {
  if (isVideo) {
    const data = await apiUpload<Record<string, any>>('/setting/galleryVideoInfo/uploadVideo', file);
    const duration = await readVideoDuration(file);
    await apiPost('/setting/galleryVideoInfo/create', {
      ...data,
      videoName: videoNameFromFile(file),
      duration,
      size: `${(file.size / 1024 / 1024).toFixed(2)}MB`,
      videoCover: '',
      galleryId: [targetGalleryId || 0],
      source: 'upload',
    });
    return String(data?.videoUrl || '');
  } else {
    const result = await apiUpload<{ picUrl?: string }>(
      `/setting/galleryPic/uploadImg?galleryId=${targetGalleryId || 0}`,
      file,
    );
    return result?.picUrl || '';
  }
}

/** One counter per upload batch. Other gallery consumers keep uploading their original files. */
export function imageUploadBatch(limits?: ImageLimits) {
  let before = 0;
  let after = 0;
  return {
    async prepare(file: File) {
      if (!limits) return file;
      const result = await compressImage(file, limits).catch(() => {
        throw new Error(file.name + ' · 图片处理失败，请检查文件或更换图片');
      });
      if (result !== file) {
        before += file.size;
        after += result.size;
      }
      return result;
    },
    sizes: () => before ? imageSize(before) + ' → ' + imageSize(after) : '',
  };
}
