import React, { useEffect, useState } from 'react';
import {
  Card,
  Row,
  Col,
  Button,
  Tabs,
  TabPane,
  Input,
  Select,
  Tag,
  Typography,
  Modal,
  Spin,
  Space,
  SideSheet,
  Switch,
  Toast,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost, apiUpload } from '../api';
import { getCachedPlatformMode } from '../platformMode';
import { useI18n } from '../i18n';
import ListPage from '../framework/ListPage';
import ImageUploader from '../components/ImageUploader';
import type { ColumnConfig } from '../framework/types';

const { Text, Title } = Typography;

/* =========================================================================
 * 1. PromotionOverview (promotion0 / promotionManage 营销概览)
 * 契约对齐: java/view/admin/src/views/promotion/manage/List.vue
 * labels: 活动名称, 活动类型, 活动时间, 状态, 操作
 * props: promotionName, typeText, timeText
 * ========================================================================= */
/** 活动类型 → 对应管理页，供「查看」跳转（旧版 List.vue toPage：type 5 满赠 → reward-gift 列表）。 */
const PROMOTION_TYPE_PAGES: Array<[string, string]> = [
  ['优惠券', 'couponManage'],
  ['限时秒杀', 'seckillManage'],
  ['秒杀', 'seckillManage'],
  ['限时折扣', 'limitdiscountManage'],
  ['满减', 'fullReductionManage'],
  ['满送', 'rewardGiftManage'],
  ['满赠', 'rewardGiftManage'],
  ['拼团', 'grouponPromotionManage'],
  ['赠品', 'productGiftManage'],
];

function promotionPageOf(row: any): string {
  const text = String(row?.typeText || row?.promotionTypeName || row?.type || '');
  return PROMOTION_TYPE_PAGES.find(([key]) => text.includes(key))?.[1] || 'promotion0';
}

