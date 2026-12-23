import {
  IconBookOpenStroked, IconCalendarClockStroked, IconCartStroked, IconCloudStroked,
  IconCreditCardStroked, IconGiftStroked, IconHomeStroked, IconKeyStroked,
} from '@douyinfe/semi-icons';
import { useI18n } from '../i18n';

export const productTypeLabels: Record<number, string> = {
  1: '普通商品', 2: '虚拟商品', 3: '卡密商品', 4: '付费内容',
  5: '预约到店', 6: '上门服务', 7: '实体礼品卡', 8: '电子礼品卡',
};

const kinds = [
  { id: 1, icon: IconCartStroked, hint: '快递、配送或自提' },
  { id: 2, icon: IconCloudStroked, hint: '链接、附件或上游货源' },
  { id: 3, icon: IconKeyStroked, hint: '本地卡券或上游发卡' },
  { id: 4, icon: IconBookOpenStroked, hint: '购买后查看或下载' },
  { id: 5, icon: IconCalendarClockStroked, hint: '预约后到店消费' },
  { id: 6, icon: IconHomeStroked, hint: '预约后上门服务' },
  { id: 7, icon: IconGiftStroked, hint: '配送实体卡片' },
  { id: 8, icon: IconCreditCardStroked, hint: '在线领取卡号和卡密' },
];

export default function ProductTypeSelector({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const { t } = useI18n();
  return <div className="pe-types" role="radiogroup" aria-label={t('商品类型')}>
    {kinds.map(({ id, icon: Icon, hint }) => <button key={id} type="button" role="radio" aria-checked={value === id}
      onClick={() => onChange(id)}>
      <Icon size="large" />
      <span>{t(productTypeLabels[id])}<small>{t(hint)}</small></span>
    </button>)}
  </div>;
}
