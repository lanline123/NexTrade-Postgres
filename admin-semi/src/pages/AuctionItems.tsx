import { useEffect, useRef, useState } from 'react';
import { Button, Dropdown, Empty, Input, Modal, Select, Spin, Table, Tag, Toast } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import { ListPager } from '../framework/ListControls';
import { Boxes, Gavel, Ellipsis, ImageIcon, Plus, RefreshCw, Search, Target, Wallet } from 'lucide-react';
import './auction-items.css';
import FormDrawer from '../framework/FormDrawer';
import ImageUploader from '../components/ImageUploader';
import RichTextEditor from '../components/RichTextEditor';
import { descHtmlToEditorHtml, editorHtmlToDescHtml } from '../utils/descHtml';
import type { FormDrawerConfig } from '../framework/types';
import './auction-bids-modal.css';
import { confirmAction as confirmActionStd, confirmDelete } from '../framework/confirm';

const money = (value?: string | number | null) =>
  value == null || value === '' ? '—' : '¥' + Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 2 });

interface ItemRow {
  itemId: number;
  title: string;
  productName?: string;
  picThumb?: string;
  startPrice?: string | number;
  currentPrice?: string | number;
  depositAmount?: string | number;
  bidCount?: number;
  status?: number;
  statusName?: string;
  startTimeText?: string;
  endTimeText?: string;
  finalPrice?: string | number | null;
  winnerMaskedName?: string | null;
  orderId?: number | null;
  sessionId?: number | null;
  productId?: number;
  skuId?: number;
  startTime?: number;
  endTime?: number;
  buyoutPrice?: string | number | null;
  hasReserve?: boolean;
}

/** 管理端拍品详情（编辑回读）：卡片字段 + 关联商品资料。 */
interface ItemDetail {
  itemId: number;
  title?: string;
  sessionId?: number | null;
  startPrice?: string | number;
  buyoutPrice?: string | number | null;
  startTime?: number;
  endTime?: number;
  productName?: string;
  productBrief?: string;
  productDesc?: string | null;
  productPrice?: string | number;
  marketPrice?: string | number;
  pics?: string[];
  ownProduct?: boolean;
}

interface BidRow {
  bidId: number;
  username?: string;
  nickname?: string;
  bidPrice?: string | number;
  isBuyout?: number;
  statusName?: string;
  status?: number;
  ip?: string;
  addTimeText?: string;
}

interface Stats {
  totalItems: number;
  runningItems: number;
  soldItems: number;
  unsoldItems: number;
  dealRate: number;
  avgPremiumRate: number;
  totalBids: number;
  frozenDepositTotal: string | number;
  penaltyTotal: string | number;
}

