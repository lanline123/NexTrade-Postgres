import React, { useEffect, useState } from 'react';
import {
  Button,
  Input,
  Select,
  Tag,
  Modal,
  Popconfirm,
  Spin,
  Toast,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { getCachedPlatformMode } from '../platformMode';
import { useI18n } from '../i18n';
import { ArrowDownWideNarrow, CircleAlert, FileText, KeyRound, LayoutGrid, List, Pencil, Plus, RefreshCw, Search, Tickets, Trash2, X } from 'lucide-react';
import { ListPager } from '../framework/ListControls';
import { ECardInventory, ECardSwitch } from './ECardInventory';
import './ecard-manager.css';
import ECardGroupDrawer from './ECardGroupDrawer';
import ListPage from '../framework/ListPage';
import ImageUploader from '../components/ImageUploader';
import type { ColumnConfig } from '../framework/types';

export { PromotionOverview } from './PromotionOverview';

/* =========================================================================
* 2. PromotionStyle (promotionStyleManage 营销配图，挂 营销 › 营销样式 三级)
* tigshop v6 view/admin/src/views/promotion/productStyle/{List,Info}.vue，
* 菜单 authority：promotion（营销）› promotionStyle（营销样式）›
* promotionStyleManage（营销配图）；后端 /promotion/productStyle/* 已有。
* labels: 商品边框, 活动背景, 边框图, H5背景图, PC背景图, 活动名称, 活动时间,
* 活动未开始, 活动进行中, 活动已结束, 名称, 类型, 商品数, 活动状态,
* 起止时间, 是否开启, 创建时间, 操作
* props: styleId, styleName, styleType, styleTypeName, styleImage, pcImage,
* startTime, endTime, status, productCount, activityStatus, addTime,
* productIds, groupIds, brandIds
* ========================================================================= */
function fmtEpoch(v: any): string {
const n = Number(v);
if (!Number.isFinite(n) || n <= 0) return '--';
const d = new Date(n * 1000);
const p = (x: number) => String(x).padStart(2, '0');
return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function timeFieldValue(v: any): string {
if (v === null || v === undefined || v === '') return '';
if (typeof v === 'number' || /^\d+$/.test(String(v))) {
const s = fmtEpoch(v);
return s === '--'? '': s;
}
return String(v);
}

function idsFieldValue(v: any): string {
if (Array.isArray(v)) return v.join(',');
return v === null || v === undefined? '': String(v);
}

function parseIds(v: any): number[] {
if (Array.isArray(v)) return v.map(Number).filter((n) => Number.isFinite(n) && n > 0);
return String(v || '')
.split(/[,，\s]+/)
.map(Number)
.filter((n) => Number.isFinite(n) && n > 0);
}

function normalizeTime(v: any, endOfDay: boolean): string {
const s = timeFieldValue(v).trim();
if (!s) return '';
if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} ${endOfDay? '23:59:59': '00:00:00'}`;
return s;
}

export function PromotionStyle() {
const { t} = useI18n();
const columns: ColumnConfig<any>[] = [
{ title: 'ID', dataIndex: 'styleId', width: 70},
{
title: '配图',
dataIndex: 'styleImage',
width: 90,
render: (v: any) =>
v? (
<img
src={v}
alt=""
style={{ width: 56, height: 56, objectFit: 'contain', borderRadius: 4, background: 'var(--semi-color-fill-0)'}}
/>
): (
'--'
),
},
{ title: '名称', dataIndex: 'styleName', width: 160},
{
title: '类型',
dataIndex: 'styleTypeName',
width: 120,
render: (v: any, row: any) => v || (row?.styleType === 2? t('活动背景'): t('商品边框')),
},
{ title: '商品数', dataIndex: 'productCount', width: 90, render: (v: any) => v?? 0},
{
title: '活动状态',
dataIndex: 'activityStatus',
width: 110,
render: (s: any, row: any) => {
const text =
row?.activityStatusName ||
(s === 2? t('活动进行中'): s === 3? t('活动已结束'): t('活动未开始'));
const color = s === 2? 'green': s === 3? 'grey': 'orange';
return <Tag color={color}>{text}</Tag>;
},
},
{
title: '起止时间',
dataIndex: 'startTime',
width: 300,
render: (_: any, row: any) => `${fmtEpoch(row?.startTime)} ~ ${fmtEpoch(row?.endTime)}`,
},
{
title: '是否开启',
dataIndex: 'status',
width: 100,
render: (v: any) => (
<Tag color={Number(v) === 1? 'green': 'grey'}>{Number(v) === 1? t('开启'): t('关闭')}</Tag>
),
},
{ title: '创建时间', dataIndex: 'addTime', width: 170, render: (v: any) => fmtEpoch(v)},
// 编辑/删除由 ListPage 的 drawer（createApi / deleteApi）渲染，
// 这里不再放无 onClick 的假按钮，避免同表格出现两个「操作」列。
];

const imageField = (field: string, label: string, required = false) => ({
field,
label: t(label),
type: 'custom' as const,
required,
render: ({ formApi, values}: any) => (
<ImageUploader
value={values[field]? [values[field]]: []}
onChange={(urls: string[]) => formApi?.setValue(field, urls[0] || '')}
max={1}
/>
),
});

const timeField = (field: string, label: string) => ({
field,
label: t(label),
type: 'custom' as const,
render: ({ formApi, values}: any) => (
<Input
value={timeFieldValue(values[field])}
placeholder="yyyy-MM-dd HH:mm:ss"
onChange={(v: string) => formApi?.setValue(field, v)}
/>
),
});

const idsField = (field: string, label: string) => ({
field,
label: t(label),
type: 'custom' as const,
render: ({ formApi, values}: any) => (
<Input
value={idsFieldValue(values[field])}
placeholder={t('多个 ID 用逗号分隔，留空表示不限制')}
onChange={(v: string) => formApi?.setValue(field, v)}
/>
),
});

return (
<div>
<ListPage
api="/promotion/productStyle/list"
rowKey="styleId"
columns={columns}
filters={[
{ field: 'keyword', label: '活动名称', type: 'input'},
{
field: 'styleType',
label: '活动类型',
type: 'select',
options: [
{ label: '商品边框', value: 1},
{ label: '活动背景', value: 2},
],
},
{
field: 'activityStatus',
label: '活动状态',
type: 'select',
options: [
{ label: '活动未开始', value: 1},
{ label: '活动进行中', value: 2},
{ label: '活动已结束', value: 3},
],
},
]}
drawer={{
title: '营销配图',
addText: '新增配图',
width: 640,
createApi: '/promotion/productStyle/create',
updateApi: '/promotion/productStyle/update',
deleteApi: '/promotion/productStyle/del',
detailApi: '/promotion/productStyle/detail',
idField: 'styleId',
toPayload: (values: Record<string, any>) => ({
styleName: values.styleName,
styleType: Number(values.styleType || 1),
styleImage: values.styleImage || '',
pcImage: values.pcImage || '',
startTime: normalizeTime(values.startTime, false),
endTime: normalizeTime(values.endTime, true),
status: Number(values.status?? 1),
productIds: parseIds(values.productIds),
groupIds: parseIds(values.groupIds),
brandIds: parseIds(values.brandIds),
}),
sections: [
{
key: 'basic',
title: '基础配置',
fields: [
{ field: 'styleName', label: t('活动名称'), type: 'input', required: true},
{
field: 'styleType',
label: t('样式类型'),
type: 'select',
required: true,
initValue: 1,
options: [
{ label: t('商品边框'), value: 1},
{ label: t('活动背景'), value: 2},
],
},
imageField('styleImage', '边框图 / H5背景图', true),
imageField('pcImage', 'PC背景图'),
timeField('startTime', '活动开始时间'),
timeField('endTime', '活动结束时间'),
{
field: 'status',
label: t('是否开启'),
type: 'radio',
initValue: 1,
options: [
{ label: t('开启'), value: 1},
{ label: t('关闭'), value: 0},
],
},
],
},
{
key: 'scope',
title: '适用范围',
fields: [
idsField('productIds', '适用商品 ID'),
idsField('groupIds', '适用分组 ID'),
idsField('brandIds', '适用品牌 ID'),
],
},
],
}}
/>
</div>
);
}

/* =========================================================================
 * 3. RewardGift (rewardGiftManage 满赠活动)
 * 契约对齐: java/view/admin/src/views/promotion/productActivity/rewardGift/List.vue
 * labels: 添加满赠优惠活动, 活动名称, 满额条件, 赠品名称, 起止时间, 状态, 操作
 * props: promotionName, limitAmount, giftName, startTime, endTime, status
 * ========================================================================= */
export function RewardGift() {
  const { t } = useI18n();
  const columns: ColumnConfig<any>[] = [
    { title: '活动名称', dataIndex: 'promotionName', width: 180 },
    {
      title: '满额条件',
      dataIndex: 'limitAmount',
      width: 130,
      render: (v: any) => t('满 ¥{amount}', { amount: Number(v || 0).toFixed(2) }),
    },
    { title: '赠品名称', dataIndex: 'giftName', width: 180, render: (v: any) => v || '--' },
    {
      title: '起止时间',
      dataIndex: 'timeRange',
      width: 220,
      render: (_: any, row: any) => `${row.startTime || '--'} ~ ${row.endTime || '--'}`,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (s: any) => <Tag color={s === 1 ? 'green' : 'grey'}>{s === 1 ? t('进行中') : t('未开启')}</Tag>,
    },
    // 编辑/删除由 ListPage 的 drawer（createApi / deleteApi）渲染，
    // 这里不再放无 onClick 的假按钮，避免同表格出现两个「操作」列。
  ];

  return (
    <div>
      <ListPage
        api="/promotion/productPromotion/list"
        query={{ promotionType: 3 }}
        rowKey="promotionId"
        columns={columns}
        filters={[
          { field: 'promotionName', label: '活动名称', type: 'input' },
        ]}
        drawer={{
          title: '添加满赠优惠活动',
          addText: '添加满赠优惠活动',
          width: 600,
          createApi: '/promotion/productPromotion/create',
          updateApi: '/promotion/productPromotion/update',
          deleteApi: '/promotion/productPromotion/del',
          sections: [
            {
              key: 'basic',
              title: '基础配置',
              fields: [
                { field: 'promotionName', label: t('活动名称'), type: 'input', required: true },
                { field: 'limitAmount', label: t('满额条件(元)'), type: 'input', required: true },
                { field: 'giftName', label: t('赠品名称'), type: 'input', required: true },
              ],
            },
          ],
        }}
      />
    </div>
  );
}

/* =========================================================================
 * 4. SignInSetting (signInSettingManage 积分签到)
 * 契约对齐: java/view/admin/src/views/promotion/signInSetting/List.vue
 * labels: 名称, 赠送积分, 排序, 操作
 * props: name, points, sortOrder
 * ========================================================================= */
export function SignInSetting() {
  const { t } = useI18n();
  const columns: ColumnConfig<any>[] = [
    { title: '名称', dataIndex: 'name', width: 160 },
    {
      title: '赠送积分',
      dataIndex: 'points',
      width: 130,
      render: (v: any) => <Tag color="orange">{t('+{points} 积分', { points: v || 10 })}</Tag>,
    },
    { title: '排序', dataIndex: 'sortOrder', width: 100, render: (v: any) => v ?? 50 },
    // 编辑/删除由 ListPage 的 drawer（createApi / deleteApi）渲染，
    // 这里不再放无 onClick 的假按钮，避免同表格出现两个「操作」列。
  ];

  return (
    <div>
      <ListPage
        api="/promotion/signInSetting/list"
        rowKey="id"
        columns={columns}
        filters={[
          { field: 'name', label: '名称', type: 'input' },
        ]}
        drawer={{
          title: '签到规则配置',
          addText: '添加签到奖励',
          width: 600,
          createApi: '/promotion/signInSetting/create',
          updateApi: '/promotion/signInSetting/update',
          deleteApi: '/promotion/signInSetting/del',
          sections: [
            {
              key: 'basic',
              title: '规则配置',
              fields: [
                { field: 'name', label: t('规则名称'), type: 'input', required: true },
                { field: 'points', label: t('赠送积分'), type: 'input', required: true },
                { field: 'sortOrder', label: t('排序'), type: 'input' },
              ],
            },
          ],
        }}
      />
    </div>
  );
}

/* =========================================================================
 * 5. ECard (eCardManage 电子卡券)
 * 契约对齐: java/view/admin/src/views/promotion/eCard/List.vue
 * labels: 分组ID, 分组名称, 是否使用, 备注, 创建时间, 修改时间, 操作
 * props: groupId, groupName, isUse, remark, addTime, upTime
 * ========================================================================= */
type CardGroupRow = {
  groupId: number;
  groupName: string;
  deliveryType: 'code' | 'link';
  isUse: number;
  remark?: string;
  addTime: string;
  upTime: string;
};

export function ECard() {
  const { t } = useI18n();
  const readOnly = (localStorage.getItem('adminType') || 'admin') === 'admin' && getCachedPlatformMode().mode === 'govern';
  const [editor, setEditor] = useState<number | 'new' | null>(null);
  const [activeGroup, setActiveGroup] = useState<CardGroupRow | null>(null);
  const [rows, setRows] = useState<CardGroupRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('groupId');
  const [list, setList] = useState(() => localStorage.getItem('admin.ecard.view') === 'list');
  const returnTo = React.useRef<{ top: number; id: number } | null>(null);
  const container = React.useRef<HTMLElement>(null);
  React.useLayoutEffect(() => {
    const scroller = container.current?.closest('.page-content');
    if (!scroller) return;
    if (activeGroup) scroller.scrollTop = 0;
    else if (returnTo.current) {
      scroller.scrollTop = returnTo.current.top;
      container.current?.querySelector<HTMLButtonElement>('[data-open-group="' + returnTo.current.id + '"]')?.focus({ preventScroll: true });
      returnTo.current = null;
    }
  }, [activeGroup]);
  const pageSize = 12;
  const refresh = () => setRevision(n => n + 1);
  const changeView = (value: boolean) => {
    setList(value);
    try { localStorage.setItem('admin.ecard.view', value ? 'list' : 'cards'); } catch { /* 本次会话仍可切换 */ }
  };

  useEffect(() => {
    let current = true;
    setLoading(true);
    setFailed(false);
    apiGet<{ records: CardGroupRow[]; total: number }>('/product/eCardGroup/list', {
      page, size: pageSize, keyword, sortField: sort, sortOrder: sort === 'groupName' ? 'asc' : 'desc',
    }).then(result => {
      if (!current) return;
      const last = Math.max(1, Math.ceil(result.total / pageSize));
      if (page > last) { setPage(last); return; }
      setRows(result.records ?? []);
      setTotal(result.total);
    }).catch(() => { if (current) setFailed(true); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [keyword, sort, page, revision]);

  const find = (value: string) => {
    setSearch(value);
    setKeyword(value.trim());
    setPage(1);
    refresh();
  };
  const removeGroup = async (id: number) => {
    try {
      const ok = await apiPost('/product/eCardGroup/del', { id });
      if (ok === false) throw new Error(t('删除失败'));
      Toast.success(t('删除成功'));
      refresh();
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('删除失败'));
    }
  };

  const renderGroup = (row: CardGroupRow) => {
    const shared = row.deliveryType === 'link';
    const Icon = shared ? FileText : KeyRound;
    const enabled = Number(row.isUse) === 1;
    return <article className="ec-ticket" key={row.groupId} data-kind={shared ? 'link' : 'code'}>
      <div className="ec-name">
        <span className="ec-symbol"><Icon size={20} /></span>
        <div><h3 title={row.groupName}>{row.groupName}</h3><small>ID {row.groupId}</small></div>
      </div>
      <span className="ec-kind">{shared ? t('固定内容') : t('独立卡密')}</span>
      <div className="ec-toggle">
        <span>{enabled ? t('已启用') : t('已停用')}</span>
        <ECardSwitch group id={row.groupId} value={row.isUse} disabled={readOnly || loading} onSaved={refresh} />
      </div>
      <div className="ec-note" title={row.remark || ''}>{row.remark || t('暂无备注')}</div>
      <div className="ec-dates">
        <span title={row.addTime}><span>{t('创建时间')}</span>{row.addTime || '—'}</span>
        <span title={row.upTime}><span>{t('修改时间')}</span>{row.upTime || '—'}</span>
      </div>
      <div className="ec-actions">
        {!shared && <Button theme="light" size="small" icon={<Tickets size={15} />}
          data-open-group={row.groupId} onClick={() => {
            returnTo.current = { top: container.current?.closest('.page-content')?.scrollTop ?? 0, id: row.groupId };
            setActiveGroup(row);
          }}>{t('查看卡列表')}</Button>}
        {!readOnly && <>
          <Button size="small" theme={shared ? 'light' : 'borderless'} type={shared ? 'primary' : 'tertiary'}
            icon={<Pencil size={14} />} onClick={() => setEditor(row.groupId)}>{shared ? t('编辑内容') : t('编辑')}</Button>
          <Popconfirm title={t('确定删除分组「{name}」？', { name: row.groupName })} okType="danger"
            okText={t('删除')} cancelText={t('取消')} onConfirm={() => removeGroup(row.groupId)}>
            <Button className="ec-delete" theme="borderless" type="tertiary" size="small"
              icon={<Trash2 size={15} />} aria-label={t('删除') + ' ' + row.groupName} title={t('删除')} />
          </Popconfirm>
        </>}
        {readOnly && shared && <span>{t('只读')}</span>}
      </div>
    </article>;
  };

  if (activeGroup) return <section className="ec-manager" ref={container}>
    <ECardInventory group={activeGroup} readOnly={readOnly} onBack={() => setActiveGroup(null)} />
  </section>;

  return <section className="ec-manager" ref={container}>
    <div className="ec-toolbar">
      <div className="ec-controls">
        <Input prefix={<Search size={16} />} placeholder={t('搜索分组名称')} aria-label={t('分组名称')}
          value={search} showClear onChange={v => { setSearch(v); if (!v && keyword) find(''); }}
          onEnterPress={() => find(search)} />
        <Button onClick={() => find(search)}>{t('搜索')}</Button>
        <Select aria-label={t('排序方式')} value={sort} prefix={<ArrowDownWideNarrow size={16} />}
          onChange={v => { setSort(String(v)); setPage(1); }}
          optionList={[
            { value: 'groupId', label: t('最新创建') },
            { value: 'upTime', label: t('最近修改') },
            { value: 'groupName', label: t('名称升序') },
          ]} />
      </div>
      <div className="ec-commands">
        <Button theme="borderless" type="tertiary" aria-label={t('刷新')} title={t('刷新')} disabled={loading}
          icon={<RefreshCw size={16} />} onClick={refresh} />
        <div className="ec-views" role="group" aria-label={t('展示方式')}>
          <button type="button" aria-pressed={!list} aria-label={t('卡片视图')} title={t('卡片视图')}
            onClick={() => changeView(false)}><LayoutGrid size={16} /></button>
          <button type="button" aria-pressed={list} aria-label={t('列表视图')} title={t('列表视图')}
            onClick={() => changeView(true)}><List size={17} /></button>
        </div>
        {!readOnly && <Button theme="solid" icon={<Plus size={16} />} onClick={() => setEditor('new')}>{t('添加卡券分组')}</Button>}
      </div>
    </div>
    <div className="ec-meta">
      <span aria-live="polite">{failed ? t('加载失败') : loading ? t('加载中') : t('共 {total} 个分组', { total })}</span>
      {keyword && <button type="button" onClick={() => find('')}>{t('清空筛选')} <X size={13} /></button>}
      {readOnly && <Tag>{t('只读')}</Tag>}
    </div>
    <Spin spinning={loading}>
      {failed || !rows.length ? <div className="ec-empty">
        {!loading && <>
          {failed ? <CircleAlert size={36} /> : <Tickets size={40} />}
          <strong>{failed ? t('卡券分组加载失败') : keyword ? t('没有匹配的分组') : t('暂无卡券分组')}</strong>
          {failed ? <Button onClick={refresh}>{t('重新加载')}</Button> : keyword ?
            <Button onClick={() => find('')}>{t('清空筛选')}</Button> : !readOnly &&
            <Button theme="solid" icon={<Plus size={16} />} onClick={() => setEditor('new')}>{t('添加卡券分组')}</Button>}
        </>}
      </div> : <div className={list ? 'ec-groups ec-list' : 'ec-groups ec-grid'}>
        {list && <div className="ec-labels">
          <span>{t('分组名称')}</span><span>{t('发放方式')}</span><span>{t('启用分组')}</span>
          <span>{t('备注')}</span><span>{t('创建时间')} / {t('修改时间')}</span><span>{t('操作')}</span>
        </div>}
        {rows.map(renderGroup)}
      </div>}
    </Spin>
    {!failed && total > pageSize && <ListPager page={page} total={total} pageSize={pageSize} onChange={setPage} />}
    {!readOnly && <ECardGroupDrawer groupId={editor} onClose={() => setEditor(null)}
      onSaved={() => {
        if (editor === 'new') { setSearch(''); setKeyword(''); setSort('groupId'); setPage(1); }
        setEditor(null); refresh();
      }} />}
  </section>;
}
/* GiftCard 已迁移至独立页面 pages/GiftCards.tsx（储值卡/兑换卡分流 + 卡列表 +
 * 绑定商品，对齐旧版 promotion/giftCard 的 List/Info），此处不再保留简化版。 */

/* Lottery 已迁移至独立页面 pages/Lottery.tsx（三步表单 + 九宫格 + 用户管理，
 * 对齐旧版 promotion/lottery 的 Info/List/UserManage），此处不再保留简化版。 */
