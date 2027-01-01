import { useState,type ReactNode } from 'react';
import { IconArrowLeft, IconArrowRight, IconClose, IconGallery, IconRefresh } from '@douyinfe/semi-icons';
import { useI18n } from '../i18n';
import GalleryPickerModal from './GalleryPickerModal';

interface ImageUploaderProps {
  value: string[];
  onChange: (next: string[]) => void;
  addLabel?: string;
  selectionOnly?: boolean;
  addIcon?: ReactNode;
  onAdd?: () => void;
  max?: number;
  single?: boolean;
  disabled?: boolean;
}

export default function ImageUploader({
  value,
  onChange,
  addLabel,
  addIcon,
  selectionOnly,
  onAdd,
  max = 9,
  single = false,
  disabled = false,
}: ImageUploaderProps) {
  const { t } = useI18n();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const limit = single ? 1 : max;
  const remaining = single ? 1 : limit - value.length;

  const remove = (index: number) => {
    onChange(value.filter((_, i) => i !== index));
  };

  const move = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= value.length || to >= value.length) return;
    const next = [...value];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };

  const resetDrag = () => {
    setDragIndex(null);
    setOverIndex(null);
  };

  return (
    <div className="image-uploader" data-single={single || undefined}>
      <div className="image-uploader-list">
        {value.map((url, index) => (
          <div
            className={[
              'image-uploader-item',
              !single && !disabled && value.length > 1 ? 'is-sortable' : '',
              index === 0 ? 'is-main' : '',
              dragIndex === index ? 'is-dragging' : '',
              overIndex === index && dragIndex !== index ? 'is-drop-target' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            key={`${url}-${index}`}
            draggable={!single && !disabled && value.length > 1}
            onDragStart={(event) => {
              if (single || disabled) return;
              setDragIndex(index);
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', String(index));
            }}
            onDragOver={(event) => {
              if (single || disabled || dragIndex === null) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setOverIndex(index);
            }}
            onDrop={(event) => {
              if (single || disabled || dragIndex === null) return;
              event.preventDefault();
              move(dragIndex, index);
              resetDrag();
            }}
            onDragEnd={resetDrag}
          >
            <img src={url} alt={t('图片 {index}', { index: index + 1 })} draggable={false} />
            {!single && index === 0 && <span className="image-main-badge">{t('主图')}</span>}
            {!disabled && <div className="image-uploader-actions">
              {single ? (
                <button type="button" className="image-replace" aria-label={t('更换图片')}
                  onClick={() => setPickerOpen(true)}>
                  <IconRefresh size="small" />{t('更换图片')}
                </button>
              ) : value.length > 1 && (
                <div className="image-order">
                  <button type="button" disabled={index === 0} title={t('向前移动')}
                    aria-label={t('向前移动') + ' ' + (index + 1)} onClick={() => move(index, index - 1)}>
                    <IconArrowLeft size="small" />
                  </button>
                  <button type="button" disabled={index === value.length - 1} title={t('向后移动')}
                    aria-label={t('向后移动') + ' ' + (index + 1)} onClick={() => move(index, index + 1)}>
                    <IconArrowRight size="small" />
                  </button>
                </div>
              )}
              <button
                type="button"
                className="is-danger"
                title={t('删除')}
                aria-label={t('删除') + ' ' + t('图片 {index}', { index: index + 1 })}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  remove(index);
                }}
              >
                <IconClose size="small" />
              </button>
            </div>}
          </div>
        ))}
        {value.length < limit && (
          <button
            type="button"
            disabled={disabled}
            className="image-uploader-add is-gallery"
            onClick={onAdd ?? (() => setPickerOpen(true))}
          >
            {addIcon ?? <IconGallery />}
            <span>{t(addLabel || '素材中心')}</span>
          </button>
        )}
      </div>
      {!single ? (
        <div className="image-uploader-tip">
          <span className="image-count">{value.length} / {limit}</span>
          {t(selectionOnly ? '首张为主图，拖动可排序。' : '支持 JPG / PNG / WebP / SVG，可拖动或使用箭头调整顺序。')}
        </div>
      ) : null}
      <GalleryPickerModal
        selectionOnly={selectionOnly}
        visible={pickerOpen}
        multiple={!single}
        limit={Math.max(remaining, 0)}
        onCancel={() => setPickerOpen(false)}
        onConfirm={(urls) => {
          if (disabled || !urls.length) {
            setPickerOpen(false);
            return;
          }
          const next = single ? [] : [...value];
          urls.forEach((url) => {
            if (next.length < limit && !next.includes(url)) next.push(url);
          });
          onChange(next);
          setPickerOpen(false);
        }}
      />
    </div>
  );
}