const stampToText = (stamp?: number) => {
  if (!stamp) return '';
  const d = new Date(stamp * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const textToStamp = (value: string) => Math.floor(new Date(value.replace(/-/g, '/')).getTime() / 1000);

const STATUS_OPTIONS = [
  { label: '全部状态', value: '' },
  { label: '草稿', value: 0 },
  { label: '预告', value: 1 },
  { label: '竞价中', value: 2 },
  { label: '已成交', value: 3 },
  { label: '流拍', value: 4 },
  { label: '已撤拍', value: 5 },
  { label: '强制结束', value: 6 },
];

/** 拍卖商品管理（商品 → 拍卖 → 拍卖商品）。 */
export default function AuctionItems() {
  const { t } = useI18n();
  const [reloadKey, setReloadKey] = useState(0);
  const [stats, setStats] = useState<Stats | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('create');
  const [drawerInitial, setDrawerInitial] = useState<Record<string, any>>({});
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [sessions, setSessions] = useState<Array<{ sessionId: number; sessionName: string }>>([]);
  const [bidsItem, setBidsItem] = useState<ItemRow | null>(null);
  const [bids, setBids] = useState<BidRow[]>([]);
  const [bidsLoading, setBidsLoading] = useState(false);

  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<number | string>('');
  const [sessionId, setSessionId] = useState<number>();
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [rows, setRows] = useState<ItemRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const bidRequest = useRef(0);
  const editRequest = useRef(0);
  const reload = () => setReloadKey((key) => key + 1);
  const filtered = Boolean(keyword || status !== '' || sessionId);
  const reset = () => {
    setKeyword('');
    setStatus('');
    setSessionId(undefined);
    setPage(1);
  };

  useEffect(() => {
    let active = true;
    apiGet<Stats>('/promotion/auction/stats/overview')
      .then(data => { if (active) setStats(data); })
      .catch(() => { if (active) setStats(null); });
    apiGet<typeof sessions>('/promotion/auction/session/list')
      .then(data => { if (active) setSessions(Array.isArray(data) ? data : []); })
      .catch(() => { if (active) setSessions([]); });
    return () => { active = false; };
  }, [reloadKey]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    const timer = window.setTimeout(async () => {
      try {
        const data = await apiGet<{ records: ItemRow[]; total: number }>('/promotion/auction/item/list', {
          page, size, keyword: keyword.trim() || undefined, status: status === '' ? undefined : status, sessionId,
        });
        if (!active) return;
        const last = Math.max(1, Math.ceil(data.total / size));
        if (page > last) {
          setPage(last);
          return;
        }
        setRows(data.records);
        setTotal(data.total);
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    }, keyword ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [keyword, status, sessionId, page, size, reloadKey]);

  const openCreate = () => {
    editRequest.current++;
    setDrawerMode('create');
    setEditingId(null);
    setDrawerInitial({
      productName: '',
      pics: [] as string[],
      marketPrice: undefined,
      productBrief: '',
      productDesc: '',
      title: '',
      sessionId: undefined,
      startPrice: undefined,
      reservePrice: undefined,
      buyoutPrice: undefined,
      startText: '',
      endText: '',
    });
    setDrawerOpen(true);
  };

  /** 编辑 = 编辑拍品 + 其关联商品资料：经管理端详情接口回读商品字段。 */
  const openEdit = async (row: ItemRow) => {
    const request = ++editRequest.current;
    setDrawerMode('edit');
    setEditingId(row.itemId);
    let detail: ItemDetail | null = null;
    try {
      detail = await apiGet<ItemDetail>('/promotion/auction/item/detail', { id: row.itemId });
    } catch {
      detail = null;
    }
    if (request !== editRequest.current) return;
    if (!detail) {
      Toast.error({ content: t('拍品详情加载失败，请重试') });
      return;
    }
    // 表单「市场价」对应前台实际展示的 product_price 列（两列不一致的存量
    // 商品以展示列为准，避免编辑一保存就悄悄改掉前台划线价）。
    const shownPrice = Number(detail.productPrice);
    const marketPrice = shownPrice > 0 ? shownPrice : Number(detail.marketPrice) || undefined;
    setDrawerInitial({
      productName: detail.productName || row.productName || '',
      pics: detail.pics && detail.pics.length > 0 ? detail.pics : row.picThumb ? [row.picThumb] : [],
      marketPrice,
      productBrief: detail.productBrief || '',
      productDesc: descHtmlToEditorHtml(detail.productDesc || ''),
      title: detail.title || row.title || '',
      sessionId: detail.sessionId ?? row.sessionId ?? undefined,
      startPrice: detail.startPrice != null ? Number(detail.startPrice) : undefined,
      reservePrice: undefined,
      buyoutPrice: detail.buyoutPrice != null ? Number(detail.buyoutPrice) : undefined,
      startText: stampToText(detail.startTime ?? row.startTime),
      endText: stampToText(detail.endTime ?? row.endTime),
    });
    setDrawerOpen(true);
  };

  const save = async (payload: Record<string, any>) => {
    if (!String(payload.productName || '').trim()) {
      Toast.error({ content: t('请填写商品名称') });
      return;
    }
    const pics = (payload.pics as string[] | undefined) || [];
    if (pics.length === 0) {
      Toast.error({ content: t('请至少上传一张商品图片') });
      return;
    }
    if (!(Number(payload.marketPrice) > 0)) {
      Toast.error({ content: t('请填写市场价') });
      return;
    }
    if (!String(payload.title || '').trim()) {
      Toast.error({ content: t('拍品标题不能为空') });
      return;
    }
    if (!payload.startText || !payload.endText) {
      Toast.error({ content: t('请填写开始与结束时间') });
      return;
    }
    const startTime = textToStamp(payload.startText);
    const endTime = textToStamp(payload.endText);
    if (!(endTime > startTime)) {
      Toast.error({ content: t('结束时间必须晚于开始时间') });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/promotion/auction/item/save', {
        itemId: drawerMode === 'edit' ? editingId : undefined,
        productName: String(payload.productName).trim(),
        pics,
        marketPrice: payload.marketPrice,
        productBrief: payload.productBrief || '',
        productDesc: editorHtmlToDescHtml(String(payload.productDesc || '')),
        title: payload.title,
        sessionId: payload.sessionId || undefined,
        startPrice: payload.startPrice,
        reservePrice: payload.reservePrice || undefined,
        buyoutPrice: payload.buyoutPrice || undefined,
        startTime,
        endTime,
      });
      Toast.success({ content: t('保存成功') });
      setDrawerOpen(false);
      reload();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const confirmAction = (title: string, fn: () => Promise<void>) => {
    confirmActionStd({
      title,
      onOk: async () => {
        try {
          await fn();
          Toast.success({ content: t('操作成功') });
          reload();
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
        }
      },
    });
  };

  const loadBids = async (row: ItemRow) => {
    const request = ++bidRequest.current;
    setBids([]);
    setBidsItem(row);
    setBidsLoading(true);
    try {
      const data = await apiGet<{ records: BidRow[] }>('/promotion/auction/bid/list', { itemId: row.itemId, pageSize: 100 });
      if (request !== bidRequest.current) return;
      setBids(data?.records || []);
    } catch (error) {
      if (request !== bidRequest.current) return;
      Toast.error({ content: error instanceof Error ? error.message : t('加载失败') });
      setBids([]);
    } finally {
      if (request === bidRequest.current) setBidsLoading(false);
    }
  };

  const voidBid = (bid: BidRow) => {
    confirmDelete({
      title: t('确认作废这笔出价吗？作废后将按剩余出价重算当前价。'),
      onOk: async () => {
        try {
          await apiPost('/promotion/auction/bid/void', { bidId: bid.bidId });
          Toast.success({ content: t('已作废') });
          if (bidsItem) void loadBids(bidsItem);
          reload();
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
        }
      },
    });
  };

  const actions = (row: ItemRow) => {
    const editable = row.status === 0 || row.status === 1;
    const canEnd = row.status === 1 || row.status === 2;
    const run = (action: 'cancel' | 'forceEnd' | 'del', message: string) =>
      confirmAction(message, async () => { await apiPost('/promotion/auction/item/' + action, { itemId: row.itemId }); });
    return (
      <div className="ai-actions">
        {editable && <Button theme="borderless" size="small" onClick={() => openEdit(row)}>{t('编辑')}</Button>}
        <Button theme="borderless" size="small" onClick={() => loadBids(row)}>{t('出价记录')}</Button>
        {(editable || canEnd) && (
          <Dropdown trigger="click" position="bottomRight" render={
            <Dropdown.Menu>
              {editable && <Dropdown.Item onClick={() => run('cancel', t('确认撤拍吗？已冻结的保证金将全额解冻。'))}>{t('撤拍')}</Dropdown.Item>}
              {canEnd && <Dropdown.Item onClick={() => run('forceEnd', t('确认强制结束吗？将立即解冻全部保证金且不生成订单。'))}>{t('强制结束')}</Dropdown.Item>}
              {editable && <Dropdown.Item type="danger" onClick={() => run('del', t('确认删除该拍品吗？'))}>{t('删除')}</Dropdown.Item>}
            </Dropdown.Menu>
          }>
            <Button theme="borderless" type="tertiary" size="small" aria-label={t('更多操作')} icon={<Ellipsis size={17} />} />
          </Dropdown>
        )}
      </div>
    );
  };

  const drawerConfig: FormDrawerConfig = {
    createApi: '/promotion/auction/item/save',
    title: t('拍卖拍品'),
    width: 760,
    labelWidth: 110,
    sections: [
      {
        key: 'goods',
        title: t('商品资料'),
        fields: [
          { field: 'productName', label: t('商品名称'), type: 'input', required: true },
          {
            field: 'pics',
            label: t('商品图片'),
            type: 'custom',
            extraText: t('拍品即新建一个专属商品（不上架普通售卖）；首图为主图，可拖动排序'),
            render: ({ formApi, values }) => (
              <ImageUploader
                value={(values.pics as string[]) || []}
                onChange={(urls) => formApi?.setValue('pics', urls)}
              />
            ),
          },
          { field: 'marketPrice', label: t('市场价(元)'), type: 'number', required: true, extraText: t('前台拍品详情的划线价') },
          { field: 'productBrief', label: t('商品简介'), type: 'textarea' },
        ],
      },
      {
        key: 'detail',
        title: t('商品详情'),
        fields: [
          {
            field: 'productDesc',
            label: t('商品详情'),
            hideLabel: true,
            type: 'custom',
            render: ({ formApi, values }) => (
              <RichTextEditor
                value={values.productDesc || ''}
                onChange={(html) => formApi?.setValue('productDesc', html)}
                height={360}
              />
            ),
          },
        ],
      },
      {
        key: 'basic',
        title: t('拍品设置'),
        fields: [
          { field: 'title', label: t('拍品标题'), type: 'input', required: true },
          {
            field: 'sessionId',
            label: t('所属场次'),
            type: 'select',
            options: sessions.map((s) => ({ label: s.sessionName, value: s.sessionId })),
          },
          { field: 'startPrice', label: t('起拍价(元)'), type: 'number', required: true },
          {
            field: 'reservePrice',
            label: t('保留价(元)'),
            type: 'number',
            extraText: t('需在拍卖设置中开启保留价后生效；编辑时留空表示不修改原保留价'),
          },
          { field: 'buyoutPrice', label: t('一口价(元)'), type: 'number', extraText: t('留空 = 不设一口价') },
          {
            field: 'timeRange',
            label: t('竞拍时间'),
            type: 'custom',
            render: ({ formApi, values }) => (
              <div className="ai-dates">
                {['startText', 'endText'].map((field, index) => (
                  <label key={field}>
                    {index ? t('结束时间') : t('开始时间')}
                    <input type="datetime-local" step="1" value={(values[field] || '').replace(' ', 'T')}
                      onChange={event => formApi?.setValue(field, event.target.value.replace('T', ' '))} />
                  </label>
                ))}
              </div>
            ),
          },
        ],
      },
    ],
  };

  // 当前领先 = 有效出价（status=1）中的最高价者，与后端结拍口径
  // （find_top_valid_bid）一致；同价取 bidId 最大者。仅供出价记录弹窗的
  // 领先行标识与摘要条当前价呈现，纯呈现计算，不改数据、排序与接口。
  const leadingBid = bids.reduce<BidRow | null>((top, b) => {
    if (b.status !== 1) return top;
    if (!top) return b;
    const price = Number(b.bidPrice ?? 0);
    const topPrice = Number(top.bidPrice ?? 0);
    return price > topPrice || (price === topPrice && b.bidId > top.bidId) ? b : top;
  }, null);

  return (
    <div className="auction-items">
      {stats && (
        <div className="ai-metrics">
          {[
            { icon: Boxes, label: t('拍品总数'), value: stats.totalItems, note: t('已成交') + ' ' + stats.soldItems + '  ·  ' + t('流拍') + ' ' + stats.unsoldItems },
            { icon: Gavel, label: t('竞价中'), value: stats.runningItems, note: t('总出价数') + ' ' + stats.totalBids },
            { icon: Target, label: t('成交率'), value: stats.dealRate + '%', note: t('平均溢价') + ' ' + stats.avgPremiumRate + '%' },
            { icon: Wallet, label: t('冻结保证金'), value: money(stats.frozenDepositTotal), note: t('累计扣罚') + ' ' + money(stats.penaltyTotal) },
          ].map(({ icon: Icon, label, value, note }) => (
            <section key={label}>
              <span><Icon size={19} /></span>
              <div>{label}</div><strong>{value}</strong><small>{note}</small>
            </section>
          ))}
        </div>
      )}
      <section className="ai-board">
        <div className="ai-tools">
          <h1>{t('拍卖商品')}</h1>
          <Input prefix={<Search size={16} />} placeholder={t('搜索拍品标题')} aria-label={t('拍品标题')}
            value={keyword} showClear onChange={v => { setKeyword(v); setPage(1); }} />
          <Select placeholder={t('全部场次')} aria-label={t('所属场次')} value={sessionId} showClear filter
            optionList={sessions.map(s => ({ label: s.sessionName, value: s.sessionId }))}
            onChange={v => { setSessionId(v ? Number(v) : undefined); setPage(1); }} />
          <Button aria-label={t('刷新')} title={t('刷新')} type="tertiary" theme="borderless"
            icon={<RefreshCw size={16} />} onClick={reload} />
          <Button theme="solid" icon={<Plus size={16} />} onClick={openCreate}>{t('新建拍品')}</Button>
        </div>
        <div className="ai-tabs" role="group" aria-label={t('状态')}>
          {STATUS_OPTIONS.map(option => (
            <button type="button" key={option.value} aria-pressed={status === option.value}
              onClick={() => { setStatus(option.value); setPage(1); }}>
              {option.value === '' ? t('全部') : t(option.label)}
            </button>
          ))}
          {filtered && <button className="ai-reset" onClick={reset}>{t('重置筛选')}</button>}
        </div>
        <Spin spinning={loading}>
          <div className="ai-list" aria-busy={loading}>
            <div className="ai-grid ai-head">
              {['拍品信息', '状态', '当前价 / 起拍价', '保证金', '出价数', '竞拍时间', '操作'].map(label => <span key={label}>{t(label)}</span>)}
            </div>
            {!failed && rows.map(row => (
              <article key={row.itemId} className="ai-grid ai-row">
                <div className="ai-product">
                  <div className="ai-thumb">
                    <ImageIcon size={19} />
                    {row.picThumb && <img key={row.picThumb} loading="lazy" src={row.picThumb} alt="" onError={e => { e.currentTarget.hidden = true; }} />}
                  </div>
                  <div>
                    <b title={row.title}>{row.title || '—'}</b>
                    <small title={row.productName}>#{row.itemId}{row.productName && row.productName !== row.title ? ' · ' + row.productName : ''}</small>
                  </div>
                </div>
                <span className="ai-status" data-status={row.status}>{t(row.statusName || STATUS_OPTIONS.find(o => o.value === row.status)?.label || '—')}</span>
                <div className="ai-price">
                  <strong>{money(row.currentPrice)}</strong>
                  <small>{t('起拍')} {money(row.startPrice)}</small>
                </div>
                <div className="ai-deposit"><small>{t('保证金')}</small>{money(row.depositAmount)}</div>
                <div className="ai-count"><small>{t('出价数')}</small>{row.bidCount ?? 0}</div>
                <div className="ai-time">
                  <div>{t('始')} <time>{row.startTimeText || stampToText(row.startTime) || '—'}</time></div>
                  <div>{t('止')} <time>{row.endTimeText || stampToText(row.endTime) || '—'}</time></div>
                </div>
                {actions(row)}
                {row.status === 3 && (
                  <div className="ai-sale">
                    <span>{t('成交价')} <b>{money(row.finalPrice)}</b></span>
                    {row.winnerMaskedName && <span>{t('竞得人')} {row.winnerMaskedName}</span>}
                    {row.orderId && <span>{t('订单')} #{row.orderId}</span>}
                  </div>
                )}
              </article>
            ))}
            {!loading && (failed || !rows.length) && (
              <div className="ai-empty">
                <Gavel size={32} />
                {failed ? t('拍品加载失败') : filtered ? t('没有匹配的拍品') : t('暂无拍品')}
                {failed ? <Button onClick={reload}>{t('重试')}</Button> : filtered && <Button onClick={reset}>{t('重置筛选')}</Button>}
              </div>
            )}
          </div>
        </Spin>
        {!failed && <ListPager page={page} pageSize={size} total={total} onChange={setPage}
          onSizeChange={value => { setSize(value); setPage(1); }} />}
      </section>

      <FormDrawer
        visible={drawerOpen}
        mode={drawerMode}
        initialValues={drawerInitial}
        config={drawerConfig}
        saving={saving}
        onCancel={() => setDrawerOpen(false)}
        onSubmit={save}
      />

      <Modal
        className="auction-bids-modal__dialog"
        centered
        title={
          <>
            {t('出价记录')}
            {bidsItem ? <span className="auction-bids-modal__title-sub">· {bidsItem.title}</span> : null}
          </>
        }
        visible={!!bidsItem}
        onCancel={() => setBidsItem(null)}
        footer={null}
        style={{ maxWidth: 'calc(100vw - 24px)' }}
        width={760}
      >
        <div className="auction-bids-modal">
          {bidsItem ? (
            <div className="auction-bids-modal__summary">
              <div className="auction-bids-modal__stat">
                <span className="auction-bids-modal__stat-label">{t('起拍价')}</span>
                <span className="auction-bids-modal__stat-value">{`¥${bidsItem.startPrice ?? '-'}`}</span>
              </div>
              <div className="auction-bids-modal__stat">
                <span className="auction-bids-modal__stat-label">{t('当前价')}</span>
                <span className="auction-bids-modal__stat-value">
                  {`¥${leadingBid ? leadingBid.bidPrice ?? '-' : bidsItem.currentPrice ?? '-'}`}
                </span>
              </div>
            </div>
          ) : null}
          <Table
            scroll={{ x: 690 }}
            loading={bidsLoading}
            rowKey="bidId"
            pagination={false}
            dataSource={bids}
            onRow={(r: any) =>
              leadingBid && r?.bidId === leadingBid.bidId
                ? { className: 'auction-bids-modal__row--leading' }
                : {}
            }
            empty={<Empty description={t('暂无出价记录')} style={{ padding: '28px 0' }} />}
            columns={[
              {
                title: t('出价人'),
                dataIndex: 'username',
                render: (_: any, r: BidRow) => (
                  <span className="auction-bids-modal__bidder">{r.nickname || r.username || '-'}</span>
                ),
              },
              {
                title: t('出价'),
                dataIndex: 'bidPrice',
                render: (v: any, r: BidRow) => (
                  <span className="auction-bids-modal__price-cell">
                    <span className="auction-bids-modal__price">{`¥${v ?? '-'}`}</span>
                    {leadingBid && r.bidId === leadingBid.bidId ? (
                      <Tag color="green" className="auction-bids-modal__lead-tag">
                        {t('领先')}
                      </Tag>
                    ) : null}
                  </span>
                ),
              },
              {
                title: t('类型'),
                dataIndex: 'isBuyout',
                render: (v: number) => (
                  <Tag color={v === 1 ? 'orange' : 'grey'}>{v === 1 ? t('一口价') : t('竞价')}</Tag>
                ),
              },
              {
                title: t('状态'),
                dataIndex: 'statusName',
                render: (v: string, r: BidRow) => (
                  <Tag color={r.status === 2 ? 'grey' : 'green'}>{v || '-'}</Tag>
                ),
              },
              {
                title: 'IP',
                dataIndex: 'ip',
                render: (v: string) => <span className="auction-bids-modal__muted">{v}</span>,
              },
              {
                title: t('时间'),
                dataIndex: 'addTimeText',
                render: (v: string) => <span className="auction-bids-modal__muted">{v}</span>,
              },
              {
                title: t('操作'),
                dataIndex: 'actions',
                render: (_: unknown, r: BidRow) =>
                  r.status === 1 ? (
                    <Button theme="borderless" type="danger" size="small" onClick={() => voidBid(r)}>
                      {t('作废')}
                    </Button>
                  ) : null,
              },
            ]}
          />
        </div>
      </Modal>
    </div>
  );
}
