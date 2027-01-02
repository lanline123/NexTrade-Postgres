import { useEffect, useRef, useState } from 'react';
import {
  Button,
  SideSheet,
  Checkbox,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Spin,
  Tag,
  TextArea,
  Toast,
} from '@douyinfe/semi-ui';
import { ArrowLeftRight, ChevronDown, ChevronRight, Copy, Flag, Inbox, Package, RefreshCw, Search, SearchX, Truck } from 'lucide-react';
import { ListPager } from '../framework/ListControls';
import './aftersales-orders.css';
import { apiGet, apiPost } from '../api';
import { formatMoney } from '../framework/valueFormat';
import { useI18n } from '../i18n';
import OrderDetailModal from '../components/OrderDetailModal';
import { confirmAction } from '../framework/confirm';

const emptyFilters = { keyword: '', aftersalesSn: '', outTradeNo: '', aftersaleType: '', status: '' };
const quickStatuses = [['', '全部'], ['1', '待审核'], ['5', '待收货'], ['8', '待重发'], ['6', '已完成']] as const;
const fallbackStatuses = { 1: '审核处理中', 2: '审核通过', 3: '审核未通过', 4: '待回寄', 5: '待商家收货', 6: '已完成', 7: '已取消', 8: '待商家重发', 9: '待买家确认收货' };
const fallbackTypes = { 1: '退货退款', 2: '仅退款', 3: '换货' };

interface AftersalesItem {
  itemId?: number;
  productId: number;
  productName: string;
  picThumb?: string;
  price: string | number;
  quantity: number;
  number?: number;
  /** 换货目标 SKU（我方新增，仅换货单） */
  exchangeSkuId?: number;
  exchangeSkuValue?: string;
}

interface AftersalePic {
  picName?: string;
  picThumb?: string;
  picUrl?: string;
  /** 视频凭证标记（2026-11-19 视频凭证起），图片不带 */
  fileType?: string;
}

