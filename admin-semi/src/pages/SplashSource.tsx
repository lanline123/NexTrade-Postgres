import { useState } from 'react';
import { Button, Input, Modal, Spin, Toast } from '@douyinfe/semi-ui';
import { IconGallery, IconPlus, IconVideo } from '@douyinfe/semi-icons';
import { isDemo } from '../api';
import { imageUploadBatch, uploadGalleryFile } from '../components/galleryUpload';
import { useI18n } from '../i18n';

export const splashLimits = { maxWidth: 1200, maxHeight: 2340, targetBytes: 800 * 1024 };
export const defaultSplashLimits = { ...splashLimits, maxHeight: 2670 };

type Media = { type: 'image' | 'video'; url: string };
type Props = {
  mode: 'add' | 'replace' | 'gallery';
  initialType: Media['type'];
  close: () => void;
  gallery: (type: Media['type']) => void;
  confirm: (items: Media[]) => void;
};

export default function SplashSource({ mode, initialType, close, gallery, confirm }: Props) {
  const { t } = useI18n();
  const [tab, setTab] = useState(mode === 'gallery' ? 'gallery' : 'upload');
  const [type, setType] = useState(initialType);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const multiple = mode !== 'replace';
  const upload = async (files: FileList | null) => {
    if (!files?.length || busy) return;
    if (isDemo()) return Toast.warning(t('演示模式不支持上传图片'));
    const batch = Array.from(files);
    if (!multiple && batch.length > 1) return Toast.warning(t('请选择一个文件'));
    if (batch.some(file => !/^(image|video)\//.test(file.type))) return Toast.warning(t('请选择图片或视频'));
    setBusy(true);
    const items: Media[] = [];
    const images = imageUploadBatch(splashLimits);
    try {
      for (const file of batch) {
        const video = file.type.startsWith('video/');
        const src = await uploadGalleryFile(video ? file : await images.prepare(file), video);
        if (!src) throw new Error(t('上传失败'));
        if (!items.some(item => item.url === src)) items.push({ url: src, type: video ? 'video' : 'image' });
      }
      if (images.sizes()) Toast.success(t('图片上传成功') + ' · ' + images.sizes());
    } catch (e) {
      Toast.error(e instanceof Error ? e.message : t('上传失败'));
    } finally {
      setBusy(false);
      if (items.length) { confirm(items); close(); }
    }
  };
  const choose = (kind: Media['type']) => { gallery(kind); close(); };
  return (
    <Modal visible width="min(440px, 94vw)" title={multiple ? t('添加素材') : t('更换素材')}
      footer={null} closable={!busy} maskClosable={!busy} closeOnEsc={!busy} onCancel={close}>
      <div className="sa-source">
        <span className="sa-status">{t('建议使用 1200 × 2340 的竖版图片或视频。')}</span>
        <div className="sa-line">
          {['upload', 'gallery', 'url'].map(key => <Button key={key} disabled={busy}
            theme={tab === key ? 'solid' : 'light'} onClick={() => setTab(key)}>
            {key === 'upload' ? t('本地上传') : key === 'gallery' ? t('素材库') : t('通过 URL 添加')}
          </Button>)}
        </div>
        {tab === 'upload' ? <label className="sa-drop" onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); void upload(e.dataTransfer.files); }}>
          <input type="file" accept="image/*,video/*" multiple={multiple} disabled={busy}
            onChange={e => { void upload(e.target.files); e.target.value = ''; }} />
          {busy ? <Spin /> : <IconPlus size="extra-large" />}
          {busy ? t('正在处理并上传') : t('点击选择或拖放文件到这里')}
          <small>{multiple ? t('支持批量添加图片和视频') : t('请选择一个文件')}</small>
          <small>{t('画质优先，目标 {size} KB，动图和视频保留原文件', { size: splashLimits.targetBytes / 1024 })}</small>
        </label> : tab === 'gallery' ? <div className="sa-line">
          <Button icon={<IconGallery />} onClick={() => choose('image')}>{t('图片')}</Button>
          <Button icon={<IconVideo />} onClick={() => choose('video')}>{t('视频')}</Button>
        </div> : <div className="sa-line">
          <select aria-label={t('素材类型')} value={type} onChange={e => setType(e.target.value === 'video' ? 'video' : 'image')}>
            <option value="image">{t('图片')}</option><option value="video">{t('视频')}</option>
          </select>
          <div className="sa-grow"><Input value={url} placeholder="https://" onChange={setUrl} /></div>
          <Button disabled={!url.trim()} theme="solid" onClick={() => {
            try {
              if (!['https:', 'http:'].includes(new URL(url.trim()).protocol)) throw new Error();
            } catch { return Toast.error(t('请输入正确的链接地址')); }
            confirm([{ url: url.trim(), type }]);
            close();
          }}>{t('确定')}</Button>
        </div>}
      </div>
    </Modal>
  );
}
