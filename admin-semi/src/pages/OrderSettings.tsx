import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { InputNumber, Switch } from '@douyinfe/semi-ui';
import {
  CalendarClock, ClipboardList, Clock3, HandCoins, Headset, PackageCheck, ReceiptText,
  RotateCcw, ShieldCheck, ShoppingBag, Store, Truck, Wallet, type LucideIcon,
} from 'lucide-react';
import { useI18n } from '../i18n';
import './order-settings.css';

type Field = [key: string, label: string, hint: string, unit?: string, requires?: string];
type Group = [title: string, icon: LucideIcon, fields: Field[]];
type Tab = { title: string; icon: LucideIcon; groups: Group[] };
const tabs: Tab[] = [
  { title: '下单与履约', icon: ShoppingBag, groups: [
    ['订单处理', ClipboardList, [
      ['autoCancelOrderMinute', '未付款自动取消', '从提交订单开始计时，填 0 或留空表示不限时。', '分钟'],
      ['autoDeliveryDays', '发货后自动确认收货', '买家未主动确认时，系统将在发货后按此时限确认收货。', '天'],
      ['isGuestCheckout', '允许游客下单', '游客可凭手机号或邮箱结算，每单需设置查询密码。登录看价或认证看价时不可用。'],
      ['virtualOrderAutoDeliver', '虚拟商品自动发货', '买家付款后，系统自动发放虚拟商品。'],
    ]],
    ['预约与自提', CalendarClock, [
      ['orderRescheduleMaxCount', '每单改约上限', '预约和自提分别计次，填 0 关闭改约。', '次'],
      ['orderRescheduleDeadlineHours', '提前截止改约', '按原预约时段计算，填 0 表示开始前均可修改。', '小时', 'orderRescheduleMaxCount'],
    ]],
  ] },
  { title: '售后与退款', icon: Headset, groups: [
    ['售后审核', ShieldCheck, [
      ['afterSalesLimitDays', '售后申请期限', '从买家确认收货起计算，虚拟商品、卡密和付费内容等除外。', '天'],
      ['afterSalesReview', '人工审核售后', '关闭后，系统自动审核通过售后申请。'],
      ['autoReturnGoods', '超时自动同意退货', '卖家未及时处理时，自动同意买家的退货申请。', undefined, 'afterSalesReview'],
      ['autoReturnGoodsDays', '卖家处理时限', '从买家提交申请起计算。', '天', 'autoReturnGoods'],
      ['autoConfirmReceiptDays', '退货后自动确认售后', '从买家寄回商品起计算。', '天'],
      ['financialReview', '退款财务复核', '售后处理完成后，由财务复核并退款。关闭后，商家需自行处理线下退款。'],
      ['returnRestockEnabled', '退货回补库存', '商家确认收货后，按退回数量增加商品库存。'],
    ]],
    ['售后原因', ReceiptText, [
      ['afterSalesReasonEnabled', '要求选择原因', '买家申请售后或取消未付款订单时需选择原因。'],
      ['afterSalesReasonList', '可选原因', '最多 10 项，每项不超过 50 个字。'],
    ]],
  ] },
  { title: '订单权限', icon: ShieldCheck, groups: [
    ['平台管理员', ShieldCheck, [
      ['isPlatformCancelPaidOrder', '取消已付款订单的支付', '仅限待备货或待发货订单，款项将转入财务退款流程。'],
      ['isPlatformCancelDeliverOrder', '撤销发货', '允许平台管理员撤销发货，已填写的物流信息将被清空。'],
    ]],
    ['店铺后台', Store, [
      ['isShopCancelDeliverOrder', '撤销发货', '允许店铺撤销发货，已填写的物流信息将被清空。'],
    ]],
  ] },
  { title: '代客下单', icon: HandCoins, groups: [
    ['支付与抵扣', Wallet, [
      ['adminShoppingUsePoint', '使用积分', '允许平台代客下单时使用买家积分。'],
      ['adminShoppingUseBalance', '使用余额', '允许平台代客下单时使用买家余额。'],
    ]],
    ['跨店履约', Truck, [
      ['proxyCrossShopEnabled', '允许跨店履约', '可选择同体系其他门店履约，按履约门店价格计价，店员不可改价。'],
      ['proxyHallEnabled', '接单大厅', '由同体系门店抢单或派单，按下单店价格计价。', undefined, 'proxyCrossShopEnabled'],
      ['proxyHallTimeoutMinutes', '接单时限', '超过时限后按下方规则处理。', '分钟', 'proxyHallEnabled'],
      ['proxyHallFallback', '超时改派下单店', '关闭后，超时订单仍留在大厅等待接单。', undefined, 'proxyHallEnabled'],
    ]],
    ['跨店分成', HandCoins, [
      ['proxyPlatformRate', '平台', '修改仅影响新订单。', '%'],
      ['proxyShopRate', '下单门店', '订单完成后结算。', '%'],
      ['proxyFulfillRate', '履约门店', '未分配的份额及舍入差额归履约门店。', '%'],
    ]],
  ] },
];

