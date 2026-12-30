import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Switch } from '@douyinfe/semi-ui';
import {
  ArrowUpRight, Banknote, Barcode, Check, CircleDollarSign, Coins, CreditCard,
  Globe2, Info, Package, Plus, Printer, ReceiptText, ScanLine, Store, Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useI18n } from '../i18n';
import './pos-order-settings.css';

const sections = [
  { title: '收款规则', icon: CreditCard, keys: ['defaultCollectionMethod', 'autoEraseZero', 'autoDeductionPoints'] },
  { title: '小票打印', icon: Printer, keys: ['autoPrintOnlineOrder', 'autoPrintOfflineOrder'] },
  { title: '商品与备注', icon: Package, keys: ['posProductSource', 'autoAddCartAfterScan', 'shopCommonRemarks'] },
];
const payments = [
  { id: 1, title: '现金支付', icon: Banknote },
  { id: 2, title: '扫码支付', icon: ScanLine },
  { id: 3, title: '余额支付', icon: Wallet },
  { id: 4, title: '积分支付', icon: Coins },
];
const sources = ['全部商品', '门店自建', '平台分配', '供应商商品'];
const suggestions = ['打包带走', '无需餐具', '开具发票', '稍后自取'];
const cents = (amount: number) => '¥' + (amount / 100).toFixed(2);
export const cashierDefaults = {
  autoEraseZero: 0, autoDeductionPoints: 0, defaultCollectionMethod: 1, autoAddCartAfterScan: 1,
  autoPrintOnlineOrder: 1, autoPrintOfflineOrder: 1, posProductSource: [0], shopCommonRemarks: [],
};

type Props = {
  values: Record<string, unknown>;
  changed: Set<string>;
  update: (key: string, value: unknown) => void;
  resetVersion: number;
};

function Remarks({ remarks, onChange }: { remarks: string[]; onChange: (items: string[]) => void }) {
  const { t } = useI18n();
  const [text, setText] = useState(remarks.join('\n'));
  const input = useRef<HTMLTextAreaElement>(null);
  const edit = (value: string) => {
    setText(value);
    onChange(value.split(/\r?\n/).map(line => line.trim()).filter(Boolean));
  };
  return <>
    <label htmlFor="pos-remarks">{t('店铺常用备注')}<small>{t('{count} 条', { count: remarks.length })}</small></label>
    <textarea id="pos-remarks" rows={3} ref={input} value={text} placeholder={t('每行输入一条备注，也可以点击下方示例添加')}
      onChange={event => edit(event.target.value)} onBlur={() => setText(remarks.join('\n'))} />
    <div className="pos-pref-examples">{suggestions.map(item => {
      const label = t(item);
      const selected = remarks.includes(label);
      return <button type="button" key={item} disabled={selected} onClick={() => {
        edit([...remarks, label].join('\n'));
        input.current?.focus();
      }}>{selected ? <Check size={13} /> : <Plus size={13} />}{label}</button>;
    })}</div>
  </>;
}