/** 凭证条目是否为视频：fileType 标记优先，无标记的老数据按扩展名兜底 */
const isVideoPic = (pic: AftersalePic): boolean => {
  if (pic.fileType) return pic.fileType.toLowerCase() === 'video';
  const url = (pic.picUrl || pic.picThumb || '').split(/[?#]/)[0].toLowerCase();
  return ['.mp4', '.webm', '.mov', '.m4v'].some((ext) => url.endsWith(ext));
};

interface AftersalesRow {
  aftersaleId: number;
  aftersalesSn: string;
  orderSn: string;
  orderId?: number;
  outTradeNo?: string;
  addTime: string;
  shippingTime?: string;
  userName?: string;
  aftersaleType: number;
  aftersalesTypeName?: string;
  aftersaleReason?: string;
  description?: string;
  pics?: AftersalePic[];
  status: number;
  statusName?: string;
  returnAddress?: string;
  mark?: number;
  adminNote?: string;
  aftersalesItems: AftersalesItem[];
  /** 后端建议退款金额（VO suggestRefundAmount），同意退款时作前端上限校验 */
  suggestRefundAmount?: number | string;
  /** 部分退款范围：2=单独退运费（v6.0.1），审核走专用端点 auditShippingRefund */
  refundScope?: number;
  /** 买家申请金额（退运费单预填/上限以此为准，无商品明细行不可求和） */
  applyAmount?: number | string | null;
  refundAmount?: number | string;
  /** 换货重发物流（我方新增，仅换货单已重发后） */
  exchangeLogisticsName?: string;
  exchangeTrackingNo?: string;
  exchangeShipTime?: string;
}

interface HandleTarget {
  row: AftersalesRow;
  status: 2 | 3;
}

/** 单独退运费单判定：refundScope=2 为准（aftersaleType 同为 2=仅退款，不可单凭类型区分） */
const isShippingRefund = (row: AftersalesRow) => Number(row.refundScope ?? 0) === 2;
const applyAmountOf = (row: AftersalesRow) =>
  Number(row.applyAmount ?? row.refundAmount ?? row.suggestRefundAmount ?? 0);

const toOptions = (source: Record<string, string> | undefined) =>
  Object.entries(source || {}).map(([value, label]) => ({ label: String(label), value: Number(value) }));

/** 售后申请：对应旧版 order/aftersales/List.vue。 */
export default function AftersalesOrders() {
  const { t } = useI18n();
  const [rows, setRows] = useState<AftersalesRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [filters, setFilters] = useState(emptyFilters);
  const [query, setQuery] = useState(emptyFilters);
  const [size, setSize] = useState(10);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState<number[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const detailRequest = useRef(0);
  const filtered = Object.values(query).some(Boolean);
  const [typeOptions, setTypeOptions] = useState<Array<{ label: string; value: number }>>([]);
  const [statusOptions, setStatusOptions] = useState<Array<{ label: string; value: number }>>([]);
  const [detailId, setDetailId] = useState<number | undefined>();
  const [detailOpen, setDetailOpen] = useState(false);
  const [aftersaleDetail, setAftersaleDetail] = useState<AftersalesRow | null>(null);
  const [aftersaleDetailOpen, setAftersaleDetailOpen] = useState(false);
  const [markTarget, setMarkTarget] = useState<number | null>(null);
  const [markForm, setMarkForm] = useState<{ mark: number; adminNote: string }>({ mark: 0, adminNote: '' });
  const [handleTarget, setHandleTarget] = useState<HandleTarget | null>(null);
  const [handleForm, setHandleForm] = useState<{ refundAmount: number | null; returnAddress: string; reply: string }>({
    refundAmount: null,
    returnAddress: '',
    reply: '',
  });
  const [reshipTarget, setReshipTarget] = useState<AftersalesRow | null>(null);
  const [reshipForm, setReshipForm] = useState<{ logisticsName: string; trackingNo: string }>({
    logisticsName: '',
    trackingNo: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setFailed(false);
    setExpanded([]);
    apiGet<{ records: AftersalesRow[]; total: number }>('/order/aftersales/list', {
      page,
      size,
      ...Object.fromEntries(Object.entries(query).filter(([, value]) => value !== '')),
    })
      .then((result) => {
        if (!alive) return;
        const last = Math.max(1, Math.ceil(result.total / size));
        if (page > last) { setPage(last); return; }
        setRows(result.records || []);
        setTotal(result.total || 0);
      })
      .catch(() => {
        if (!alive) return;
        setFailed(true);
        setRows([]);
        setTotal(0);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [page, size, query, reloadKey]);

  useEffect(() => {
    apiGet<Record<string, string>>('/order/aftersales/applyType')
      .then((result) => setTypeOptions(toOptions({ ...fallbackTypes, ...result })))
      .catch(() => undefined);
    apiGet<Record<string, string>>('/order/aftersales/returnGoodsStatus')
      .then((result) => setStatusOptions(toOptions({ ...fallbackStatuses, ...result })))
      .catch(() => undefined);
  }, []);

  const search = (status = filters.status) => {
    const next = { ...filters, status, keyword: filters.keyword.trim(), aftersalesSn: filters.aftersalesSn.trim(), outTradeNo: filters.outTradeNo.trim() };
    setFilters(next);
    setQuery(next);
    setPage(1);
  };

  const reset = () => {
    setFilters(emptyFilters);
    setQuery({ ...emptyFilters });
    setPage(1);
  };

  const reload = () => setReloadKey((key) => key + 1);

  const submitMark = async () => {
    if (!markTarget) return;
    setSaving(true);
    try {
      await apiPost('/order/order/setAdminNote', { id: markTarget, ...markForm });
      Toast.success({ content: t('操作成功') });
      setMarkTarget(null);
      reload();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    } finally {
      setSaving(false);
    }
  };

  const openHandle = (row: AftersalesRow, status: 2 | 3) => {
    setHandleForm({
      // 换货零资金动作：金额恒 0
      refundAmount: isShippingRefund(row)
        ? // 退运费无明细行：预填买家申请金额（此前明细求和恒 0）
          applyAmountOf(row)
        : row.aftersaleType === 3
          ? 0
          : Number(
              (row.aftersalesItems || []).reduce(
                (sum, item) => sum + Number(item.price || 0) * Number(item.number ?? item.quantity ?? 0),
                0,
              ),
            ),
      returnAddress: row.returnAddress || '',
      reply: '',
    });
    setHandleTarget({ row, status });
  };

  const submitHandle = async () => {
    if (!handleTarget) return;
    const { row, status } = handleTarget;
    if (status === 2 && (row.aftersaleType === 1 || row.aftersaleType === 3) && !handleForm.returnAddress.trim()) {
      Toast.error({ content: t('退货地址不能为空') });
      return;
    }
    if (status === 3 && !handleForm.reply.trim()) {
      Toast.error({ content: t('拒绝说明不能为空') });
      return;
    }
    if (isShippingRefund(row)) {
      // 退运费走专用端点（可调低不可调高、调低/驳回须原因、审核时额度复核），
      // 不走通用 update，避免绕过专用口径。
      const apply = applyAmountOf(row);
      const agree = Number(handleForm.refundAmount ?? 0);
      if (status === 2 && (agree <= 0 || agree > apply)) {
        Toast.error({ content: t('退款金额须大于 0 且不能高于买家申请金额 {amount}', { amount: apply.toFixed(2) }) });
        return;
      }
      if (status === 2 && agree < apply && !handleForm.reply.trim()) {
        Toast.error({ content: t('调低退款金额时请填写调整原因') });
        return;
      }
      setSaving(true);
      try {
        await apiPost('/order/aftersales/auditShippingRefund', {
          aftersaleId: row.aftersaleId,
          approve: status === 2,
          refundAmount: status === 2 ? agree : undefined,
          reply: handleForm.reply.trim() || undefined,
        });
        Toast.success({ content: t('操作成功') });
        setHandleTarget(null);
        reload();
      } catch (error) {
        Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
      } finally {
        setSaving(false);
      }
      return;
    }
    // 同意退款金额上限：后端已下发建议退款金额，前端先行拦截超额（后端另有校验时以其为准）
    if (status === 2 && row.suggestRefundAmount !== undefined && row.suggestRefundAmount !== null) {
      const cap = Number(row.suggestRefundAmount);
      if (Number.isFinite(cap) && Number(handleForm.refundAmount ?? 0) > cap) {
        Toast.error({ content: t('退款金额不能超过建议退款金额 {amount}', { amount: cap.toFixed(2) }) });
        return;
      }
    }
    setSaving(true);
    try {
      await apiPost('/order/aftersales/update', {
        id: row.aftersaleId,
        status,
        refundAmount: handleForm.refundAmount ?? 0,
        returnAddress: handleForm.returnAddress,
        reply: handleForm.reply,
      });
      Toast.success({ content: t('操作成功') });
      setHandleTarget(null);
      reload();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    } finally {
      setSaving(false);
    }
  };

  const submitReship = async () => {
    if (!reshipTarget) return;
    if (!reshipForm.logisticsName.trim()) {
      Toast.error({ content: t('物流公司不能为空') });
      return;
    }
    if (!reshipForm.trackingNo.trim()) {
      Toast.error({ content: t('物流单号不能为空') });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/order/aftersales/exchangeReship', {
        id: reshipTarget.aftersaleId,
        logisticsName: reshipForm.logisticsName.trim(),
        trackingNo: reshipForm.trackingNo.trim(),
      });
      Toast.success({ content: t('操作成功') });
      setReshipTarget(null);
      reload();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    } finally {
      setSaving(false);
    }
  };

  const receiveAction = (row: AftersalesRow, title: string) => {
    confirmAction({
      title,
      content: t('售后编号：') + row.aftersalesSn + ' · ' + (row.userName || row.orderSn),
      onOk: async () => {
        try {
          await apiPost('/order/aftersales/receive', { id: row.aftersaleId });
          Toast.success({ content: t('操作成功') });
          reload();
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
        }
      },
    });
  };

  /** 拒收：后端 reject_receive 强制 reply 非空（「拒收理由不能为空」），
   * 原实现只传 {id} 且确认弹窗无输入框，拒收必然失败——改为带理由输入的弹窗。 */
  const [rejectTarget, setRejectTarget] = useState<AftersalesRow | null>(null);
  const [rejectReply, setRejectReply] = useState('');

  const submitRejectReceive = async () => {
    if (!rejectTarget) return;
    if (!rejectReply.trim()) {
      Toast.error({ content: t('拒收理由不能为空') });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/order/aftersales/rejectReceive', {
        id: rejectTarget.aftersaleId,
        reply: rejectReply.trim(),
      });
      Toast.success({ content: t('操作成功') });
      setRejectTarget(null);
      setRejectReply('');
      reload();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    } finally {
      setSaving(false);
    }
  };

  const showDetail = async (row: AftersalesRow) => {
    const request = ++detailRequest.current;
    setAftersaleDetail(row);
    setAftersaleDetailOpen(true);
    setDetailLoading(true);
    try {
      const detail = await apiGet<AftersalesRow>('/order/aftersales/detail', { id: row.aftersaleId });
      if (request === detailRequest.current && detail) setAftersaleDetail({ ...row, ...detail });
    } catch {
      if (request === detailRequest.current) Toast.error(t('详情加载失败，当前仅显示列表信息'));
    } finally {
      if (request === detailRequest.current) setDetailLoading(false);
    }
  };

  const copyNumber = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      Toast.success(t('已复制'));
    } catch { Toast.error(t('复制失败，请手动复制')); }
  };

  const types = typeOptions.length ? typeOptions : toOptions(fallbackTypes);
  const statuses = statusOptions.length ? statusOptions : toOptions(fallbackStatuses);
  const moreStatuses = statuses.filter(option => !quickStatuses.some(([key]) => key === String(option.value)));
  const extra = moreStatuses.find(option => String(option.value) === query.status);
  const typeName = (row: AftersalesRow) => isShippingRefund(row) ? t('退运费') :
    row.aftersalesTypeName || t(types.find(option => option.value === row.aftersaleType)?.label || '其他');
  const statusName = (row: AftersalesRow) =>
    row.statusName || t(statuses.find(s => s.value === row.status)?.label || '未知状态');
  const renderRow = (row: AftersalesRow) => {
    const id = row.aftersaleId;
    const items = row.aftersalesItems || [];
    const open = expanded.includes(id);
    const shipping = isShippingRefund(row);
    const reviewing = row.status === 1 && [1, 2, 3].includes(row.aftersaleType);
    const receiving = row.status === 5 && [1, 3].includes(row.aftersaleType);
    const reship = row.status === 8 && row.aftersaleType === 3;
    const amount = row.applyAmount ?? (shipping ? applyAmountOf(row) : row.refundAmount);
    return (
      <article key={id} className="afs-record">
        <header>
          <span className="afs-state" data-state={row.status}>{statusName(row)}</span>
          <span className="afs-number">{t('售后编号')} <button onClick={() => showDetail(row)}>{row.aftersalesSn || id}</button>
            {row.aftersalesSn && <button className="afs-copy" title={t('复制售后编号')} aria-label={t('复制售后编号')} onClick={() => copyNumber(row.aftersalesSn)}><Copy size={13} /></button>}
          </span>
          <time title={t('申请时间')}>{row.addTime}</time>
          {row.orderId ? <button className="afs-flag" data-mark={row.mark || 0} title={row.adminNote || t('标记')}
            onClick={() => { setMarkForm({ mark: row.mark || 0, adminNote: row.adminNote || '' }); setMarkTarget(row.orderId!); }}>
            <Flag size={14} fill={row.mark ? 'currentColor' : 'none'} />{t('标记')}
          </button> : null}
        </header>
        <div className="afs-body">
          <div className="afs-products">
            {items.length ? items.slice(0, open ? items.length : 1).map((item, index) => (
              <div className="afs-product" key={item.itemId ?? index}>
                <span className="afs-image"><Package size={20} />{item.picThumb && <img alt="" src={item.picThumb} loading="lazy"
                  onError={event => { event.currentTarget.hidden = true; }} />}</span>
                <div><strong title={item.productName}>{item.productName}</strong>
                  <small>{formatMoney(item.price)} × {item.quantity} · {t('申请数量')} {item.number ?? item.quantity}</small>
                  {!!item.exchangeSkuId && <small>{t('换货至：')}{item.exchangeSkuValue || '#' + item.exchangeSkuId}</small>}
                </div>
              </div>
            )) : <div className="afs-product"><span className="afs-image">{shipping ? <Truck size={22} /> : <Package size={22} />}</span>
              <strong>{shipping ? t('单独退运费') : t('暂无商品明细')}</strong></div>}
            {items.length > 1 && <button className="afs-expand" aria-expanded={open} onClick={() => setExpanded(prev => open ? prev.filter(n => n !== id) : [...prev, id])}>
              {open ? t('收起商品') : t('查看全部 {n} 件商品', { n: items.length })}<ChevronDown size={14} /></button>}
          </div>
          <div className="afs-reason"><strong title={row.aftersaleReason}>{row.aftersaleReason || t('未填写原因')}</strong>
            <small>{t('申请人')} · {row.userName || '—'}</small></div>
          <div className="afs-money">
            <strong>{row.aftersaleType === 3 ? <><ArrowLeftRight size={15} />{t('换货')}</> : amount != null ? formatMoney(amount) : '—'}</strong>
            <small>{row.aftersaleType === 3 ? t('等价交换') : typeName(row) + ' · ' + (row.applyAmount != null || shipping ? t('申请金额') : t('退款金额'))}</small>
          </div>
        </div>
        <footer>
          <div className="afs-order">
            {row.orderId ? <button title={t('订单详情')} onClick={() => { setDetailId(row.orderId); setDetailOpen(true); }}>
              {t('订单号')} {row.orderSn || row.orderId}<ChevronRight size={13} /></button> : <span>{t('订单号')} {row.orderSn || '—'}</span>}
            {row.outTradeNo && <span>{t('交易单号')} {row.outTradeNo}</span>}
            {row.shippingTime && <span>{t('发货时间')} {row.shippingTime}</span>}
          </div>
          <div className="afs-actions">
            <Button theme="borderless" onClick={() => showDetail(row)}>{t('售后详情')}</Button>
            {reviewing && <>
              <Button type="danger" theme="borderless" onClick={() => openHandle(row, 3)}>{t('拒绝')}</Button>
              <Button theme="solid" onClick={() => openHandle(row, 2)}>{shipping ? t('同意退运费') : row.aftersaleType === 3 ? t('同意换货') : row.aftersaleType === 1 ? t('同意退货退款') : t('同意退款')}</Button>
            </>}
            {receiving && <>
              <Button type="danger" theme="borderless" onClick={() => { setRejectReply(''); setRejectTarget(row); }}>{t('拒收')}</Button>
              <Button theme="solid" onClick={() => receiveAction(row, t('确认收货'))}>{t('确认收货')}</Button>
            </>}
            {reship && <Button theme="solid" onClick={() => { setReshipForm({ logisticsName: '', trackingNo: '' }); setReshipTarget(row); }}>{t('换货重发')}</Button>}
          </div>
        </footer>
      </article>
    );
  };

  return (
    <div className="afs-page">
      <section className="afs-filters">
        <div className="afs-heading">
          <h1>{t('售后申请')}</h1>
          <div className="afs-tabs" role="group" aria-label={t('售后状态')}>
            {quickStatuses.map(([value, name]) => <button key={value} aria-pressed={query.status === value}
              onClick={() => search(value)}>{t(name)}</button>)}
            <Select className={extra ? 'afs-selected' : ''} aria-label={t('更多状态')} placeholder={t('更多状态')}
              value={extra?.value} optionList={moreStatuses.map(o => ({ ...o, label: t(o.label) }))}
              onChange={value => search(String(value ?? ''))} showClear />
          </div>
          <Button className="afs-reload" theme="borderless" type="tertiary" icon={<RefreshCw size={16} />}
            aria-label={t('刷新')} title={t('刷新')} disabled={loading} onClick={reload} />
        </div>
        <form onSubmit={event => { event.preventDefault(); search(); }}>
          {(['keyword', 'aftersalesSn', 'outTradeNo'] as const).map(field => {
            const label = t(field === 'keyword' ? '订单号' : field === 'aftersalesSn' ? '售后编号' : '交易单号');
            return <Input key={field} aria-label={label} placeholder={label} prefix={field === 'keyword' ? <Search size={15} /> : undefined}
              value={filters[field]} onChange={value => setFilters(prev => ({ ...prev, [field]: value }))} showClear />;
          })}
          <Select aria-label={t('申请类型')} placeholder={t('申请类型')} optionList={types.map(o => ({ ...o, label: t(o.label) }))}
            value={filters.aftersaleType === '' ? undefined : Number(filters.aftersaleType)}
            onChange={value => setFilters(prev => ({ ...prev, aftersaleType: String(value ?? '') }))} showClear />
          <Button theme="solid" htmlType="submit">{t('查询')}</Button>
          <Button type="tertiary" onClick={reset}>{t('重置')}</Button>
        </form>
      </section>
      <section className="afs-results" aria-busy={loading}>
        {loading ? <div className="afs-message"><Spin /></div> : failed ?
          <div className="afs-message" role="alert">{t('售后申请加载失败')}<Button onClick={reload}>{t('重试')}</Button></div> :
          rows.length ? rows.map(renderRow) :
          <div className="afs-message" role="status">{filtered ? <SearchX size={32} /> : <Inbox size={32} />}
            {filtered ? t('未找到符合条件的售后单') : t('暂无售后申请')}
            {filtered && <Button onClick={reset}>{t('清空筛选')}</Button>}
          </div>}
      </section>
      {!loading && total > 0 && <ListPager page={page} pageSize={size} total={total} onChange={setPage}
        onSizeChange={next => { setPage(1); setSize(next); }} />}

      <OrderDetailModal
        visible={detailOpen}
        orderId={detailId}
        onCancel={() => setDetailOpen(false)}
        onChanged={reload}
      />

      <SideSheet
        closeOnEsc
        className="afs-sheet"
        title={aftersaleDetail ? `${t('售后详情')} ${aftersaleDetail.aftersalesSn}` : t('售后详情')}
        visible={aftersaleDetailOpen}
        onCancel={() => { detailRequest.current++; setAftersaleDetailOpen(false); }}
        width="min(540px, 100vw)"
      >
        {detailLoading && <Spin />}
        {aftersaleDetail ? (
          <div className="aftersales-detail">
            <div className="aftersales-detail-row"><label>{t('申请人')}</label><span>{aftersaleDetail.userName || '—'}</span></div>
            <div className="aftersales-detail-row"><label>{t('申请时间')}</label><span>{aftersaleDetail.addTime}</span></div>
            {!isShippingRefund(aftersaleDetail) && aftersaleDetail.aftersaleType !== 3 && (
              <div className="aftersales-detail-row"><label>{aftersaleDetail.applyAmount != null ? t('申请金额') : t('退款金额')}</label>
                <span>{formatMoney(aftersaleDetail.applyAmount ?? aftersaleDetail.refundAmount)}</span></div>
            )}
            <div className="aftersales-detail-row">
              <label>{t('订单编号')}</label>
              <span>{aftersaleDetail.orderSn}</span>
            </div>
            <div className="aftersales-detail-row">
              <label>{t('售后编号')}</label>
              <span>{aftersaleDetail.aftersalesSn}</span>
            </div>
            <div className="aftersales-detail-row">
              <label>{t('服务类型')}</label>
              <span>
                {aftersaleDetail.aftersalesTypeName || typeName(aftersaleDetail)}
                {isShippingRefund(aftersaleDetail) ? (
                  <Tag color="orange" style={{ marginLeft: 6 }}>{t('单独退运费')}</Tag>
                ) : null}
              </span>
            </div>
            {isShippingRefund(aftersaleDetail) ? (
              <div className="aftersales-detail-row">
                <label>{t('买家申请金额')}</label>
                <span>{formatMoney(applyAmountOf(aftersaleDetail))}</span>
              </div>
            ) : null}
            <div className="aftersales-detail-row">
              <label>{t('售后状态')}</label>
              <span>{statusName(aftersaleDetail)}</span>
            </div>
            <div className="aftersales-detail-row">
              <label>{t('售后原因')}</label>
              <span>{aftersaleDetail.aftersaleReason || '-'}</span>
            </div>
            {aftersaleDetail.description ? (
              <div className="aftersales-detail-row">
                <label>{t('问题描述')}</label>
                <span>{aftersaleDetail.description}</span>
              </div>
            ) : null}
            {(aftersaleDetail.pics || []).length > 0 ? (
              <div className="aftersales-detail-row">
                <label>{t('上传凭证')}</label>
                <span style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {(aftersaleDetail.pics || []).map((pic, index) =>
                    isVideoPic(pic) ? (
                      <video
                        key={index}
                        src={pic.picUrl || pic.picThumb || ''}
                        controls
                        style={{ width: 260, maxWidth: '100%', background: '#000' }}
                      />
                    ) : (
                      <a key={index} href={pic.picUrl || pic.picThumb || ''} target="_blank" rel="noreferrer">
                        <img
                          src={pic.picThumb || pic.picUrl || ''}
                          alt=""
                          width={60}
                          height={60}
                          style={{ objectFit: 'cover' }}
                        />
                      </a>
                    ),
                  )}
                </span>
              </div>
            ) : null}
            {(aftersaleDetail.aftersalesItems || []).map((item) => (
              <div className="aftersales-detail-row" key={item.itemId || item.productId}>
                <label>{t('退换商品')}</label>
                <span>
                  {item.productName} × {item.quantity}（{t('退货数量：')}{item.number ?? item.quantity}）
                  {item.exchangeSkuId ? (
                    <>
                      <br />
                      {t('换货至：')}{item.exchangeSkuValue || `#${item.exchangeSkuId}`}
                    </>
                  ) : null}
                </span>
              </div>
            ))}
            {aftersaleDetail.exchangeTrackingNo ? (
              <div className="aftersales-detail-row">
                <label>{t('重发物流')}</label>
                <span>
                  {aftersaleDetail.exchangeLogisticsName} {aftersaleDetail.exchangeTrackingNo}
                  {aftersaleDetail.exchangeShipTime ? `（${aftersaleDetail.exchangeShipTime}）` : ''}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
      </SideSheet>

      <Modal
        className="afs-dialog"
        title={t('换货重发')}
        visible={Boolean(reshipTarget)}
        confirmLoading={saving}
        onOk={submitReship}
        onCancel={() => setReshipTarget(null)}
      >
        <div className="aftersales-form">
          <label>{t('物流公司')}</label>
          <Input
            value={reshipForm.logisticsName}
            onChange={(next) => setReshipForm((c) => ({ ...c, logisticsName: next }))}
            placeholder={t('请输入物流公司')}
          />
          <label>{t('物流单号')}</label>
          <Input
            value={reshipForm.trackingNo}
            onChange={(next) => setReshipForm((c) => ({ ...c, trackingNo: next }))}
            placeholder={t('请输入物流单号')}
          />
          <p className="aftersales-muted">{t('提交后将扣减换货目标规格库存，并通知买家确认收货。')}</p>
        </div>
      </Modal>

      <Modal
        className="afs-dialog"
        title={t('添加标记')}
        visible={Boolean(markTarget)}
        confirmLoading={saving}
        onOk={submitMark}
        onCancel={() => setMarkTarget(null)}
      >
        <div className="aftersales-form">
          <label>{t('标记')}</label>
          <Space wrap>
            <Checkbox checked={markForm.mark === 0} onChange={(e) => setMarkForm((c) => ({ ...c, mark: 0 }))}>
              {t('无标记')}
            </Checkbox>
            {[1, 2, 3, 4, 5].map((value) => (
              <Checkbox
                key={value}
                checked={markForm.mark === value}
                onChange={(e) => setMarkForm((c) => ({ ...c, mark: e.target.checked ? value : 0 }))}
              >
                {t('标记{n}', { n: value })}
              </Checkbox>
            ))}
          </Space>
          <label>{t('备注')}</label>
          <TextArea
            value={markForm.adminNote}
            onChange={(next) => setMarkForm((c) => ({ ...c, adminNote: next }))}
            placeholder={t('商家备注')}
          />
        </div>
      </Modal>

      <Modal
        className="afs-dialog"
        title={t('拒收商品')}
        visible={Boolean(rejectTarget)}
        confirmLoading={saving}
        onOk={submitRejectReceive}
        onCancel={() => setRejectTarget(null)}
      >
        <div className="aftersales-form">
          <label>{t('拒收理由')}</label>
          <TextArea
            value={rejectReply}
            onChange={setRejectReply}
            placeholder={t('请输入拒收理由（必填，将同步给买家）')}
          />
        </div>
      </Modal>

      <Modal
        className="afs-dialog"
        title={
          handleTarget
            ? handleTarget.status === 2
              ? isShippingRefund(handleTarget.row)
                ? t('同意退运费')
                : handleTarget.row.aftersaleType === 1
                  ? t('同意退货退款')
                  : handleTarget.row.aftersaleType === 3
                    ? t('同意换货')
                    : t('同意仅退款')
              : isShippingRefund(handleTarget.row)
                ? t('拒绝退运费')
                : handleTarget.row.aftersaleType === 3
                  ? t('拒绝换货')
                  : t('拒绝退款')
            : t('处理售后')
        }
        visible={Boolean(handleTarget)}
        confirmLoading={saving}
        onOk={submitHandle}
        onCancel={() => setHandleTarget(null)}
      >
        {handleTarget && <div className="afs-summary">
          <strong>{typeName(handleTarget.row)} · {handleTarget.row.aftersalesSn}</strong>
          <div>{handleTarget.row.userName} · {handleTarget.row.aftersaleReason || t('未填写原因')}</div>
          {handleTarget.row.description && <div>{handleTarget.row.description}</div>}
        </div>}
        {handleTarget?.status === 2 ? (
          <div className="aftersales-form">
            {handleTarget.row.aftersaleType !== 3 ? (
              <>
                <label>{t('退款金额')}</label>
                <InputNumber
                  style={{ width: 200 }}
                  min={0}
                  max={
                    isShippingRefund(handleTarget.row)
                      ? applyAmountOf(handleTarget.row)
                      : handleTarget.row.suggestRefundAmount !== undefined &&
                          handleTarget.row.suggestRefundAmount !== null
                        ? Number(handleTarget.row.suggestRefundAmount)
                        : undefined
                  }
                  value={handleForm.refundAmount ?? 0}
                  onChange={(next) => setHandleForm((c) => ({ ...c, refundAmount: Number(next ?? 0) }))}
                />
                {isShippingRefund(handleTarget.row) ? (
                  <>
                    <p className="aftersales-muted">
                      {t('买家申请金额')} {formatMoney(applyAmountOf(handleTarget.row))}
                      {t('，可调低不可调高；调低须填写调整原因')}
                    </p>
                    <label>{t('调整原因')}</label>
                    <TextArea
                      value={handleForm.reply}
                      onChange={(next) => setHandleForm((c) => ({ ...c, reply: next }))}
                      placeholder={t('调低金额时必填，将同步给买家')}
                    />
                  </>
                ) : null}
              </>
            ) : null}
            {handleTarget.row.aftersaleType === 1 || handleTarget.row.aftersaleType === 3 ? (
              <>
                <label>{t('退货地址')}</label>
                <TextArea
                  value={handleForm.returnAddress}
                  onChange={(next) => setHandleForm((c) => ({ ...c, returnAddress: next }))}
                  placeholder={t('请输入退货地址')}
                />
              </>
            ) : null}
            <p className="aftersales-muted">
              {isShippingRefund(handleTarget.row)
                ? t('同意后按该金额退运费（余额/原路退回），审核时后端按当前可退额度复核。')
                : handleTarget.row.aftersaleType === 3
                  ? t('换货为等价交换，不产生退款；提交后用户将收到退货地址，寄回后请确认收货并重发。')
                  : handleTarget.row.aftersaleType === 2
                ? t('请核对退款金额，提交后将按仅退款流程处理。')
                : t('提交后，买家将收到退货地址与退款金额。')}
            </p>
          </div>
        ) : (
          <div className="aftersales-form">
            <label>{t('拒绝说明')}</label>
            {/* 快捷拒绝理由（对齐旧版 RejectReceive：formData.refuseReason 服务端下发） */}
            {Array.isArray((handleTarget?.row as any)?.refuseReason) &&
              ((handleTarget?.row as any).refuseReason as string[]).length > 0 && (
                <Space wrap style={{ marginBottom: 8 }}>
                  {((handleTarget?.row as any).refuseReason as string[]).map((phrase) => (
                    <Tag
                      key={phrase}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setHandleForm((c) => ({ ...c, reply: phrase }))}
                    >
                      {phrase}
                    </Tag>
                  ))}
                </Space>
              )}
            <TextArea
              value={handleForm.reply}
              onChange={(next) => setHandleForm((c) => ({ ...c, reply: next }))}
              placeholder={t('请输入拒绝说明')}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