function asCount(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/** 旧版 activityStatusText：未开始 / 进行中 / 已过期。 */
function activityStatus(row: any): { text: string; color: string } {
  const now = Date.now();
  const start = Date.parse(String(row?.startTime || row?.startDate || ''));
  const end = Date.parse(String(row?.endTime || row?.endDate || ''));
  if (Number.isFinite(start) && start > now) return { text: '未开始', color: 'grey' };
  if (Number.isFinite(end) && end < now) return { text: '已过期', color: 'red' };
  return { text: '进行中', color: 'green' };
}

/** 「商家常用」九宫格入口（旧版 List.vue，admin 类型才显示日历签到/余额充值）。 */
const QUICK_ENTRIES: Array<{ name: string; tip: string; badge: string; page: string; adminOnly?: boolean }> = [
  { name: '优惠券', tip: '向客户发放店铺优惠券', badge: '券', page: 'couponManage' },
  { name: '限时秒杀', tip: '快速抢购引导顾客更多消费', badge: '秒', page: 'seckillManage' },
  { name: '满减', tip: '购满一定金额或件数享受优惠', badge: '减', page: 'fullReductionManage' },
  { name: '满送', tip: '购满一定金额或件数享受优惠', badge: '送', page: 'rewardGiftManage' },
  { name: '限时折扣', tip: '设置商品限时打折促销', badge: '折', page: 'limitdiscountManage' },
  { name: '日历签到', tip: '每日签到领取积分或奖励', badge: '签', page: 'signInSettingManage', adminOnly: true },
  { name: '赠品', tip: '设置赠品, 回馈客户', badge: '赠', page: 'productGiftManage' },
  { name: '余额充值', tip: '充值店铺余额', badge: '充', page: 'rechargeSettingManage', adminOnly: true },
];

/** 「活动记录」7 类型 Tab（旧版 promotionStatusList；满减后端按 [3,4] 两个 type 查）。 */
const ACTIVITY_TABS: Array<{ label: string; value: number; typeParam?: string }> = [
  { label: '全部', value: 0 },
  { label: '秒杀', value: 1, typeParam: '1' },
  { label: '优惠券', value: 2, typeParam: '2' },
  { label: '限时折扣', value: 6, typeParam: '6' },
  { label: '满减', value: 3, typeParam: '3,4' },
  { label: '满赠', value: 5, typeParam: '5' },
  { label: '拼团', value: 7, typeParam: '7' },
];

const gotoPage = (page: string) => {
  window.location.href = `${window.location.origin}/admin/?page=${page}`;
};

export function PromotionOverview() {
  const { t } = useI18n();
  const [counts, setCounts] = useState<Record<number, number | null>>({ 1: null, 2: null, 3: null });
  const [timeType, setTimeType] = useState(1);
  const [activityType, setActivityType] = useState(0);
  const [isAdmin] = useState(() => localStorage.getItem('adminType') === 'admin');

  // 统计来自真实接口；接口不可用显示 --，不再编造 activeCount:12 之类的假数据。
  useEffect(() => {
    apiGet<Record<string, unknown>>('/promotion/promotion/getPromotionCount')
      .then((data) =>
        setCounts({
          1: asCount(data?.timeType1Count ?? data?.activeCount),
          2: asCount(data?.timeType2Count ?? data?.expiringCount),
          3: asCount(data?.timeType3Count ?? data?.notStartedCount),
        }),
      )
      .catch(() => {
        /* 保持 null，界面显示 -- */
      });
  }, []);

  const cards: Array<{ type: number; label: string; color?: string }> = [
    { type: 1, label: '进行中活动', color: 'var(--semi-color-primary)' },
    { type: 2, label: '7天内到期' },
    { type: 3, label: '未开始活动', color: 'var(--semi-color-success)' },
  ];

  const columns: ColumnConfig<any>[] = [
    {
      title: '活动名称',
      dataIndex: 'promotionName',
      width: 200,
      render: (v: any) => v || '-',
    },
    {
      title: '活动类型',
      dataIndex: 'typeText',
      width: 140,
      render: (v: any) => <Tag color="blue">{v || '-'}</Tag>,
    },
    {
      title: '活动时间',
      dataIndex: 'timeText',
      width: 220,
      render: (v: any) => v || '-',
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: (_: any, row: any) => {
        const status = activityStatus(row);
        return <Tag color={status.color as any}>{t(status.text)}</Tag>;
      },
    },
    {
      title: '操作',
      dataIndex: 'actions',
      width: 100,
      render: (_: any, row: any) => (
        <Button theme="borderless" type="primary" onClick={() => gotoPage(promotionPageOf(row))}>
          {t('查看')}
        </Button>
      ),
    },
  ];

  const quickEntries = QUICK_ENTRIES.filter((entry) => !entry.adminOnly || isAdmin);
  const activeTab = ACTIVITY_TABS.find((tab) => tab.value === activityType);
  const typeQuery = activeTab?.typeParam ? { type: activeTab.typeParam } : {};

  return (
    <div>
      <Row gutter={16} style={{ marginBottom: 20 }}>
        {cards.map((card) => (
          <Col span={8} key={card.type}>
            <div
              onClick={() => setTimeType(card.type)}
              style={{ cursor: 'pointer', outline: timeType === card.type ? '2px solid var(--semi-color-primary)' : 'none', borderRadius: 4 }}
            >
              <Card>
                <Text type="secondary">{t(card.label)}</Text>
                <div style={{ fontSize: 24, fontWeight: 'bold', marginTop: 8, color: card.color }}>
                  {counts[card.type] === null ? '--' : t('{count} 个', { count: counts[card.type] as number })}
                </div>
              </Card>
            </div>
          </Col>
        ))}
      </Row>

      {/* 商家常用：对齐旧版 List.vue 九宫格快捷入口 */}
      <Title heading={5} style={{ marginBottom: 12 }}>{t('商家常用')}</Title>
      <Row gutter={16} style={{ marginBottom: 24 }}>
        {quickEntries.map((entry) => (
          <Col span={6} key={entry.page} style={{ marginBottom: 16 }}>
            <div
              onClick={() => gotoPage(entry.page)}
              style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '16px 20px', background: 'var(--semi-color-fill-0)', borderRadius: 4 }}
            >
              <div
                style={{
                  flexShrink: 0,
                  width: 40,
                  height: 40,
                  borderRadius: 4,
                  marginRight: 10,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: '#df4544',
                  color: '#fff',
                  fontSize: 18,
                  fontWeight: 600,
                }}
              >
                {t(entry.badge)}
              </div>
              <div>
                <div style={{ fontSize: 14 }}>{t(entry.name)}</div>
                <div style={{ color: 'var(--semi-color-text-2)', fontSize: 12, lineHeight: '16px', marginTop: 4 }}>{t(entry.tip)}</div>
              </div>
            </div>
          </Col>
        ))}
      </Row>

      {/* 活动记录：7 类型 Tab，切换后由 ListPage 依赖 query 变化自动重新拉取 */}
      <Title heading={5} style={{ marginBottom: 12 }}>{t('活动记录')}</Title>
      <Tabs
        type="card"
        activeKey={String(activityType)}
        onChange={(key) => setActivityType(Number(key))}
        style={{ marginBottom: 12 }}
      >
        {ACTIVITY_TABS.map((tab) => (
          <TabPane tab={t(tab.label)} itemKey={String(tab.value)} key={tab.value} />
        ))}
      </Tabs>

      <ListPage
        api="/promotion/productPromotion/list"
        rowKey="promotionId"
        columns={columns}
        query={{ timeType, ...typeQuery }}
        filters={[{ field: 'keyword', label: '活动名称', type: 'input' }]}
      />
    </div>
  );
}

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
type CardGroupRow = { groupId: number; groupName: string; deliveryType: 'code' | 'link' };

