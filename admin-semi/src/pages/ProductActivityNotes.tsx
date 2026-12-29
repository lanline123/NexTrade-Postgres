import { useEffect, useState } from 'react';
import { Button, Card, DatePicker, Input, InputNumber, Radio, RadioGroup, Select, SideSheet, Space, Switch, Table, Tag, TextArea, Toast, Typography } from '@douyinfe/semi-ui';
import { IconPlus } from '@douyinfe/semi-icons';
import { apiGet, apiPost } from '../api';
import ProductPicker from '../components/ProductPicker';
import ImageUploader from '../components/ImageUploader';
import { newActivityBanner, type ActivityBanner } from '../../../shared/product-detail/activityBanner';
import { confirmDelete } from '../framework/confirm';
import { useI18n } from '../i18n';
import './product-activity-notes.css';

interface Note {
  id: string;
  label: string;
  title: string;
  color: string;
  description: string;
  link: string;
  scope: 'all' | 'product' | 'category';
  ids: number[];
  start: number;
  end: number;
  enabled: boolean;
  sort: number;
  promotionId?: number;
  banner?: ActivityBanner;
}

const path = '/promotion/activityNotes';
const scopes = { all: '全部商品', product: '指定商品', category: '指定分类' };
const blank = (): Note => ({
  id: Date.now().toString(36), label: '', title: '', color: '#dd7037', description: '', link: '',
  scope: 'all', ids: [], start: 0, end: 0, enabled: true, sort: 100,
});

interface Category { categoryId: number; categoryName: string; children?: Category[] }
function options(nodes: Category[], prefix = ''): { label: string; value: number }[] {
  return nodes.flatMap(node => {
    const label = prefix + node.categoryName;
    return [{ label, value: Number(node.categoryId) }, ...options(node.children || [], label + ' / ')];
  });
}

function Sample({ note }: { note: Note }) {
  const { t } = useI18n();
  return <div className="activity-note-sample">
    <span style={{ color: note.color }}>{note.label || t('签收须知')}</span>
    <strong>{note.title || t('商品签收提示')}</strong>
  </div>;
}

