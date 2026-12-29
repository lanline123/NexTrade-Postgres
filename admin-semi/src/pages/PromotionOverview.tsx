import React, { useEffect, useState } from 'react';
import { Input, Spin } from '@douyinfe/semi-ui';
import {
  Archive, ArrowUpRight, CalendarCheck, Check, ChevronRight, Clock3, Gift, Megaphone,
  PackageOpen, Percent, RefreshCw, Search, Ticket, Timer, Wallet, Zap,
} from 'lucide-react';
import { apiGet } from '../api';
import { ListPager } from '../framework/ListControls';
import { useI18n } from '../i18n';
import './PromotionOverview.css';

const periods = [
  { id: 1, name: '进行中活动', icon: Megaphone, tone: '#3468ea' },
  { id: 2, name: '7天内到期', icon: Clock3, tone: '#e58a21' },
  { id: 3, name: '已结束活动', icon: Archive, tone: '#8060da' },
];

const shortcuts = [
  { name: '优惠券', tip: '发放店铺优惠券', icon: Ticket, tone: '#5365e9', page: 'couponManage' },
  { name: '限时秒杀', tip: '设置限时抢购', icon: Zap, tone: '#ef6451', page: 'seckillManage' },
  { name: '满减', tip: '按金额或件数立减', icon: Percent, tone: '#168e85', page: 'fullReductionManage' },
  { name: '满送', tip: '满足条件赠送好礼', icon: Gift, tone: '#df528c', page: 'rewardGiftManage' },
  { name: '限时折扣', tip: '设置商品折扣时段', icon: Timer, tone: '#d6810f', page: 'limitdiscountManage' },
  { name: '日历签到', tip: '配置每日签到奖励', icon: CalendarCheck, tone: '#865adc', page: 'signInSettingManage', admin: true },
  { name: '赠品', tip: '管理可赠送的商品', icon: PackageOpen, tone: '#3484d9', page: 'productGiftManage' },
  { name: '余额充值', tip: '设置店铺充值方案', icon: Wallet, tone: '#129970', page: 'rechargeSettingManage', admin: true },
];

const types = [
  ['全部', ''], ['秒杀', '1'], ['优惠券', '2'], ['限时折扣', '6'],
  ['满减 / 满折', '3,4'], ['满赠', '5'], ['拼团', '7'], ['抽奖', '8'],
];
const destinations: Record<number, string> = {
  1: 'seckillManage', 2: 'couponManage', 3: 'fullReductionManage', 4: 'fullReductionManage',
  5: 'rewardGiftManage', 6: 'limitdiscountManage', 7: 'grouponPromotionManage', 8: 'lotteryManage',
};

interface Activity {
  promotionId: number;
  promotionName: string;
  type: number;
  typeText: string;
  startTime: number;
  endTime: number;
}
interface Result { records: Activity[]; total: number }
const listApi = '/promotion/promotion/list';
const toneStyle = (tone: string) => ({ '--tone': tone } as React.CSSProperties);

function linkTo(page: string) {
  return {
    href: '?page=' + page,
    onClick(event: React.MouseEvent<HTMLAnchorElement>) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
      event.preventDefault();
      window.dispatchEvent(new CustomEvent('admin-navigate', { detail: { page } }));
    },
  };
}

