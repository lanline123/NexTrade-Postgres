import React, { useEffect, useState } from 'react';
import {
  Button,
  Input,
  Select,
  Tag,
  Typography,
  Modal,
  Popconfirm,
  Spin,
  Space,
  SideSheet,
  Switch,
  TextArea,
  Toast,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost, apiUpload } from '../api';
import { getCachedPlatformMode } from '../platformMode';
import { useI18n } from '../i18n';
import { Plus } from 'lucide-react';
import ECardGroupDrawer from './ECardGroupDrawer';
import ListPage from '../framework/ListPage';
import ImageUploader from '../components/ImageUploader';
import type { ColumnConfig } from '../framework/types';

const { Text } = Typography;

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

/* 多行粘贴导入（我方新增）：一行一条，行内分隔符拆「卡券名称/卡券密码」，
 * 只有一段时该段同时作名称与密码（自动补齐）；空行跳过；
 * 分隔符一侧为空、或与本次粘贴重复的行标为有误，导入时留在编辑框里。 */
type PasteRow = {
  lineNo: number; raw: string; name: string; pwd: string; auto: boolean; error: string;
};

function splitPasteLine(raw: string): string[] {
  const line = raw.trim();
  const dash = line.match(/^(.*?)\s*-{2,}\s*(.*)$/);
  if (dash) return [dash[1].trim(), dash[2].trim()];
  for (const sep of ['\t', '|', ';', ',', '，', '；']) {
    const idx = line.indexOf(sep);
    if (idx >= 0) return [line.slice(0, idx).trim(), line.slice(idx + 1).trim()];
  }
  const space = line.match(/^(\S+)\s+(.+)$/);
  if (space) return [space[1], space[2].trim()];
  return [line];
}

function parsePasteText(text: string): { rows: PasteRow[]; emptyCount: number } {
  const rows: PasteRow[] = [];
  let emptyCount = 0;
  const seen = new Map<string, number>();
  text.split(/\r\n|\r|\n/).forEach((raw, i) => {
    if (!raw.trim()) { emptyCount += 1; return; }
    const parts = splitPasteLine(raw);
    const row: PasteRow = { lineNo: i + 1, raw, name: '', pwd: '', auto: false, error: '' };
    if (parts.length === 1) {
      row.name = row.pwd = parts[0];
      row.auto = true;
    } else {
      [row.name, row.pwd] = parts;
      if (!row.name) row.error = '名称为空';
      else if (!row.pwd) row.error = '密码为空';
    }
    if (!row.error) {
      const key = `${row.name}\u0000${row.pwd}`;
      const first = seen.get(key);
      if (first !== undefined) row.error = `与第 ${first} 行重复`;
      else seen.set(key, row.lineNo);
    }
    rows.push(row);
  });
  return { rows, emptyCount };
}