type Props = {
  values: Record<string, unknown>;
  update: (key: string, value: unknown) => void;
  changed: Set<string>;
  reasons: ReactNode;
  resetVersion: number;
};

export default function OrderSettings({ values, update, changed, reasons, resetVersion }: Props) {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = root.current!;
    const reveal = (e: Event) => setActive(Number((e.target as HTMLElement).dataset.searchReveal));
    node.addEventListener('search-reveal', reveal);
    return () => node.removeEventListener('search-reveal', reveal);
  }, []);

  const enabled = (key: string) => Number(values[key]) > 0;
  const status = (key: string) => t(enabled(key) ? '已开启' : '已关闭');
  const amount = (key: string, unit: string) => values[key] == null || values[key] === ''
    ? t('未设置') : String(values[key]) + ' ' + t(unit);
  const rateKeys = ['proxyPlatformRate', 'proxyShopRate', 'proxyFulfillRate'];
  const incomplete = rateKeys.some(k => values[k] == null || values[k] === '');
  const rates = rateKeys.map(k => Number(values[k] || 0));
  const total = Number(rates.reduce((a, b) => a + b, 0).toFixed(8));
  const summaries: [LucideIcon, string, string][][] = [
    [
      [ShoppingBag, '提交订单', t(enabled('isGuestCheckout') ? '支持游客下单' : '需登录后下单')],
      [Clock3, '等待付款', enabled('autoCancelOrderMinute') ? t('{time}后自动取消', { time: amount('autoCancelOrderMinute', '分钟') }) : t('不限制付款时间')],
      [Truck, '商品发货', t(enabled('virtualOrderAutoDeliver') ? '虚拟商品自动发货' : '虚拟商品手动发货')],
      [PackageCheck, '确认收货', t('自动确认时限') + ' · ' + amount('autoDeliveryDays', '天')],
    ],
    [
      [ReceiptText, '申请售后', amount('afterSalesLimitDays', '天')],
      [ShieldCheck, '售后审核', t(enabled('afterSalesReview') ? '人工审核' : '自动审核')],
      [Wallet, '财务复核', status('financialReview')],
      [RotateCcw, '回补库存', status('returnRestockEnabled')],
    ],
    [
      [Wallet, '平台取消支付', status('isPlatformCancelPaidOrder')],
      [Truck, '平台撤销发货', status('isPlatformCancelDeliverOrder')],
      [Store, '店铺撤销发货', status('isShopCancelDeliverOrder')],
    ],
    [[HandCoins, '平台', amount(rateKeys[0], '%')], [Store, '下单门店', amount(rateKeys[1], '%')], [Truck, '履约门店', amount(rateKeys[2], '%')]],
  ];

  return (
    <div ref={root} className="order-settings">
      <nav aria-label={t('订单设置')}>
        {tabs.map(({ title, icon: Icon, groups }, i) => (
          <button key={title} type="button" aria-pressed={active === i} onClick={() => setActive(i)}>
            <Icon size={17} />{t(title)}
            {groups.some(([, , fields]) => fields.some(([key]) => changed.has(key))) && <i aria-label={t('未保存')} />}
          </button>
        ))}
      </nav>
      <div className="os-layout">
        {tabs.map(({ title, groups }, i) => (
          <div key={title} hidden={active !== i} data-search-reveal={i} className="os-groups">
            {groups.map(([name, Icon, fields]) => (
              <section key={name}>
                <h3><span><Icon size={18} /></span>{t(name)}</h3>
                {fields.map(([key, label, hint, unit, requires]) => {
                  const disabled = !!requires && (!enabled(requires)
                    || (requires === 'autoReturnGoods' && !enabled('afterSalesReview'))
                    || (requires === 'proxyHallEnabled' && !enabled('proxyCrossShopEnabled')));
                  const list = key === 'afterSalesReasonList';
                  const aria = t(name) + ' · ' + t(label);
                  return (
                    <div key={key} className={'os-row' + (list ? ' os-list' : '')}
                      data-search-target={'config:' + key} data-disabled={disabled} data-changed={changed.has(key)}>
                      <div><strong>{t(label)}</strong><p>{t(hint)}</p></div>
                      {list ? <div key={resetVersion}>{reasons}</div> : unit ? (
                        <InputNumber aria-label={aria} innerButtons min={0} max={unit === '%' ? 100 : undefined}
                          precision={['分钟', '次', '小时'].includes(unit) ? 0 : undefined}
                          disabled={disabled} value={String(values[key] ?? '')} suffix={t(unit)}
                          onChange={value => update(key, value === '' ? '' : Number(value))} />
                      ) : (
                        <Switch aria-label={aria} disabled={disabled} checked={enabled(key)}
                          onChange={next => update(key, Number(next))} />
                      )}
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
        ))}
        <aside>
          <header>
            <h3>{t(['订单流程', '售后流程', '权限概览', '分成预览'][active])}</h3>
            <p>{t('根据当前设置实时更新')}</p>
            <svg viewBox="0 0 104 82" fill="none" aria-hidden="true">
              <path d="M2 59 Q21 43 44 59 T100 40" stroke="currentColor" strokeDasharray="3 4" />
              <g stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
                <path d="M24 27 51 13 79 27 51 42Z" fill="var(--surface)" />
                <path d="M24 27 51 42V72L24 57Z" fill="var(--primary-soft)" />
                <path d="M51 42 79 27V57L51 72Z" fill="currentColor" fillOpacity=".24" />
                <path d="M35 21 62 36V47L69 43V32L42 18Z" fill="currentColor" />
                <path d="m30 49 10 5m-10-1 6 3" />
              </g>
              <circle cx="80" cy="55" r="13" fill="currentColor" stroke="var(--surface)" strokeWidth="3" />
              <path d="m74 55 4 4 8-9" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </header>
          <ol key={active}>
            {summaries[active].map(([Icon, label, value]) => (
              <li key={label}><span><Icon size={17} /></span><div><strong>{t(label)}</strong><p>{value}</p></div></li>
            ))}
          </ol>
          {active === 3 && <div className="os-total" role="status" data-error={incomplete || total > 100}>
            {incomplete ? t('请填写三方分成比例，不参与分成请填 0') : <>
            <div className="os-bar" aria-hidden="true">
              {rates.map((rate, index) => <span key={rateKeys[index]} style={{ width: rate + '%' }} />)}
            </div>
            {t('合计')} {total}% · {total > 100 ? t('比例不能超过 100%') : t('剩余 {n}% 归履约门店', { n: Number((100 - total).toFixed(8)) })}
            </>}
          </div>}
        </aside>
      </div>
    </div>
  );
}
