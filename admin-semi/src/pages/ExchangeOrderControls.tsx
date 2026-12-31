import { useState, type ReactNode } from 'react';
import { Button, Dropdown } from '@douyinfe/semi-ui';
import {
  ChevronDown, CircleCheck, Coins, Gift, ListFilter, PackageOpen, ReceiptText, Truck, Wallet,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { formatListAmount as money } from '../framework/valueFormat';
import type { ListOrder } from './orderListModel';
import './exchange-orders.css';

const primary = [
  { value: -1, label: '全部订单', count: 'allCount', icon: ReceiptText },
  { value: 0, label: '待支付', count: 'pendingCount', icon: Wallet },
  { value: 1, label: '待发货', count: 'confirmedCount', icon: PackageOpen },
  { value: 2, label: '已发货', count: 'processingCount', icon: Truck },
  { value: 5, label: '已完成', count: 'completedCount', icon: CircleCheck },
];
const secondary = [
  { value: 3, label: '已取消', count: 'cancelledCount' },
  { value: 4, label: '无效', count: 'invalidCount' },
  { value: -2, label: '已删除', count: 'deletedCount' },
];

export function ExchangeHeader({ active, counts, total, onChange, children }: {
  active: number;
  counts: Record<string, number>;
  total?: number;
  onChange: (status: number) => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const other = secondary.find(tab => tab.value === active);
  const countOf = (tab: { count: string; value: number }) =>
    (counts[tab.count] ?? (active === tab.value ? total : undefined))?.toLocaleString();
  return <>
    <header className="ex-heading">
      <span className="ex-brand"><Gift size={21}/></span>
      <h1>{t('积分订单')}</h1>
      <div className="ex-tools">
        <Dropdown trigger="custom" visible={open} position="bottomRight"
          onClickOutSide={() => setOpen(false)} closeOnEsc onEscKeyDown={() => setOpen(false)} render={<Dropdown.Menu>
          {secondary.map(tab => <Dropdown.Item key={tab.value} active={active === tab.value} onClick={() => { setOpen(false); onChange(tab.value); }}>
            <span className="ex-option">{t(tab.label)}<span>{countOf(tab)}</span></span>
          </Dropdown.Item>)}
        </Dropdown.Menu>}>
          <Button aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} theme="borderless" type={other ? 'primary' : 'tertiary'} icon={<ListFilter size={16}/>}>
            {other ? t(other.label) : t('其他状态')}<ChevronDown size={14}/>
          </Button>
        </Dropdown>
        {children}
      </div>
    </header>
    <nav className="ex-stats" aria-label={t('订单状态')}>
      {primary.map(tab => <button key={tab.value} type="button" data-status={tab.value}
        aria-pressed={tab.value === active} onClick={() => onChange(tab.value)}>
        <span className="ex-symbol"><tab.icon size={20}/></span>
        <span className="ex-stat-label">{t(tab.label)}</span>
        <strong>{countOf(tab) ?? '—'}</strong>
      </button>)}
    </nav>
  </>;
}

export interface ExchangeAmounts {
  usePoints?: number;
  pointsAmount?: number | string;
  taxRateAmount?: number | string;
}

export function ExchangeAmount({ row }: { row: ListOrder & ExchangeAmounts }) {
  const { t } = useI18n();
  return <div className="dl-cell dl-amount ex-amount">
    <strong><Coins size={16}/>{row.usePoints?.toLocaleString() ?? '—'} <span>{t('积分')}</span></strong>
    <details>
      <summary title={t('金额明细')}>{money(row.totalAmount)}<ChevronDown size={13}/></summary>
      <dl>
        {[
          ['积分抵扣', row.pointsAmount], ['运费', row.shippingFee],
          ['税费', row.taxRateAmount], ['已支付', row.paidAmount],
        ].map(([label, amount]) => amount != null && <div key={label}>
          <dt>{t(String(label))}</dt><dd>{money(amount)}</dd>
        </div>)}
      </dl>
    </details>
  </div>;
}