function CardPassword({ value }: { value: string }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  return <Space>
    <span style={{ overflowWrap: 'anywhere' }}>{shown ? value : '••••••'}</span>
    <Button size="small" theme="borderless" onClick={() => setShown(!shown)}>
      {shown ? t('隐藏') : t('查看')}
    </Button>
  </Space>;
}

function ECardSwitch({ id, value, group = false, disabled, onSaved }: {
  id: number; value: number; group?: boolean; disabled: boolean; onSaved: () => void;
}) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  const label = group ? t('启用分组') : t('是否使用');
  const change = async (checked: boolean) => {
    if (saving || disabled) return;
    setSaving(true);
    try {
      const ok = await apiPost<boolean | null>(group ? '/product/eCardGroup/updateField' : '/product/eCard/updateField',
        { id, field: 'isUse', val: checked ? 1 : 0 });
      if (ok === false) throw new Error(t('状态更新失败'));
      onSaved();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('状态更新失败') });
    } finally {
      setSaving(false);
    }
  };
  return <Switch aria-label={label} checked={Number(value) === 1} disabled={disabled || saving}
    loading={saving} onChange={change} />;
}

function ECardList({ groupId, readOnly }: { groupId: number; readOnly: boolean }) {
  const { t } = useI18n();
  const query = React.useMemo(() => ({ groupId }), [groupId]);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const [revision, setRevision] = useState(0);
  const [uploading, setUploading] = useState(false);
  const copyCard = async (row: Record<string, any>) => {
    try {
      await navigator.clipboard.writeText([row.cardNumber, row.cardPwd].join('\n'));
      Toast.success({ content: t('已复制卡券名称和密码') });
    } catch {
      Toast.error({ content: t('复制失败，请允许浏览器访问剪贴板') });
    }
  };
  const upload = async (file: File) => {
    if (uploading) return;
    setUploading(true);
    try {
      await apiUpload('/product/eCardGroup/import', file, { groupId: String(groupId) });
      Toast.success({ content: t('导入成功') });
      setRevision(n => n + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('导入失败') });
    } finally {
      setUploading(false);
    }
  };
  return <>
    {!readOnly && <div style={{ marginBottom: 12 }}>
      <Text type="tertiary">{t('导入 .xlsx 文件时，首行为表头，第一列为卡券名称，第二列为卡券密码。')}</Text>
      <input ref={fileInput} type="file" hidden accept=".xlsx" onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void upload(file);
      }} />
    </div>}
    <ListPage reloadVersion={revision} api="/product/eCard/list" query={query} rowKey="cardId"
      actionWidth={readOnly ? 80 : 190} rowActionsPosition="before"
      rowActions={row => <Button theme="borderless" size="small" title={t('复制卡券名称和密码')}
        onClick={() => copyCard(row)}>{t('复制')}</Button>}
      filters={[{ field: 'keyword', label: '卡券名称', type: 'input' }]}
      columns={[
        { title: '卡券ID', dataIndex: 'cardId', width: 86 },
        { title: '卡券名称', dataIndex: 'cardNumber', width: 200 },
        { title: '卡券密码', dataIndex: 'cardPwd', width: 180,
          render: (value, row) => <CardPassword key={row.cardId} value={value} /> },
        { title: '是否使用', dataIndex: 'isUse', width: 100,
          render: (value, row) => <ECardSwitch id={row.cardId} value={value}
            disabled={readOnly || Number(row.orderId) > 0} onSaved={() => setRevision(n => n + 1)} /> },
        { title: '创建时间', dataIndex: 'addTime', width: 168 },
      ]}
      toolbarExtra={!readOnly && <Button loading={uploading} onClick={() => fileInput.current?.click()}>
        {t('批量导入电子卡券')}
      </Button>}
      drawer={readOnly ? undefined : {
        title: '电子卡券', addText: '添加电子卡券', width: 520, idField: 'cardId',
        createApi: '/product/eCard/create', updateApi: '/product/eCard/update', deleteApi: '/product/eCard/del',
        toPayload: values => ({ groupId, cardNumber: values.cardNumber, cardPwd: values.cardPwd, isUse: Number(values.isUse ?? 0) }),
        sections: [{ key: 'card', title: '卡券信息', fields: [
          { field: 'cardNumber', label: t('卡券名称'), type: 'input', required: true },
          { field: 'cardPwd', label: t('卡券密码'), type: 'input', required: true },
          { field: 'isUse', label: t('是否使用'), type: 'radio', initValue: 0,
            options: [{ label: t('未使用'), value: 0 }, { label: t('已使用'), value: 1 }] },
        ] }],
      }}
    />
  </>;
}

