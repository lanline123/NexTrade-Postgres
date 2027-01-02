import { useEffect, useState } from 'react';
import { Button, Input, Modal, Spin, TextArea, Toast } from '@douyinfe/semi-ui';
import { Ban, Check, Gavel, RefreshCw, Search, SearchX, ShieldCheck } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import { ListPager } from '../framework/ListControls';
import './auction-breaches.css';

interface Member {
  userId: number;
  username?: string;
  nickname?: string;
}
interface Breach extends Member {
  breachId: number;
  itemTitle: string;
  orderId: number;
  depositAmount: string | number;
  penaltyAmount: string | number;
  breachTimeText: string;
  waived: number;
  waiveReason: string;
  breachCount: number;
}
interface Restriction extends Member {
  banId: number;
  banType: number;
  endTime: number;
  endTimeText: string;
  reason: string;
  status: number;
  addTimeText: string;
}

type Action = { kind: 'waive'; row: Breach } | { kind: 'unban'; row: Restriction } | { kind: 'ban' };
const base = '/promotion/auction/';
const size = 10;
const money = (value: string | number) => value == null ? '—' :
  Number(value).toLocaleString('zh-CN', { style: 'currency', currency: 'CNY' });
const nameOf = (row: Member) => row.nickname || row.username || '—';
const validId = (id: string) => /^\d+$/.test(id) && Number(id) > 0 && Number(id) <= 2147483647;

function useRecords<T>(path: string, userId: string, revision: number) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ records: T[]; total: number }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    setData(undefined);
    apiGet<{ records: T[]; total: number }>(base + path + '/list', { page, size, ...(userId && { userId }) })
      .then(result => {
        if (!active) return;
        const last = Math.max(1, Math.ceil(result.total / size));
        if (page > last) setPage(last);
        else setData(result);
      })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [path, userId, page, revision]);
  return { page, setPage, data, failed };
}

function ActionDialog({ action, initialId, close, done }: {
  action: Action; initialId: string; close: () => void; done: (id: string) => void;
}) {
  const { t } = useI18n();
  const [id, setId] = useState(initialId);
  const [days, setDays] = useState('30');
  const [permanent, setPermanent] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const ban = action.kind === 'ban';
  const waive = action.kind === 'waive';
  const invalidDays = !permanent && (!validId(days) || Date.now() / 1000 + Number(days) * 86400 > 2147483647);
  const submit = async () => {
    if (busy) return;
    if (ban && !validId(id)) return Toast.error(t('请输入有效的会员 ID'));
    if (ban && invalidDays) return Toast.error(t('天数须为正整数，且截止时间不能超出系统范围'));
    if (waive && !reason.trim()) return Toast.error(t('改判必须填写理由'));
    setBusy(true);
    try {
      if (ban) {
        await apiPost(base + 'ban/save', { userId: Number(id), banType: permanent ? 2 : 1,
          days: permanent ? undefined : Number(days), reason: reason.trim() });
      } else if (waive) {
        await apiPost(base + 'breach/waivePenalty', { breachId: action.row.breachId, reason: reason.trim() });
      } else {
        await apiPost(base + 'ban/unban', { banId: action.row.banId });
      }
      Toast.success(ban ? t('封禁成功') : waive ? t('已改判，扣罚金额已退回会员余额') : t('已解封'));
      done(String(Number(id)));
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('操作失败'));
      setBusy(false);
    }
  };
  return (
    <Modal visible width="min(460px, 94vw)" title={ban ? t('手动封禁参拍资格') : waive ? t('改判豁免') : t('解除参拍封禁')}
      confirmLoading={busy} onCancel={() => { if (!busy) close(); }} onOk={() => void submit()}
      okType={ban ? 'danger' : 'primary'} okText={ban ? t('确认封禁') : waive ? t('确认改判') : t('确认解封')}>
      <div className="ab-form">
        {ban ? <>
          <label>{t('会员 ID')}<Input inputMode="numeric" value={id} onChange={setId} placeholder={t('请输入会员 ID')} /></label>
          <div className="ab-options">
            {[false, true].map(value => <Button key={String(value)} aria-pressed={permanent === value}
              icon={permanent === value ? <Check size={15} /> : undefined}
              type={permanent === value ? 'primary' : 'tertiary'} onClick={() => setPermanent(value)}>
              {value ? t('永久封禁') : t('临时封禁')}
            </Button>)}
          </div>
          {permanent ? <div className="ab-note">{t('该会员将无法参拍，直至管理员手动解封。')}</div> :
            <label>{t('封禁天数')}<Input inputMode="numeric" value={days} onChange={setDays} suffix={t('天')} /></label>}
        </> : <>
          <div className="ab-note"><strong>{nameOf(action.row)} · #{action.row.userId}</strong>
            <div>{waive ? action.row.itemTitle : action.row.reason || t('未填写封禁原因')}</div>
          </div>
          {waive ? <div>{t('将退回会员余额')} <strong>{money(action.row.penaltyAmount)}</strong>。{t('参拍封禁不会自动解除。')}</div>
            : <div>{t('确认解除这条参拍封禁吗？其他封禁记录不受影响。')}</div>}
        </>}
        {(ban || waive) && <label>{ban ? t('封禁原因（选填）') : t('改判理由（必填）')}
          <TextArea rows={3} value={reason} onChange={setReason} placeholder={t('请填写处理依据，便于后续核查')} />
        </label>}
      </div>
    </Modal>
  );
}