function dateLabel(seconds: number) {
  if (!seconds) return '—';
  const date = new Date(seconds * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
    + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

async function getCounts(admin: boolean) {
  // The aggregate endpoint counts all shops. For shop accounts use tenant-filtered totals.
  if (!admin) {
    return Promise.all(periods.map(({ id }) =>
      apiGet<Result>(listApi, { timeType: id, page: 1, size: 1 }).then(data => data.total)));
  }
  const data = await apiGet<Record<string, number>>('/promotion/promotion/getPromotionCount');
  return periods.map(({ id }) => data['timeType' + id + 'Count']);
}

export function PromotionOverview() {
  const { t } = useI18n();
  const admin = localStorage.getItem('adminType') === 'admin';
  const [counts, setCounts] = useState<number[]>([]);
  const [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState({ timeType: 1, type: '', keyword: '', page: 1, size: 10 });
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const loading = !result && !error;
  const period = periods.find(item => item.id === query.timeType);
  const filter = (next: Partial<typeof query>) => setQuery(old => ({ ...old, page: 1, ...next }));
  const refresh = () => setRevision(value => value + 1);

  useEffect(() => {
    let current = true;
    getCounts(admin).then(values => {
      if (current) setCounts(values);
    }).catch(() => { if (current) setCounts([]); });
    return () => { current = false; };
  }, [admin, revision]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (draft.trim() !== query.keyword) filter({ keyword: draft.trim() });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [draft, query.keyword]);

  useEffect(() => {
    let current = true;
    setError(false);
    setResult(undefined);
    apiGet<Result>(listApi, query).then(data => {
      if (!current) return;
      if (query.page > 1 && !data.records.length) {
        filter({ page: Math.max(1, Math.ceil(data.total / query.size)) });
      } else setResult(data);
    }).catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [query, revision]);

  return (
    <div className="promo-overview">
      <div className="po-metrics">
        {periods.map(({ id, name, icon: Icon, tone }, index) => (
          <button key={id} style={toneStyle(tone)} aria-pressed={query.timeType === id}
            onClick={() => filter({ timeType: id === query.timeType ? 0 : id })}>
            <span>{t(name)}</span>
            <strong>{counts[index]?.toLocaleString() ?? '—'}</strong>
            <i aria-hidden="true"><Icon size={36} strokeWidth={1.8} /></i>
            {query.timeType === id && <Check className="po-check" size={14} aria-hidden="true" />}
          </button>
        ))}
      </div>

      <section className="po-panel">
        <header>
          <h2>{t('商家常用')}</h2>
          <button className="po-toggle" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
            {t(collapsed ? '展开' : '收起')}<ChevronRight size={15} />
          </button>
        </header>
        {!collapsed && <div className="po-links">
          {shortcuts.filter(item => admin || !item.admin).map(({ name, tip, page, icon: Icon, tone }) => (
            <a key={page} {...linkTo(page)} style={toneStyle(tone)}>
              <i><Icon size={22} /></i>
              <span><b>{t(name)}</b><small>{t(tip)}</small></span>
              <ArrowUpRight size={16} />
            </a>
          ))}
        </div>}
      </section>

      <section className="po-panel po-records">
        <header>
          <h2>{t('活动记录')}<small>{t(period?.name ?? '全部时间')}</small></h2>
          <div className="po-tools">
            <Input prefix={<Search size={16} />} placeholder={t('搜索活动名称')} aria-label={t('活动名称')}
              showClear value={draft} onChange={setDraft} onEnterPress={() => filter({ keyword: draft.trim() })} />
            <button title={t('刷新')} aria-label={t('刷新')} disabled={loading} onClick={refresh}><RefreshCw size={16} /></button>
          </div>
        </header>
        <div className="po-types" role="group" aria-label={t('活动类型')}>
          {types.map(([name, type]) => (
            <button key={type} aria-pressed={query.type === type} onClick={() => filter({ type })}>{t(name)}</button>
          ))}
        </div>
        <div aria-busy={loading} aria-live="polite">
          {loading ? <div className="po-empty"><Spin /></div> : error ? (
            <div className="po-empty">{t('加载失败')}<button onClick={refresh}>{t('重试')}</button></div>
          ) : !result?.records.length ? (
            <div className="po-empty"><PackageOpen size={32} />{t('暂无符合条件的活动')}
              <button onClick={() => { setDraft(''); filter({ keyword: '', type: '', timeType: 0 }); }}>{t('查看全部活动')}</button>
            </div>
          ) : (
            <>
              <table>
                <thead><tr>{['活动名称', '活动类型', '活动时间', '状态', '操作'].map(label =>
                  <th key={label}>{t(label)}</th>)}</tr></thead>
                <tbody>
                  {result.records.map(row => {
                    const now = Math.floor(Date.now() / 1000);
                    const ended = row.endTime > 0 && row.endTime < now;
                    const future = row.startTime > now;
                    const page = destinations[row.type];
                    return <tr key={row.promotionId}>
                      <td>{row.promotionName || '—'}</td>
                      <td>{row.typeText || '—'}</td>
                      <td>{!row.startTime && !row.endTime ? t('长期有效') :
                        <>{dateLabel(row.startTime)} <wbr />– {dateLabel(row.endTime)}</>}</td>
                      <td><span className="po-status" style={toneStyle(ended ? '#818899' : future ? '#c78013' : '#11986e')}>
                        {t(ended ? '已结束' : future ? '未开始' : '进行中')}
                      </span></td>
                      <td>{page ? <a {...linkTo(page)}>{t('查看')}<ChevronRight size={14} /></a> : '—'}</td>
                    </tr>;
                  })}
                </tbody>
              </table>
              <ListPager page={query.page} pageSize={query.size} total={result.total}
                onChange={page => filter({ page })} onSizeChange={size => filter({ size })} />
            </>
          )}
        </div>
      </section>
    </div>
  );
}