export function ECard() {
  const [activeGroup, setActiveGroup] = useState<CardGroupRow | null>(null);
  const [revision, setRevision] = useState(0);
  const readOnly = (localStorage.getItem('adminType') || 'admin') === 'admin' && getCachedPlatformMode().mode === 'govern';
  const { t } = useI18n();
  const columns: ColumnConfig<any>[] = [
    { title: '分组ID', dataIndex: 'groupId', width: 90 },
    { title: '分组名称', dataIndex: 'groupName', width: 180 },
    { title: t('发放方式'), dataIndex: 'deliveryType', width: 110,
      render: type => type === 'link' ? <Tag color="blue">{t('固定链接')}</Tag> : t('独立卡密') },
    {
      title: '启用分组',
      dataIndex: 'isUse',
      width: 110,
      render: (value, row) => <ECardSwitch group id={row.groupId} value={value}
        disabled={readOnly} onSaved={() => setRevision(n => n + 1)} />,
    },
    { title: '备注', dataIndex: 'remark', width: 200, render: (v: any) => v || '--' },
    { title: '创建时间', dataIndex: 'addTime', width: 170 },
    { title: '修改时间', dataIndex: 'upTime', width: 170 },
    // 编辑/删除由 ListPage 的 drawer（createApi / deleteApi）渲染，
    // 这里不再放无 onClick 的假按钮，避免同表格出现两个「操作」列。
  ];

  return (
    <div>
      <ListPage
        api="/product/eCardGroup/list" reloadVersion={revision}
        actionWidth={readOnly ? 120 : 230}
        rowActions={(row: CardGroupRow) => row.deliveryType === 'link' ? null : (
          <Button size="small" theme="borderless" onClick={() => setActiveGroup(row)}>{t('查看卡列表')}</Button>
        )}
        rowKey="groupId"
        columns={columns}
        filters={[
          { field: 'keyword', label: '分组名称', type: 'input' },
        ]}
        drawer={readOnly ? undefined : {
          title: '电子卡券分组',
          idField: 'groupId',
          toPayload: (values, mode) => ({
            groupName: values.groupName,
            remark: values.remark,
            ...(values.deliveryType === 'link' ? {
              linkUrl: String(values.linkUrl || '').trim(),
              syncHistory: mode === 'edit' && Number(values.syncHistory) === 1,
            } : {}),
            ...(mode === 'create' ? { isUse: Number(values.isUse) === 1 ? 1 : 0 } : {}),
          }),
          addText: '添加卡券分组',
          width: 600,
          createApi: '/product/eCardGroup/create',
          detailApi: '/product/eCardGroup/detail',
          updateApi: '/product/eCardGroup/update',
          deleteApi: '/product/eCardGroup/del',
          sections: [
            {
              key: 'basic',
              title: '基础配置',
              fields: [
                { field: 'groupName', label: t('分组名称'), type: 'input', required: true },
                { field: 'deliveryType', label: t('发放方式'), type: 'radio', initValue: 'code',
                  visibleWhen: mode => mode === 'create',
                  options: [{ label: t('独立卡密'), value: 'code' }, { label: t('固定链接'), value: 'link' }],
                  extraText: t('独立卡密每件发一张，固定链接可重复发放。创建后不能切换方式。') },
                { field: 'linkUrl', label: t('固定链接'), type: 'textarea', required: true,
                  visibleWhen: (_, values) => values.deliveryType === 'link',
                  placeholder: 'https://…',
                  rules: [{ required: true, pattern: /^https?:\/\/[^\s/]+\S*$/i,
                    message: t('请填写一个完整的 http:// 或 https:// 链接') }],
                  extraText: t('发货后，买家可在订单详情中查看并复制链接。') },
                { field: 'syncHistory', label: t('同步历史订单'), type: 'switch', initValue: 0,
                  visibleWhen: (mode, values) => mode === 'edit' && values.deliveryType === 'link',
                  checkedText: t('将替换此分组所有已发订单中的链接'),
                  uncheckedText: t('仅用于后续发货，已发订单保留原链接') },
                { field: 'isUse', label: t('启用分组'), type: 'switch', initValue: 0, visibleWhen: mode => mode === 'create',
                  checkedText: t('可在商品中绑定'), uncheckedText: t('暂不允许商品绑定') },
                { field: 'remark', label: t('备注'), type: 'textarea' },
              ],
            },
          ],
        }}
      />
      <SideSheet visible={!!activeGroup} width="min(1080px, 96vw)"
        title={t('查看卡列表') + (activeGroup ? ' · ' + activeGroup.groupName : '')}
        onCancel={() => setActiveGroup(null)}>
        {activeGroup && <ECardList key={activeGroup.groupId} groupId={activeGroup.groupId} readOnly={readOnly} />}
      </SideSheet>
    </div>
  );
}

/* GiftCard 已迁移至独立页面 pages/GiftCards.tsx（储值卡/兑换卡分流 + 卡列表 +
 * 绑定商品，对齐旧版 promotion/giftCard 的 List/Info），此处不再保留简化版。 */

/* Lottery 已迁移至独立页面 pages/Lottery.tsx（三步表单 + 九宫格 + 用户管理，
 * 对齐旧版 promotion/lottery 的 Info/List/UserManage），此处不再保留简化版。 */