function ECardList({ groupId, readOnly }: { groupId: number; readOnly: boolean }) {
  const { t } = useI18n();
  const query = React.useMemo(() => ({ groupId }), [groupId]);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const [revision, setRevision] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [showPastePwd, setShowPastePwd] = useState(false);
  const [pasteImporting, setPasteImporting] = useState(false);
  const [pasteResult, setPasteResult] = useState('');
  const pasteParsed = React.useMemo(() => parsePasteText(pasteText), [pasteText]);
  const pasteValid = pasteParsed.rows.filter(r => !r.error);
  const pasteAuto = pasteValid.filter(r => r.auto).length;
  const pasteErrs = pasteParsed.rows.filter(r => r.error);
  const maskPastePwd = (p: string) => showPastePwd || p.length <= 2
    ? (showPastePwd ? p : `${p.charAt(0)}••`)
    : `${p.slice(0, 1)}•••${p.slice(-1)}`;
  const importPaste = async () => {
    if (pasteImporting || pasteValid.length === 0) return;
    setPasteImporting(true);
    setPasteResult('');
    const failed: PasteRow[] = [...pasteErrs];
    let success = 0;
    // 复用现有单条创建接口逐条导入，失败行留在编辑框里改好可再导入
    for (const row of pasteValid) {
      try {
        await apiPost('/product/eCard/create',
          { groupId, cardNumber: row.name, cardPwd: row.pwd, isUse: 0 });
        success += 1;
      } catch {
        failed.push(row);
      }
    }
    failed.sort((a, b) => a.lineNo - b.lineNo);
    setPasteText(failed.map(r => r.raw).join('\n'));
    setPasteImporting(false);
    if (success > 0) setRevision(n => n + 1);
    setPasteResult(failed.length
      ? t('导入完成：成功 {success} 条，失败 {failed} 行留在编辑框里，改好后可再点导入。',
        { success, failed: failed.length })
      : t('导入完成：成功 {success} 条，失败 0 行。', { success }));
    if (success > 0) Toast.success({ content: t('导入成功') });
    else Toast.error({ content: t('导入失败') });
  };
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
    {!readOnly && pasteMode && <div style={{
      marginBottom: 16, border: '1.5px dashed #e8730c', borderRadius: 12,
      background: '#fffdf9', padding: 18,
    }}>
      <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>
        {t('多行粘贴导入')}
        <Tag color="orange" style={{ marginLeft: 8 }}>{t('新增模式')}</Tag>
      </div>
      <ul style={{ margin: '0 0 14px', paddingLeft: 20, color: '#4a4f5e', fontSize: 14 }}>
        <li>{t('一行一条：直接把多行内容粘贴进来，自动按行拆分。')}</li>
        <li>{t('行内用 Tab、逗号、分号、竖线、---- 或空格分隔「卡券名称」与「卡券密码」。')}</li>
        <li>{t('一行只有一段时，该段同时作名称与密码（预览里标「自动补齐」）。')}</li>
        <li>{t('空行自动跳过；分隔符一侧为空、或与本次粘贴重复的行标为有误，导入时留在框里。')}</li>
      </ul>
      <div style={{ fontWeight: 600, marginBottom: 8 }}>{t('粘贴区（一行一条）')}</div>
      <TextArea value={pasteText} autosize={{ minRows: 7, maxRows: 16 }}
        placeholder={t('在这里粘贴，一行一条，例如：\n账号1----密码1\n账号2,密码2')}
        onChange={v => { setPasteText(v); setPasteResult(''); }} />
      <Space wrap style={{ marginTop: 14 }}>
        <Tag color="green">{t('可导入')} {pasteValid.length} {t('条')}</Tag>
        <Tag color="orange">{t('自动补齐')} {pasteAuto} {t('条')}</Tag>
        <Tag color="red">{t('有误')} {pasteErrs.length} {t('行')}</Tag>
        <Tag color="grey">{t('空行跳过')} {pasteParsed.emptyCount} {t('行')}</Tag>
      </Space>
      {pasteErrs.length > 0 && <div style={{
        marginTop: 12, background: '#fdecea', border: '1px solid #f3c2bb', color: '#8c2b20',
        borderRadius: 8, padding: '10px 14px', fontSize: 14,
      }}>
        {t('有 {count} 行有误（第 {lines} 行），导入时这些行会留在编辑框里，其余正常导入。',
          { count: pasteErrs.length, lines: pasteErrs.map(r => r.lineNo).join('、') })}
      </div>}
      <div style={{ display: 'flex', alignItems: 'center', marginTop: 18 }}>
        <div style={{ flex: 1, fontWeight: 600 }}>{t('拆分预览')}</div>
        <Button theme="borderless" size="small" onClick={() => setShowPastePwd(!showPastePwd)}>
          {showPastePwd ? t('隐藏密码') : t('显示密码')}
        </Button>
        <Button theme="borderless" size="small"
          onClick={() => { setPasteText(''); setPasteResult(''); }}>{t('清空')}</Button>
      </div>
      <div style={{ border: '1px solid #e5e8f0', borderRadius: 10, overflow: 'hidden', marginTop: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead><tr style={{ background: '#f5f6fa', textAlign: 'left' }}>
            <th style={{ padding: '11px 14px', width: 56 }}>{t('行号')}</th>
            <th style={{ padding: '11px 14px' }}>{t('卡券名称')}</th>
            <th style={{ padding: '11px 14px' }}>{t('卡券密码')}</th>
            <th style={{ padding: '11px 14px', width: 150 }}>{t('状态')}</th>
          </tr></thead>
          <tbody>
            {pasteParsed.rows.map(row => <tr key={row.lineNo}
              style={row.error ? { background: '#fff8f7' } : undefined}>
              <td style={{ padding: '11px 14px', borderTop: '1px solid #e5e8f0' }}>{row.lineNo}</td>
              <td style={{ padding: '11px 14px', borderTop: '1px solid #e5e8f0', wordBreak: 'break-all' }}>
                {row.name || t('（空）')}</td>
              <td style={{ padding: '11px 14px', borderTop: '1px solid #e5e8f0', wordBreak: 'break-all' }}>
                {row.pwd ? maskPastePwd(row.pwd) : t('（空）')}</td>
              <td style={{ padding: '11px 14px', borderTop: '1px solid #e5e8f0' }}>
                {row.error
                  ? <Tag color="red">{t('有误')}：{t(row.error)}</Tag>
                  : row.auto
                    ? <Tag color="orange">{t('自动补齐')}</Tag>
                    : <Tag color="green">{t('正常')}</Tag>}
              </td>
            </tr>)}
          </tbody>
        </table>
        {pasteParsed.rows.length === 0 && <div style={{
          padding: '34px 16px', textAlign: 'center', color: '#6b7280',
        }}>{t('编辑框是空的，粘贴内容后这里实时显示拆分结果。')}</div>}
      </div>
      <Space wrap style={{ marginTop: 16 }}>
        <Button theme="solid" type="warning" loading={pasteImporting}
          disabled={pasteValid.length === 0} onClick={() => void importPaste()}>
          {t('导入这 {count} 条', { count: pasteValid.length })}
        </Button>
        <Text type="tertiary">{t('成功的进下方卡列表，有误行留在编辑框里改。')}</Text>
      </Space>
      {pasteResult && <div style={{
        marginTop: 14, borderRadius: 8, padding: '12px 14px', fontSize: 14,
        background: '#e8f6f0', border: '1px solid #b5dfcb', color: '#0d5c40',
      }}>{pasteResult}</div>}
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
      toolbarExtra={!readOnly && <Space wrap>
        <Button loading={uploading} onClick={() => fileInput.current?.click()}>
          {t('批量导入电子卡券')}
        </Button>
        <Button type="warning" theme={pasteMode ? 'solid' : 'light'}
          style={{ border: '1.5px dashed #e8730c' }}
          onClick={() => setPasteMode(!pasteMode)}>
          {pasteMode ? t('切回文件/单条导入') : t('多行粘贴导入')}
        </Button>
        <Text type="tertiary">
          {t('当前模式')}：{pasteMode ? t('多行粘贴导入') : t('文件 / 单条导入')}
        </Text>
      </Space>}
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
  const [editor, setEditor] = useState<number | 'new' | null>(null);
  const removeGroup = async (id: number) => {
    try {
      await apiPost('/product/eCardGroup/del', { id });
      Toast.success(t('删除成功'));
      setRevision(n => n + 1);
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('删除失败'));
    }
  };
  const [activeGroup, setActiveGroup] = useState<CardGroupRow | null>(null);
  const [revision, setRevision] = useState(0);
  const readOnly = (localStorage.getItem('adminType') || 'admin') === 'admin' && getCachedPlatformMode().mode === 'govern';
  const { t } = useI18n();
  const columns: ColumnConfig<any>[] = [
    { title: '分组ID', dataIndex: 'groupId', width: 90 },
    { title: '分组名称', dataIndex: 'groupName', width: 180 },
    { title: t('发放方式'), dataIndex: 'deliveryType', width: 110,
      render: type => type === 'link' ? <Tag color="blue">{t('固定内容')}</Tag> : t('独立卡密') },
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
  ];

  return (
    <div>
      <ListPage
        api="/product/eCardGroup/list" reloadVersion={revision}
        actionWidth={readOnly ? 120 : 230}
        toolbarExtra={!readOnly && <Button theme="solid" icon={<Plus size={16} />}
          onClick={() => setEditor('new')}>{t('添加卡券分组')}</Button>}
        rowActions={(row: CardGroupRow) => <>
          {!readOnly && <>
            <Button size="small" theme="borderless" onClick={() => setEditor(row.groupId)}>{t('编辑')}</Button>
            <Popconfirm title={t('确定删除？')} okType="danger" onConfirm={() => removeGroup(row.groupId)}>
              <Button size="small" theme="borderless" type="danger">{t('删除')}</Button>
            </Popconfirm>
          </>}
          {row.deliveryType !== 'link' &&
            <Button size="small" theme="borderless" onClick={() => setActiveGroup(row)}>{t('查看卡列表')}</Button>}
        </>}
        rowKey="groupId"
        columns={columns}
        filters={[{ field: 'keyword', label: '分组名称', type: 'input' }]}
      />
      {!readOnly && <ECardGroupDrawer groupId={editor} onClose={() => setEditor(null)}
        onSaved={() => { setEditor(null); setRevision(n => n + 1); }} />}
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
