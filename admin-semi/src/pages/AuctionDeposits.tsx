import { useEffect, useState } from 'react';
import { Button, Input, Spin, Toast } from '@douyinfe/semi-ui';
import { ChevronDown, Copy, Gavel, RefreshCw, Search, SearchX, UserRound, Wallet } from 'lucide-react';
import { apiGet } from '../api';
import { ListPager } from '../framework/ListControls';
import { useI18n } from '../i18n';
import './auction-deposits.css';

interface DepositRow {
  depositId: number;
  itemId: number;
  itemTitle?: string;
  userId: number;
  username?: string;
  nickname?: string;
  amount?: string | number;
  status: number;
  statusName?: string;
  balanceLogId?: number;
  orderId?: number | null;
  penaltyAmount?: string | number;
  addTimeText?: string;
  handleTimeText?: string;
  remark?: string;
}

const statuses = ['全部状态', '冻结中', '已解冻', '已抵扣', '已扣罚', '部分扣罚后退回'];
const emptyIds = { userId: '', itemId: '' };
const initial = { ...emptyIds, status: 0, page: 1, size: 10 };
const currency = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function money(value: DepositRow['amount']) {
  return value == null || value === '' || !Number.isFinite(Number(value)) ? '—' : '¥' + currency.format(Number(value));
}

function RecordId({ value, label }: { value?: number | null; label: string }) {
  const { t } = useI18n();
  if (!value) return <>—</>;
  async function copy() {
    try {
      await navigator.clipboard.writeText(String(value));
      Toast.success(t('已复制'));
    } catch {
      Toast.error(t('复制失败，请手动复制'));
    }
  }
  return <button className="ad-copy" aria-label={t('复制') + label + ' ' + value} onClick={copy}>#{value}<Copy size={13} /></button>;
}

function Deposit({ row, open, toggle }: { row: DepositRow; open: boolean; toggle: () => void }) {
  const { t } = useI18n();
  const penalty = Number(row.penaltyAmount) > 0;
  const detailId = 'deposit-' + row.depositId;
  return (
    <article className={open ? 'ad-open' : ''}>
      <button className="ad-grid ad-row" onClick={toggle} aria-expanded={open} aria-controls={open ? detailId : undefined}>
        <span className="ad-item"><strong>{row.itemTitle || '—'}</strong><small>{t('拍品ID')} {row.itemId}</small></span>
        <span className="ad-member"><strong>{row.nickname || row.username || '—'}</strong><small>{t('会员ID')} {row.userId}</small></span>
        <span className="ad-amount">{money(row.amount)}{penalty && <small>{t('扣罚')} {money(row.penaltyAmount)}</small>}</span>
        <span className="ad-status" data-status={row.status}>{t(row.statusName || statuses[row.status] || '未知')}</span>
        <span className="ad-time">
          <span><span className="ad-label">{t('冻结时间')}</span>{row.addTimeText || '—'}</span>
          <small><span className="ad-label">{t('处理时间')}</span>{row.handleTimeText || (row.status === 1 ? t('待处理') : '—')}</small>
        </span>
        <ChevronDown className="ad-chevron" size={17} />
      </button>
      {open && <dl className="ad-details" id={detailId}>
        <div><dt>{t('流水号')}</dt><dd><RecordId label={t('流水号')} value={row.depositId} /></dd></div>
        <div><dt>{t('成交订单')}</dt><dd><RecordId label={t('成交订单')} value={row.orderId} /></dd></div>
        <div><dt>{t('余额流水号')}</dt><dd><RecordId label={t('余额流水号')} value={row.balanceLogId} /></dd></div>
        <div><dt>{t('扣罚金额')}</dt><dd>{money(row.penaltyAmount)}</dd></div>
        <div><dt>{t('拍品')}</dt><dd>{row.itemTitle || '—'}</dd></div>
        <div><dt>{t('会员')}</dt><dd>{[row.nickname, row.username].filter(Boolean).join(' · ') || '—'}</dd></div>
        <div className="ad-note"><dt>{t('备注')}</dt><dd>{row.remark || '—'}</dd></div>
      </dl>}
    </article>
  );
}

