import { useState } from 'react';
import { ImagePlus, RefreshCw, X } from 'lucide-react';
import { useI18n } from '../i18n';
import GalleryPickerModal from './GalleryPickerModal';

export default function TransparentPicture({
  value,
  onChange,
}: {
  value: string;
  onChange: (url: string) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className="pw-transparent">
      <button
        type="button"
        className="pw-cutout"
        aria-label={t(value ? '更换透明图' : '添加透明图')}
        onClick={() => setOpen(true)}
      >
        {value ? (
          <>
            <img src={value} alt={t('透明图')} />
            <span>
              <RefreshCw size={13} />
              {t('更换')}
            </span>
          </>
        ) : (
          <>
            <ImagePlus size={22} />
            <span>{t('添加透明图')}</span>
          </>
        )}
      </button>
      {value && (
        <button
          type="button"
          className="pw-remove-pic"
          aria-label={t('移除透明图')}
          onClick={() => onChange('')}
        >
          <X size={14} />
        </button>
      )}
      {open && (
        <GalleryPickerModal
          selectionOnly
          visible
          multiple={false}
          mediaType="image"
          onCancel={() => setOpen(false)}
          onConfirm={(urls) => {
            if (urls[0]) onChange(urls[0]);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}
