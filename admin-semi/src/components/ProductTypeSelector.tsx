import { useEffect, useRef } from 'react';
import {
  Box,
  CookingPot,
  Cloud,
  KeyRound,
  BookOpen,
  CalendarDays,
  House,
  Gift,
  CreditCard,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
export const productTypeLabels: Record<number, string> = {
  1: '普通商品',
  2: '虚拟商品',
  3: '卡密商品',
  4: '付费内容',
  5: '预约到店',
  6: '上门服务',
  7: '实体礼品卡',
  8: '电子礼品卡',
  9: '餐饮菜品',
};
const icons = [Box, Cloud, KeyRound, BookOpen, CalendarDays, House, Gift, CreditCard, CookingPot];
const hints = [
  '快递、配送或自提',
  '链接、附件或上游货源',
  '本地卡券或上游发卡',
  '购买后查看或下载',
  '到店体验服务',
  '预约上门时段',
  '配送实体卡片',
  '在线领取卡号与卡密',
  '下单后进入后厨制作',
];
export function TypeIcon({ value }: { value: number }) {
  const Icon = icons[value - 1] || Box;
  return <Icon size={16} />;
}
export default function ProductTypeSelector({
  value,
  onChange,
  locked,
  close,
}: {
  value: number;
  onChange: (value: number) => void;
  locked: boolean;
  close: () => void;
}) {
  const { t } = useI18n(),
    ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('[aria-checked=true]:enabled')?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="pwTypeDialog"
      ref={ref}
      aria-label={t('商品类型')}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div>
        <header>
          <strong>{t('商品类型')}</strong>
          <button type="button" aria-label={t('关闭')} onClick={close}>
            <X size={18} />
          </button>
        </header>
        <p>{t(locked && ![1, 9].includes(value) ? '已保存的商品不能更改类型。' : '普通商品和餐饮菜品可互相转换，仅影响新订单。其他类型保存后不可更改。')}</p>
        <div className="pe-types" role="radiogroup" aria-label={t('商品类型')}>
          {[1, 9, 2, 3, 4, 5, 6, 7, 8].map((kind) => {
            const Icon = icons[kind - 1];
            return (
              <button
                type="button"
                role="radio"
                key={kind}
                value={kind}
                aria-checked={value === kind}
                disabled={locked && !([1, 9].includes(value) && [1, 9].includes(kind))}
                onClick={() => onChange(kind)}
              >
                <Icon size={22} />
                <span>
                  {t(productTypeLabels[kind])}
                  <small>{t(hints[kind - 1])}</small>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </dialog>
  );
}
