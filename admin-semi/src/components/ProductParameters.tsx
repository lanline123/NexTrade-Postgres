import { useState } from 'react';
import { Button, Input } from '@douyinfe/semi-ui';
import { ArrowLeft, ArrowRight, ImagePlus, Plus, Replace, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n';
import GalleryPickerModal from './GalleryPickerModal';
import type { Fields } from './productEditorModel';
import './ProductParameters.css';

interface Props {
  rows: Fields[];
  images: string[];
  onImages: (urls: string[]) => void;
  onRows: (rows: Fields[]) => void;
  onPreview: (index?: number) => void;
}

export default function ProductParameters({ rows, images, onImages, onRows, onPreview }: Props) {
  const { t } = useI18n();
  const [picker, pick] = useState<number>();
  const [drag, setDrag] = useState<number>();
  const [over, setOver] = useState<number>();
  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= images.length) return;
    const next = [...images];
    next.splice(to, 0, ...next.splice(from, 1));
    onImages(next);
    onPreview(to);
  }
  return (
    <div className="pw-parameters">
      <div className="pp-head">
        <strong>{t('参数图片')}</strong>
        <small>{t('按顺序连续展示在参数表上方')}</small>
      </div>
      <div className="pp-images">
        {images.map((url, i) => (
          <div
            className="pp-image"
            key={url + i}
            draggable
            data-over={over === i}
            onDragStart={(e) => {
              setDrag(i);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', String(i));
            }}
            onDragOver={(e) => {
              if (drag !== undefined) {
                e.preventDefault();
                setOver(i);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (drag !== undefined) move(drag, i);
              setDrag(undefined);
              setOver(undefined);
            }}
            onDragEnd={() => {
              setDrag(undefined);
              setOver(undefined);
            }}
          >
            <button type="button" className="pp-pic" onClick={() => onPreview(i)}>
              <img draggable={false} src={url} alt={t('参数图片') + ' ' + (i + 1)} />
              <span>{String(i + 1).padStart(2, '0')}</span>
            </button>
            <div className="pp-tools">
              <button
                type="button"
                title={t('向前移动')}
                disabled={!i}
                onClick={() => move(i, i - 1)}
              >
                <ArrowLeft size={14} />
              </button>
              <button
                type="button"
                title={t('向后移动')}
                disabled={i === images.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowRight size={14} />
              </button>
              <button type="button" title={t('换图')} onClick={() => pick(i)}>
                <Replace size={14} />
              </button>
              <button
                type="button"
                title={t('移除')}
                onClick={() => onImages(images.filter((_, idx) => idx !== i))}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}
        <button type="button" className="pp-add" onClick={() => pick(-1)}>
          <ImagePlus size={22} />
          <strong>{t('从素材中心选择')}</strong>
          {!images.length && <small>{t('可多选尺寸图、结构图或参数长图')}</small>}
        </button>
      </div>
      <div className="pp-head">
        <strong>{t('产品参数')}</strong>
        <small>
          {rows.length} {t('项')}
        </small>
        <Button
          theme="borderless"
          icon={<Plus size={15} />}
          onClick={() => onRows([...rows, { attrName: '', attrValue: '' }])}
        >
          {t('添加参数')}
        </Button>
      </div>
      {rows.length > 0 && (
        <div className="pp-table">
          <div className="pp-row">
            <span>{t('参数名')}</span>
            <span>{t('参数值')}</span>
          </div>
          {rows.map((row, i) => (
            <div className="pp-row" key={i}>
              {['attrName', 'attrValue'].map((key, j) => (
                <Input
                  key={key}
                  aria-label={t(j ? '参数值' : '参数名') + ' ' + (i + 1)}
                  value={row[key]}
                  placeholder={t(j ? '例如 2700K–5700K' : '例如 色温范围')}
                  onChange={(value) =>
                    onRows(rows.map((item, k) => (k === i ? { ...item, [key]: value } : item)))
                  }
                  onBlur={() => onPreview()}
                />
              ))}
              <Button
                type="tertiary"
                theme="borderless"
                aria-label={t('删除参数') + ' ' + (i + 1)}
                icon={<Trash2 size={15} />}
                onClick={() => onRows(rows.filter((_, k) => k !== i))}
              />
            </div>
          ))}
        </div>
      )}
      {picker !== undefined && (
        <GalleryPickerModal
          visible
          selectionOnly
          multiple={picker < 0}
          limit={picker < 0 ? 200 : 1}
          onCancel={() => pick(undefined)}
          onConfirm={(urls) => {
            if (urls.length) {
              const next = [...images];
              const index = picker < 0 ? next.length : picker;
              next.splice(index, picker < 0 ? 0 : 1, ...urls);
              onImages(next);
              onPreview(index);
            }
            pick(undefined);
          }}
        />
      )}
    </div>
  );
}