export default function AuctionDeposits() {
  const { t } = useI18n();
  const [ids, setIds] = useState(emptyIds);
  const [query, setQuery] = useState(initial);
  const [result, setResult] = useState<{ records: DepositRow[]; total: number }>();
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState<number>();
  const filtered = Boolean(query.userId || query.itemId || query.status);

  useEffect(() => {
    let active = true;
    setFailed(false);
    setExpanded(undefined);
    setResult(undefined);
    const { userId, itemId, status, page, size } = query;
    apiGet<{ records: DepositRow[]; total: number }>('/promotion/auction/deposit/list', {
      page, size, ...(userId && { userId }), ...(itemId && { itemId }), ...(status && { status }),
    }).then(data => {
      if (!active) return;
      const last = Math.max(1, Math.ceil(data.total / size));
      if (page > last) setQuery({ ...query, page: last });
      else setResult(data);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [query]);

  function search(status: number) {
    if (Object.values(ids).some(id => id && (!/^\d+$/.test(id) || Number(id) < 1 || Number(id) > 2147483647))) {
      Toast.warning(t('请输入有效的会员ID或拍品ID'));
      return;
    }
    setQuery({ ...query, ...ids, status, page: 1 });
  }
  function reset() {
    setIds(emptyIds);
    setQuery({ ...initial, size: query.size });
  }
  const refresh = () => setQuery({ ...query });
  const loading = !result && !failed;

  return (
    <section className="auction-deposits">
      <div className="ad-panel">
        <header className="ad-heading">
          <h1>{t('拍卖保证金流水')}</h1>
          <div className="ad-tabs" role="group" aria-label={t('状态')}>
            {statuses.map((label, status) => <button key={status} aria-pressed={query.status === status}
              onClick={() => search(status)}>{t(label)}</button>)}
          </div>
        </header>
        <form className="ad-tools" onSubmit={event => { event.preventDefault(); search(query.status); }}>
          {(['userId', 'itemId'] as const).map(field => {
            const label = field === 'userId' ? t('会员ID') : t('拍品ID');
            return <Input key={field} prefix={field === 'userId' ? <UserRound size={16} /> : <Gavel size={16} />}
              aria-label={label} placeholder={label} inputMode="numeric" showClear value={ids[field]}
              onChange={value => setIds({ ...ids, [field]: value.trim() })} />;
          })}
          <Button htmlType="submit" theme="solid" icon={<Search size={15} />}>{t('查询')}</Button>
          <Button type="tertiary" onClick={reset}>{t('重置')}</Button>
          <Button className="ad-refresh" type="tertiary" theme="borderless" aria-label={t('刷新')} title={t('刷新')}
            icon={<RefreshCw size={16} />} disabled={loading} onClick={refresh} />
        </form>
        <div className="ad-grid ad-head">
          <span>{t('拍品')}</span><span>{t('会员')}</span><span>{t('保证金')}</span>
          <span>{t('状态')}</span><span>{t('冻结时间')} / {t('处理时间')}</span>
        </div>
        <div aria-busy={loading}>
          {loading ? <div className="ad-message"><Spin /></div> : failed ?
            <div className="ad-message" role="alert">{t('加载失败')}<Button onClick={refresh}>{t('重试')}</Button></div> :
            result?.records.length ? result.records.map(row =>
              <Deposit key={row.depositId} row={row} open={expanded === row.depositId}
                toggle={() => setExpanded(expanded === row.depositId ? undefined : row.depositId)} />) :
            <div className="ad-message" role="status">{filtered ? <SearchX /> : <Wallet />}
              {filtered ? t('没有符合条件的流水') : t('暂无保证金流水')}
              {filtered && <Button onClick={reset}>{t('清空筛选')}</Button>}
            </div>}
        </div>
        {result && <ListPager page={query.page} pageSize={query.size} total={result.total}
          onChange={page => setQuery({ ...query, page })}
          onSizeChange={size => setQuery({ ...query, page: 1, size })} />}
      </div>
    </section>
  );
}