export default function AuctionBreaches() {
  const { t } = useI18n();
  const [bans, setBans] = useState(false);
  const [query, setQuery] = useState('');
  const [userId, setUserId] = useState('');
  const [revision, setRevision] = useState(0);
  const [action, setAction] = useState<Action>();
  const breaches = useRecords<Breach>('breach', userId, revision);
  const restrictions = useRecords<Restriction>('ban', userId, revision);
  const current = bans ? restrictions : breaches;
  const refresh = () => setRevision(value => value + 1);
  const search = (value: string) => {
    const id = value.trim();
    if (id && !validId(id)) return Toast.error(t('请输入有效的会员 ID'));
    setQuery(id);
    setUserId(id);
    breaches.setPage(1);
    restrictions.setPage(1);
  };
  const headings = bans ? [t('会员'), t('封禁类型'), t('封禁至'), t('封禁原因'), t('创建时间'), t('状态'), t('操作')]
    : [t('会员'), t('拍品 / 订单'), t('扣罚 / 保证金'), t('累计违约'), t('违约时间'), t('处理状态'), t('操作')];
  return (
    <div className="ab-page">
      <section className="ab-panel">
        <div className="ab-header">
          <h1><span><Gavel size={21} aria-hidden /></span>{t('拍卖违约处理')}</h1>
          <Button theme="solid" icon={<Ban size={15} />} onClick={() => setAction({ kind: 'ban' })}>{t('手动封禁')}</Button>
        </div>
        <div className="ab-toolbar">
          <div className="ab-tabs">
            {[breaches, restrictions].map((list, i) => <button key={i} aria-pressed={bans === !!i} onClick={() => setBans(!!i)}>
              {i ? t('参拍封禁') : t('违约记录')}<span>{list.data?.total ?? '—'}</span>
            </button>)}
          </div>
          <div className="ab-search">
            <Input prefix={<Search size={16} />} placeholder={t('输入会员 ID')} aria-label={t('会员 ID')} inputMode="numeric"
              value={query} onChange={value => { setQuery(value); if (!value) search(''); }}
              onEnterPress={() => search(query)} showClear />
            <Button onClick={() => search(query)}>{t('查询')}</Button>
            {userId && <Button theme="borderless" onClick={() => search('')}>{t('重置')}</Button>}
            <Button className="ab-refresh" type="tertiary" theme="borderless" aria-label={t('刷新')} title={t('刷新')}
              icon={<RefreshCw size={16} />} onClick={refresh} />
          </div>
        </div>
        {current.failed ? <div className="ab-empty" role="alert">{t('记录加载失败')}<Button onClick={refresh}>{t('重新加载')}</Button></div>
          : !current.data ? <div className="ab-empty"><Spin /></div>
          : !current.data.records.length ? <div className="ab-empty">
            {userId ? <SearchX /> : bans ? <ShieldCheck /> : <Gavel />}
            {userId ? t('未找到该会员的相关记录') : bans ? t('暂无参拍封禁记录') : t('暂无违约记录')}
            {userId && <Button onClick={() => search('')}>{t('清空筛选')}</Button>}
          </div> : <>
            <table className={bans ? 'ab-bans' : ''}>
              <thead><tr>{headings.map(label => <th key={label}>{label}</th>)}</tr></thead>
              <tbody>{current.data.records.map(row => {
                const breach = 'breachId' in row;
                const expired = !breach && row.banType !== 2 && row.endTime > 0 && row.endTime * 1000 <= Date.now();
                const active = breach ? row.waived !== 1 : row.status === 1 && !expired;
                const status = breach ? active ? t('已扣罚') : t('已豁免') :
                  active ? t('生效中') : row.status === 1 ? t('已到期') : t('已解除');
                const time = breach ? row.breachTimeText : row.addTimeText;
                return <tr key={breach ? row.breachId : row.banId}>
                  <td><div className="ab-member"><span>{Array.from(nameOf(row))[0]}</span>
                    <div><strong>{nameOf(row)}</strong><small>ID {row.userId}</small></div></div></td>
                  {breach ? <>
                    <td data-label={headings[1]}><strong>{row.itemTitle || '—'}</strong><small>{row.orderId ? '#' + row.orderId : '—'}</small></td>
                    <td data-label={headings[2]}><strong>{money(row.penaltyAmount)}</strong><small>{money(row.depositAmount)}</small></td>
                    <td data-label={headings[3]}>{row.breachCount ?? '—'}</td>
                  </> : <>
                    <td data-label={headings[1]}>{row.banType === 2 ? t('永久') : t('临时')}</td>
                    <td data-label={headings[2]}>{row.banType === 2 ? t('永久') : row.endTimeText}</td>
                    <td data-label={headings[3]}>{row.reason || '—'}</td>
                  </>}
                  <td data-label={headings[4]}>{time || '—'}</td>
                  <td><span className={active ? 'ab-status active' : 'ab-status'}>{status}</span>
                    {breach && row.waiveReason && <small>{row.waiveReason}</small>}</td>
                  <td>{active ? <Button theme="borderless" size="small"
                    onClick={() => setAction(breach ? { kind: 'waive', row } : { kind: 'unban', row })}>
                    {breach ? t('改判豁免') : t('解封')}</Button> : '—'}</td>
                </tr>;
              })}</tbody>
            </table>
            <ListPager page={current.page} pageSize={size} total={current.data.total} onChange={current.setPage} />
          </>}
      </section>
      {action && <ActionDialog action={action} initialId={userId} close={() => setAction(undefined)} done={id => {
        if (action.kind === 'ban') {
          setBans(true);
          if (userId) search(id);
          restrictions.setPage(1);
        }
        setAction(undefined);
        refresh();
      }} />}
    </div>
  );
}
