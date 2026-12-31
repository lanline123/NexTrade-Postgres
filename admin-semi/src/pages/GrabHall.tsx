import { useEffect, useState } from 'react';
import { Button, Input, Modal, Pagination, Select, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import { ArrowUpRight, Bike, CalendarClock, ClipboardList, MapPin, RefreshCw, Search, Store, UserRound, Wrench } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import { formatDateTimeMinute, formatListAmount } from '../framework/valueFormat';
import './grab-hall.css';

interface Task {
  deliveryOrderId: number;
  deliveryOrderSn: string;
  orderSn: string;
  type: number;
  status: number;
  dispatchMode: number;
  staffId?: number | null;
  shopId: number;
  shopTitle?: string;
  pickupRegionNames?: string;
  pickupAddress?: string;
  regionNames?: string;
  address: string;
  consignee: string;
  mobile: string;
  orderAmount: string | number;
  createTime: number;
  serviceTime?: number;
  buyerNote?: string;
  items?: { name: string; quantity: number }[];
}
interface Staff {
  id: number;
  name: string;
  phone: string;
  storeId: number;
  type: number;
  workStatus: number;
}
const size = 10;
const tabs = [
  { type: 0, label: '全部待抢', Icon: ClipboardList },
  { type: 1, label: '同城配送', Icon: Bike },
  { type: 2, label: '上门服务', Icon: Wrench },
];

export default function GrabHall() {
  const { t } = useI18n();
  const [type, setType] = useState(0);
  const [query, setQuery] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [auto, setAuto] = useState(false);
  const [revision, setRevision] = useState(0);
  const [updated, setUpdated] = useState('');
  const [task, setTask] = useState<Task>();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [staffId, setStaffId] = useState<number>();
  const [staffError, setStaffError] = useState('');
  const [finding, setFinding] = useState(false);
  const [retry, setRetry] = useState(0);
  const [sending, setSending] = useState(false);
  const refresh = () => setRevision(v => v + 1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (query.trim() !== keyword) {
        setKeyword(query.trim());
        setPage(1);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, keyword]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    apiGet<{ records: Task[]; total: number }>('/o2o/deliveryOrder/list', {
      grabOnly: true, status: 10, type, keyword, page, size,
    }).then(data => {
      if (!alive) return;
      const last = Math.max(1, Math.ceil(data.total / size));
      if (page > last) { setPage(last); return; }
      // 旧服务端忽略 grabOnly 时，不能将手动派单误显示为待抢任务。
      if (data.records.some(r => r.status !== 10 || r.dispatchMode !== 1 || r.staffId != null)) {
        throw new Error(t('服务端尚未支持抢单筛选，请更新后重试'));
      }
      setTasks(data.records);
      setTotal(data.total);
      setUpdated(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    }).catch(e => {
      if (!alive) return;
      setError(e instanceof Error ? e.message : t('加载失败'));
      setTasks([]);
      setTotal(0);
      setUpdated('');
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [type, keyword, page, revision, t]);

  useEffect(() => {
    if (!auto || task || loading) return;
    const tick = () => { if (!document.hidden) refresh(); };
    const timer = window.setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [auto, task, loading]);

  useEffect(() => {
    if (!task) return;
    let alive = true;
    setFinding(true);
    setStaffError('');
    setStaff([]);
    setStaffId(undefined);
    apiGet<{ records: Staff[] }>('/o2o/dispatch/availableStaff', {
      deliveryOrderId: task.deliveryOrderId, type: task.type,
    }).then(data => {
      if (alive) setStaff(data.records.filter(s => s.storeId === task.shopId && s.type === task.type));
    }).catch(e => {
      if (alive) setStaffError(e instanceof Error ? e.message : t('无法获取人员列表'));
    }).finally(() => { if (alive) setFinding(false); });
    return () => { alive = false; };
  }, [task, retry, t]);

  async function assign() {
    if (!task || !staffId || sending || finding) return;
    setSending(true);
    try {
      await apiPost('/o2o/deliveryOrder/dispatch', { deliveryOrderId: task.deliveryOrderId, staffId, grabOnly: true });
      Toast.success(t('指派成功'));
      setTask(undefined);
    } catch (e) {
      Toast.error(e instanceof Error ? e.message : t('指派失败'));
      setTask(undefined);
    } finally {
      setSending(false);
      refresh();
    }
  }

  return (
    <section className="grab-hall">
      <div className="gh-panel gh-top">
        <div className="gh-between">
          <div className="gh-intro">
            <h3>{t('人员抢单')}<span>{updated ? total : '—'}</span></h3>
            <p>{t('仅展示开启抢单且尚未分配的任务。配送员和服务人员登录人员端后，可抢本店对应类型的订单。')}</p>
          </div>
          <a href="/mobile/pages/rider/hall" target="_blank" rel="noopener noreferrer">{t('打开人员端')}<ArrowUpRight size={16}/></a>
        </div>
        <div className="gh-between gh-controls">
          <div className="gh-tabs" role="group" aria-label={t('任务类型')}>
            {tabs.map(({ type: key, label, Icon }) =>
              <button key={key} type="button" aria-pressed={type === key} onClick={() => { setType(key); setPage(1); }}>
                <Icon size={16}/>{t(label)}
              </button>)}
          </div>
          <Input className="gh-search" showClear prefix={<Search size={15}/>} placeholder={t('派送单号、订单号或收件人')}
            value={query} onChange={setQuery}/>
        </div>
      </div>
      <div className="gh-between gh-refresh">
        <span>{updated && t('更新于 {time}', { time: updated })}</span>
        <div><Switch aria-label={t('自动刷新')} size="small" checked={auto} onChange={setAuto}/>{t('每 30 秒刷新')}
          <Button theme="borderless" icon={<RefreshCw size={15}/>} disabled={loading} loading={loading} onClick={refresh}>{t('刷新')}</Button>
        </div>
      </div>
      <div className="gh-list" aria-busy={loading}>
        {error ? <div className="gh-panel gh-empty" role="alert">{error}<Button onClick={refresh}>{t('重新加载')}</Button></div> :
          !tasks.length ? <div className="gh-panel gh-empty" role="status">{loading ? <Spin/> : <>
            <div className="gh-picture" aria-hidden/>
            <b>{keyword ? t('没有匹配的待抢任务') : t('暂无待抢订单')}</b>
            {keyword ? <Button onClick={() => setQuery('')}>{t('清空搜索')}</Button> :
              <p>{t('同城配送和上门服务设置为抢单模式后，新任务会显示在这里。')}</p>}
          </>}</div> :
          tasks.map(row => {
            const service = row.type === 2;
            return <article className="gh-panel gh-task" key={row.deliveryOrderId}>
              <div className="gh-between">
                <span className={service ? 'gh-kind service' : 'gh-kind'}>
                  {service ? <Wrench size={16}/> : <Bike size={16}/>}{t(service ? '上门服务' : '同城配送')}
                </span>
                <strong>{formatListAmount(row.orderAmount)}</strong>
              </div>
              <div className="gh-sn">{row.deliveryOrderSn} · {formatDateTimeMinute(row.createTime)}</div>
              <div className="gh-route">
                <div><Store size={16}/><div><b>{row.shopTitle || '#' + row.shopId}</b>
                  <p>{[row.pickupRegionNames, row.pickupAddress].join('') || t('未填写门店地址')}</p></div></div>
                <div><MapPin size={16}/><div><b>{row.consignee}　{row.mobile}</b>
                  <p>{[row.regionNames, row.address].join('') || t('暂无地址')}</p></div></div>
              </div>
              {!!row.serviceTime && <div className="gh-time"><CalendarClock size={15}/>{t('预约')} {formatDateTimeMinute(row.serviceTime)}</div>}
              {!!row.items?.length && <details><summary>{row.items[0].name} · {t('共 {count} 件', { count: row.items.reduce((sum, item) => sum + item.quantity, 0) })}</summary>
                {row.items.map((item, index) => <p key={index}>{item.name} × {item.quantity}</p>)}
              </details>}
              {row.buyerNote && <p>{t('备注')} · {row.buyerNote}</p>}
              <div className="gh-between gh-bottom">
                <span>{t('订单号')}　{row.orderSn}</span>
                <Button theme="solid" icon={<UserRound size={15}/>} disabled={loading || sending} onClick={() => {
                  setStaffId(undefined); setFinding(true); setStaffError(''); setTask(row);
                }}>{t(service ? '指派服务人员' : '指派配送员')}</Button>
              </div>
            </article>;
          })}
      </div>
      {total > size && <Pagination currentPage={page} total={total} pageSize={size} disabled={loading} onPageChange={setPage}/>}
      <Modal title={task?.type === 2 ? t('指派服务人员') : t('指派配送员')} visible={!!task} width="min(460px, 94vw)"
        onCancel={() => { if (!sending) setTask(undefined); }} onOk={assign} confirmLoading={sending}
        okButtonProps={{ disabled: !staffId || sending || finding }} okText={t('确认指派')} cancelText={t('取消')}>
        <div className="gh-modal">
          <b>{task?.shopTitle} · {task?.deliveryOrderSn}</b>
          <span>{t('确认后该任务将退出抢单大厅，转由所选人员履约。')}</span>
          {staffError ? <div role="alert">{staffError} <Button onClick={() => setRetry(v => v + 1)}>{t('重试')}</Button></div> :
            finding ? <Spin/> : !staff.length ? <span>{t('本店暂无匹配的在职人员')}</span> :
            <Select filter placeholder={t('搜索姓名或手机号')} value={staffId} disabled={sending} onChange={v => setStaffId(Number(v))}
              optionList={staff.map(s => ({ value: s.id, label: [s.name, s.phone, t(s.workStatus === 1 ? '空闲' : s.workStatus === 2 ? '忙碌中' : '已下班')].join(' · ') }))}/>}
        </div>
      </Modal>
    </section>
  );
}