export default function PosOrderSettings({ values, changed, update, resetVersion }: Props) {
  const { t } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [online, setOnline] = useState(false);
  const [noteIndex, setNoteIndex] = useState(0);
  const enabled = (key: string) => Number(values[key]) === 1;
  const payment = payments.find(item => item.id === Number(values.defaultCollectionMethod));
  const selected = Array.isArray(values.posProductSource) ? values.posProductSource.map(Number) : [];
  const remarks: string[] = Array.isArray(values.shopCommonRemarks) ? values.shopCommonRemarks.map(String) : [];
  const currentNote = noteIndex < remarks.length ? noteIndex : 0;
  const note = remarks[currentNote];
  const print = enabled(online ? 'autoPrintOnlineOrder' : 'autoPrintOfflineOrder');
  const points = enabled('autoDeductionPoints') ? 200 : 0;
  const rounding = enabled('autoEraseZero') ? 80 : 0;
  const onlinePreview = active === 1 && online;
  const total = onlinePreview ? 3680 : 3680 - points - rounding;

  useLayoutEffect(() => {
    const node = root.current!;
    const reveal = (event: Event) => setActive(Number((event.target as HTMLElement).dataset.searchReveal));
    node.addEventListener('search-reveal', reveal);
    return () => node.removeEventListener('search-reveal', reveal);
  }, []);

  const field = (key: string, children: ReactNode, className = '') => (
    <div key={key} className={'pos-pref-field ' + className} data-search-target={'config:' + key}
      data-modified={changed.has(key) || undefined}>{children}</div>
  );
  const toggle = (key: string, label: string, hint: string, Icon: LucideIcon, off = 0) =>
    field(key, <>
      <span className="pos-pref-icon"><Icon size={19} /></span>
      <div><strong>{t(label)}</strong><p>{t(hint)}</p></div>
      <Switch aria-label={t(label)} checked={enabled(key)} onChange={next => {
        if (key === 'autoPrintOnlineOrder' || key === 'autoPrintOfflineOrder') setOnline(key === 'autoPrintOnlineOrder');
        update(key, next ? 1 : off);
      }} />
    </>, 'pos-pref-toggle');
  const panel = (index: number) => ({
    role: 'tabpanel', id: 'pos-pref-panel-' + index, 'aria-labelledby': 'pos-pref-tab-' + index,
    hidden: active !== index, 'data-search-reveal': index, className: 'pos-pref-panel',
  });

  function selectSource(id: number) {
    // 0 表示不限来源，不能与某个独立来源同时提交。
    if (id === 0) return update('posProductSource', [0]);
    const next = selected.filter(value => value !== 0 && value !== id);
    if (!selected.includes(id)) next.push(id);
    if (next.length) update('posProductSource', next.sort((a, b) => a - b));
  }

  return <div ref={root} className="pos-pref">
    <div className="pos-pref-tabs" role="tablist" aria-label={t('收银设置')}>
      {sections.map(({ title, icon: Icon, keys }, index) => (
        <button key={title} type="button" role="tab" id={'pos-pref-tab-' + index}
          aria-controls={'pos-pref-panel-' + index} aria-selected={active === index}
          tabIndex={active === index ? 0 : -1} onClick={() => setActive(index)}
          onKeyDown={event => {
            const next = { ArrowRight: (index + 1) % 3, ArrowLeft: (index + 2) % 3, Home: 0, End: 2 }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            setActive(next);
            root.current?.querySelector<HTMLElement>('#pos-pref-tab-' + next)?.focus();
          }}>
          <Icon size={17} />{t(title)}
          {keys.some(key => changed.has(key)) && <i aria-label={t('未保存')} />}
        </button>
      ))}
    </div>
    <div className="pos-pref-body">
      <section {...panel(0)}>
        {field('defaultCollectionMethod', <>
          <h3 id="pos-pref-method">{t('默认收款方式')}</h3>
          <p>{t('进入结算页时优先选用，收银员可按顾客需求切换。')}</p>
          <div className="pos-pref-methods" role="group" aria-labelledby="pos-pref-method">
            {payments.map(({ id, title, icon: Icon }) => (
              <button type="button" key={id} aria-pressed={payment?.id === id} onClick={() => update('defaultCollectionMethod', id)}>
                <Icon size={25} strokeWidth={1.75} />{t(title)}
                {payment?.id === id && <span><Check size={11} strokeWidth={3} /></span>}
              </button>
            ))}
          </div>
        </>, 'pos-pref-method')}
        {toggle('autoEraseZero', '店内收银自动抹零', '结算时自动向下抹除应收金额的零头。', CircleDollarSign)}
        {toggle('autoDeductionPoints', '收银积分自动抵扣', '会员购买支持抵扣的商品时，自动使用可用积分。', Coins)}
      </section>
      <section {...panel(1)}>
        <h3>{t('自动打印小票')}</h3>
        <p>{t('分别设置商城订单和门店订单的打印规则。')}</p>
        <div className="pos-pref-print">
          {toggle('autoPrintOnlineOrder', '线上订单自动打印', '为商城线上订单自动打印小票。', Globe2, 2)}
          {toggle('autoPrintOfflineOrder', '线下订单自动打印', '为门店收银订单自动打印小票。', Store, 2)}
        </div>
        <div className="pos-pref-tip">
          <Info size={16} /><span>{t('启用前请先配置打印机与纸张。')}</span>
          <a href="?page=posReceiptPrint" target="_blank" rel="noopener noreferrer">{t('小票打印设置')}<ArrowUpRight size={14} /></a>
        </div>
      </section>
      <section {...panel(2)}>
        {field('posProductSource', <>
          <h3 id="pos-pref-source">{t('商品来源')}</h3>
          <p>{t('选择收银机可添加的商品。指定来源可多选，至少保留一项。')}</p>
          <div className="pos-pref-sources" role="group" aria-labelledby="pos-pref-source">
            {sources.map((label, index) => {
              const on = selected.includes(index);
              return <button type="button" key={label} aria-pressed={on} disabled={on && selected.length === 1}
                onClick={() => selectSource(index)}><span>{on && <Check size={12} strokeWidth={3} />}</span>{t(label)}</button>;
            })}
          </div>
        </>)}
        {toggle('autoAddCartAfterScan', '扫码自动加入购物车', '扫码枪读取商品条码并回车后，直接加入购物车。', Barcode)}
        {field('shopCommonRemarks', <Remarks key={resetVersion} remarks={remarks}
          onChange={items => {
            const edited = items.findIndex((item, index) => remarks[index] !== item);
            setNoteIndex(edited < 0 ? 0 : edited);
            update('shopCommonRemarks', items);
          }} />, 'pos-pref-remarks')}
      </section>
      <aside className="pos-pref-preview">
        <div className="pos-pref-caption"><ReceiptText size={17} />{t('收银预览')}<small>{t('示例订单')}</small></div>
        {active === 1 && <div className="pos-pref-channels" role="group" aria-label={t('预览订单来源')}>
          {[false, true].map((value, i) => <button key={i} type="button" aria-pressed={online === value}
            onClick={() => setOnline(value)}>{t(value ? '线上订单' : '线下订单')}</button>)}
        </div>}
        <div className="pos-pref-printer">
          <div className="pos-pref-ticket" aria-live="polite">
            <div className="pos-pref-store"><Store size={17} />{t(onlinePreview ? '商城线上订单' : '门店收银小票')}</div>
            <div className="pos-pref-item"><span>{t('手冲咖啡')} × 1</span><span>¥24.00</span></div>
            <div className="pos-pref-item"><span>{t('黄油可颂')} × 1</span><span>¥12.80</span></div>
            {!onlinePreview && <>
              {points > 0 && <div className="pos-pref-item discount"><span>{t('积分抵扣')}</span><span>−{cents(points)}</span></div>}
              {rounding > 0 && <div className="pos-pref-item discount"><span>{t('自动抹零')}</span><span>−{cents(rounding)}</span></div>}
            </>}
            <div className="pos-pref-total"><span>{t('应收金额')}</span><b>{cents(total)}</b></div>
            {active === 1 ? <div className="pos-pref-item"><span>{t('自动打印')}</span><strong>{t(print ? '已开启' : '已关闭')}</strong></div>
              : <div className="pos-pref-item"><span>{t('收款方式')}</span><strong>{t(payment?.title ?? '未选择')}</strong></div>}
            {active === 2 && note && <div className="pos-pref-note">{t('备注')} · {note}</div>}
            <div className="pos-pref-barcode" aria-hidden="true" />
          </div>
        </div>
        {active === 2 && remarks.length > 1 && <div className="pos-pref-samples">
          <button type="button" onClick={() => setNoteIndex((currentNote + 1) % remarks.length)}>{t('切换备注')} · {currentNote + 1}/{remarks.length}</button>
        </div>}
        <p>{t(active === 0 ? '示例按整元抹零，积分可抵 2 元。实际金额以收银台为准。'
          : active === 1 ? '切换订单来源查看打印状态，不会触发实际打印。' : '常用备注会在收银时供店员选择。')}</p>
      </aside>
    </div>
  </div>;
}