export default function ProductActivityNotes() {
  const { t } = useI18n();
  const [rows, setRows] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<Note>();
  const [jump, setJump] = useState(false);
  const [categories, setCategories] = useState<ReturnType<typeof options>>([]);
  const load = async () => {
    setLoading(true);
    setFailed(false);
    try { setRows(await apiGet<Note[]>(path)); }
    catch { setFailed(true); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (draft?.scope !== 'category' || categories.length) return;
    apiGet<Category[] | { records: Category[] }>('/product/category/getAllCategory')
      .then(data => setCategories(options(Array.isArray(data) ? data : data.records)))
      .catch(() => Toast.error(t('分类加载失败')));
  }, [draft?.scope, categories.length, t]);

  const edit = (item: Note) => { setJump(Boolean(item.link)); setDraft(item); };
  const change = (patch: Partial<Note>) => setDraft(current => current && { ...current, ...patch });
  const banner = draft?.banner;
  const updateBanner = (patch: Partial<ActivityBanner>) => change({ banner: { ...(banner ?? newActivityBanner()), ...patch } });
  const persist = async (items: Note[]) => {
    setSaving(true);
    try {
      const result = await apiPost<Note[]>(path, { items, previous: rows });
      setRows(result);
      setDraft(undefined);
      Toast.success(t('保存成功'));
    } catch (e) {
      Toast.error(e instanceof Error ? e.message : t('保存失败'));
    } finally { setSaving(false); }
  };
  const upsert = (note: Note) => persist(rows.some(row => row.id === note.id)
    ? rows.map(row => row.id === note.id ? note : row) : [...rows, note]);
  const submit = () => {
    if (!draft) return;
    const item = { ...draft, label: draft.label.trim(), title: draft.title.trim(),
      description: draft.description.trim(), link: jump ? draft.link.trim() : '' };
    if (!item.label || !item.title) return Toast.warning(t('请填写活动标签和标题'));
    if (!jump && !item.description) return Toast.warning(t('请填写详细说明'));
    if (jump && !/^(?:\/pages\/|https:\/\/)\S+$/.test(item.link)) return Toast.warning(t('请填写站内页面路径或 HTTPS 链接'));
    if (item.scope !== 'all' && !item.ids.length) return Toast.warning(t('请选择适用商品或分类'));
    if (item.ids.length > 200) return Toast.warning(t('最多选择200项'));
    if (item.end && item.end <= item.start) return Toast.warning(t('结束时间应晚于开始时间'));
    void upsert(item);
  };
  const date = (v: number, empty: string) => v ? new Date(v * 1000).toLocaleString('zh-CN', { hour12: false }) : t(empty);
  const isNew = !rows.some(row => row.id === draft?.id);
  return <Card title={t('商品活动说明')} headerExtraContent={<Button theme="solid" icon={<IconPlus />}
    disabled={loading || failed || saving || rows.length >= 200} onClick={() => edit(blank())}>{t('新增说明')}</Button>}>
    <Typography.Paragraph type="tertiary">{t('商品详情只显示一张横幅。按排序从小到大依次匹配，值相同按列表顺序。没有符合条件的横幅时仅展示活动列表。活动说明不参与订单计价。')}</Typography.Paragraph>
    {failed ? <Button onClick={load}>{t('加载失败，点击重试')}</Button> :
      <Table<Note> dataSource={rows} rowKey="id" loading={loading} scroll={{ x: 940 }} pagination={{ pageSize: 15 }}
        empty={t('暂无活动说明，点击「新增说明」设置第一条活动。')} columns={[
          { title: t('排序'), dataIndex: 'sort', width: 70 },
          { title: t('横幅'), width: 82, render: (_, n) => n.banner?.enabled ? <Tag color="orange">{t('已设置')}</Tag> : '—' },
          { title: t('活动标签与标题'), width: 290, render: (_, n) => <Sample note={n} /> },
          { title: t('适用范围'), width: 125, render: (_, n) => t(scopes[n.scope]) + (n.ids.length ? ' (' + n.ids.length + ')' : '') },
          { title: t('生效时间'), width: 190, render: (_, n) => !n.start && !n.end ? t('长期有效') :
            <div>{date(n.start, '立即生效')}<br />{date(n.end, '长期有效')}</div> },
          { title: t('点击行为'), width: 102, render: (_, n) => <Tag>{t(n.link ? '跳转页面' : '弹出说明')}</Tag> },
          { title: t('启用'), width: 76, render: (_, n) => <Switch checked={n.enabled} disabled={saving} onChange={enabled => void upsert({ ...n, enabled })} /> },
          { title: t('操作'), width: 128, fixed: 'right', render: (_, n) => <Space>
            <Button size="small" theme="borderless" disabled={saving} onClick={() => edit(n)}>{t('编辑')}</Button>
            <Button size="small" theme="borderless" type="danger" disabled={saving} onClick={() => confirmDelete({
              title: t('删除活动说明'), content: n.title, onOk: () => persist(rows.filter(row => row.id !== n.id))
            })}>{t('删除')}</Button>
          </Space> },
        ]} />}
    <SideSheet title={t(isNew ? '新增活动说明' : '编辑活动说明')} visible={!!draft} width="min(560px, 100vw)"
      onCancel={() => !saving && setDraft(undefined)} footer={<Space>
        <Button disabled={saving} onClick={() => setDraft(undefined)}>{t('取消')}</Button>
        <Button theme="solid" loading={saving} onClick={submit}>{t('保存')}</Button>
      </Space>}>
      {draft && <div className="activity-note-editor">
        <div className="activity-note-preview"><Sample note={draft} /><span>›</span></div>
        <div>{t('活动标签与颜色')}<div className="activity-note-pair">
          <Input placeholder={t('例如：签收须知')} value={draft.label} maxLength={12} onChange={label => change({ label })} />
          <input aria-label={t('标签颜色')} type="color" value={draft.color} onChange={e => change({ color: e.target.value })} />
        </div></div>
        <div>{t('活动标题')}<Input value={draft.title} placeholder={t('例如：商品签收提示')} maxLength={80} onChange={title => change({ title })} /></div>
        <div>{t('点击行为')}<RadioGroup value={jump ? 'link' : 'text'} onChange={e => setJump(e.target.value === 'link')}>
          <Radio value="text">{t('弹出说明')}</Radio><Radio value="link">{t('跳转页面')}</Radio>
        </RadioGroup></div>
        {jump && <Input value={draft.link} placeholder="/pages/... 或 https://..." onChange={link => change({ link })} />}
        <div>{t(jump ? '补充说明（可选）' : '详细说明')}<TextArea rows={4} maxCount={1500} maxLength={1500}
          value={draft.description} onChange={description => change({ description })} /></div>
        <Space>{t('展示活动横幅')}<Switch checked={!!banner?.enabled} onChange={enabled => updateBanner({ enabled })} /></Space>
        {banner?.enabled && <div className="activity-banner-settings">
          <div className="activity-banner-preview" style={{ background: banner.background }}>
            <div style={{ color: draft.color }}>
              {banner.image ? <img src={banner.image} alt="" /> : <b>{draft.label || t('活动标签')}</b>}
              {banner.badge && <small>{banner.badge}</small>}
            </div>
            <div>{draft.title || t('活动标题')}{banner.subtitle && <div>{banner.subtitle}</div>}</div>
            <span style={{ color: draft.color }}>{banner.button || t('立即查看')}</span>
          </div>
          <Typography.Text type="tertiary">{t('横幅沿用活动标题、标签颜色和点击行为。上传图片后替换左侧标签文字。')}</Typography.Text>
          <ImageUploader single value={banner.image ? [banner.image] : []} onChange={images => updateBanner({ image: images[0] || '' })} />
          <Input prefix={t('左侧小标签')} maxLength={12} value={banner.badge} onChange={badge => updateBanner({ badge })} />
          <Input prefix={t('副标题')} maxLength={80} value={banner.subtitle} onChange={subtitle => updateBanner({ subtitle })} />
          <Input prefix={t('按钮文字')} placeholder={t('立即查看')} maxLength={10} value={banner.button} onChange={button => updateBanner({ button })} />
          <label className="activity-note-pair">{t('横幅背景')}<input type="color" value={banner.background} onChange={e => updateBanner({ background: e.target.value })} /></label>
        </div>}
        <div>{t('关联促销 ID（选填）')}
          <InputNumber min={1} max={2147483647} precision={0} value={draft.promotionId ?? ''} onChange={v => change({ promotionId: Number(v) || undefined })} />
          <Typography.Text type="tertiary">{t('填写后，仅当当前规格可参与该促销时展示本条说明及横幅。留空时按下方范围和时间匹配。')}</Typography.Text>
        </div>
        <div>{t('适用范围')}<RadioGroup value={draft.scope} onChange={e => change({ scope: e.target.value, ids: [] })}>
          {Object.entries(scopes).map(([key, label]) => <Radio key={key} value={key}>{t(label)}</Radio>)}
        </RadioGroup></div>
        {draft.scope === 'product' && <ProductPicker value={draft.ids} max={200} onChange={ids => change({ ids })} />}
        {draft.scope === 'category' && <Select multiple filter placeholder={t('选择商品所属分类，不含下级分类')} optionList={categories} value={draft.ids}
          onChange={ids => change({ ids: (ids as number[]) || [] })} />}
        <div>{t('生效时间（留空不限）')}<div className="activity-note-dates">
          {(['start', 'end'] as const).map(k => <DatePicker key={k} type="dateTime" showClear
            placeholder={t(k === 'start' ? '开始时间' : '结束时间')} value={draft[k] ? new Date(draft[k] * 1000) : undefined}
            onChange={v => change({ [k]: v instanceof Date ? Math.floor(v.getTime() / 1000) : 0 })} />)}
        </div></div>
        <Space wrap>{t('排序')}<InputNumber min={0} max={65535} precision={0} value={draft.sort} onChange={v => change({ sort: Number(v) || 0 })} />
          {t('启用')}<Switch checked={draft.enabled} onChange={enabled => change({ enabled })} /></Space>
      </div>}
    </SideSheet>
  </Card>;
}
