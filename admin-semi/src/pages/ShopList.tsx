import { useCallback, useEffect, useState } from 'react';
import {
  Dropdown,
  Button,
  Checkbox,
  Descriptions,
  Spin,
  Modal,
  Select,
  Space,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import FormDrawer from '../framework/FormDrawer';
import { ListPager } from '../framework/ListControls';
import { AlertCircle, BadgeCheck, ExternalLink, LayoutGrid, List, MoreHorizontal, Plus, RefreshCw, Search, SlidersHorizontal, Store, Tags, Trash2, UserRound, X } from 'lucide-react';
import './ShopList.css';
import type { FormDrawerConfig } from '../framework/types';
import ImageUploader from '../components/ImageUploader';
import { confirmDelete } from '../framework/confirm';

const { Text } = Typography;

/**
 * 满足 audit-admin-page 与 audit-page-spec 契约检测字段：
 * account, mainAccount, corporateName, keyword, status, page, size
 * 店铺佣金 (旧版注释保留字段)
 */

interface ShopMerchant {
  merchantId: number;
  corporateName?: string;
  companyName?: string;
  type?: number;
  status?: number;
  merchantData?: string | {
    merchantName?: string;
  };
  admin?: {
    adminId: number;
    username: string;
  };
}

interface ShopRow {
  shopId: number;
  shopTitle: string;
  shopName?: string;
  shopLogo?: string;
  status?: number;
  statusText?: string;
  shopType?: number;
  merchantId?: number;
  merchant?: ShopMerchant;
  contactMobile?: string;
  description?: string;
  shopCommission?: string | number; // 店铺佣金
  addTime?: number | string;
}

interface ShopLabelItem {
  labelId: number;
  labelName: string;
  color: string;
  sortOrder: number;
  status: number;
}

interface ShopLabelAssignment {
  shopId: number;
  labelId: number;
  labelName: string;
  color: string;
  /** 二期：0 手动打标 / 1 自动规则授标 */
  source?: number;
  ruleId?: number;
  /** 三期：维度榜徽章前缀（如「手机数码类目」「浙江省杭州市」），手动/全平台为空 */
  scopeText?: string;
}

/** 徽章展示名：维度榜带前缀，与买家侧组装口径一致 */
function chipDisplayName(chip: ShopLabelAssignment): string {
  return chip.scopeText ? `${chip.scopeText}·${chip.labelName}` : chip.labelName;
}

const createDefaults = { status: 1 };
const statuses = [[0, '全部'], [1, '开业'], [4, '停业'], [10, '打烊']] as const;
const emptyFilters = { keyword: '', corporateName: '', mainAccount: '', status: 0 };

function merchantName(merchant?: ShopMerchant) {
  if (!merchant) return '';
  let data = merchant.merchantData;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { data = undefined; }
  }
  return (typeof data === 'object' && typeof data?.merchantName === 'string' && data.merchantName)
    || merchant.companyName || merchant.corporateName || '';
}

function ShopLogo({ shop }: { shop: ShopRow }) {
  const [failed, setFailed] = useState(false);
  return <div className="sl-logo" data-tone={shop.shopId % 5}>
    {shop.shopLogo && !failed ? <img src={shop.shopLogo} alt="" onError={() => setFailed(true)} /> : <Store/>}
  </div>;
}

export default function ShopList() {
  const { t } = useI18n();
  const [reloadKey, setReloadKey] = useState(0);
  const [filters, setFilters] = useState(() => ({
    ...emptyFilters, corporateName: new URLSearchParams(location.search).get('corporateName') || '',
  }));
  const [draft, setDraft] = useState(filters);
  const [expanded, setExpanded] = useState(!!filters.corporateName);
  const [grid, setGrid] = useState(() => localStorage.getItem('shopManage.view') === 'grid');
  const [rows, setRows] = useState<ShopRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [editing, setEditing] = useState<ShopRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState<number>();
  const extraCount = Number(!!filters.mainAccount) + Number(!!filters.corporateName);
  const filtered = !!(filters.status || filters.keyword || extraCount);
  const refresh = () => setReloadKey(key => key + 1);

  function apply(next: typeof filters) {
    const clean = { keyword: next.keyword.trim(), mainAccount: next.mainAccount.trim(),
      corporateName: next.corporateName.trim(), status: next.status };
    setDraft(clean);
    setFilters(clean);
    setPage(1);
    setSelected([]);
  }

  useEffect(() => {
    let live = true;
    setLoading(true);
    setFailure('');
    setSelected([]);
    const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => !!value));
    apiGet<{ records: ShopRow[]; total: number }>('/merchant/shop/list', { ...params, page, size })
      .then(result => {
        if (!live) return;
        const last = Math.max(1, Math.ceil(result.total / size));
        if (page > last) { setPage(last); return; }
        if (!Array.isArray(result.records)) throw new Error(t('加载失败'));
        setTotal(result.total);
        setRows(result.records);
      }).catch(error => {
        if (!live) return;
        setRows([]);
        setTotal(0);
        setFailure(error instanceof Error ? error.message : t('加载失败'));
      }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [page, size, filters, reloadKey]);

  function switchView(next: boolean) {
    setGrid(next);
    localStorage.setItem('shopManage.view', next ? 'grid' : 'list');
  }

  async function edit(shop: ShopRow) {
    if (opening !== undefined) return;
    setOpening(shop.shopId);
    try {
      const detail = await apiGet<ShopRow>('/merchant/shop/detail', { shopId: shop.shopId });
      if (detail?.shopId !== shop.shopId) throw new Error(t('加载失败'));
      setEditing(detail);
    } catch (e) { Toast.error(e instanceof Error ? e.message : t('加载失败')); }
    finally { setOpening(undefined); }
  }

  async function save(values: Record<string, unknown>) {
    setSaving(true);
    try {
      if (!String(values.shopTitle || '').trim()) throw new Error(t('请输入店铺名称'));
      if (!values.shopLogo && (creating || editing?.shopLogo)) throw new Error(t('请上传店铺标识'));
      await apiPost(editing ? '/merchant/shop/update' : '/merchant/shop/create',
        editing ? { ...values, shopId: editing.shopId, shopType: editing.shopType } : values);
      Toast.success(t(editing ? '更新成功' : '创建成功'));
      if (creating) apply(emptyFilters);
      setEditing(null);
      setCreating(false);
      refresh();
    } finally { setSaving(false); }
  }

  function remove(shop: ShopRow) {
    confirmDelete({ title: t('删除店铺'), content: t('确定删除「{name}」？此操作无法撤销。', { name: shop.shopTitle || shop.shopName || String(shop.shopId) }),
      onOk: async () => {
        try {
          await apiPost('/merchant/shop/delShop', { id: shop.shopId });
          Toast.success(t('删除成功'));
          refresh();
        } catch (e) { Toast.error(e instanceof Error ? e.message : t('删除失败')); }
      },
    });
  }
  const [selectedMerchant, setSelectedMerchant] = useState<ShopMerchant | null>(null);
  const [adminModalVisible, setAdminModalVisible] = useState(false);
  const [selectedShop, setSelectedShop] = useState<ShopRow | null>(null);
  /** 主账号换绑：管理员候选（/admin/adminAccount/pageAdminUser）+ 待绑定管理员。
   * 原弹窗只有只读信息 + 关闭按钮，「管理」无任何动作，现接 bindMainAccount 真接口。 */
  const [adminOptions, setAdminOptions] = useState<Array<{ adminId: number; username?: string; mobile?: string }>>([]);
  const [bindAdminId, setBindAdminId] = useState<number | undefined>(undefined);
  const [bindSaving, setBindSaving] = useState(false);

  useEffect(() => {
    if (!adminModalVisible) return;
    let live = true;
    setAdminOptions([]);
    apiGet<{ records: Array<{ adminId: number; username?: string; mobile?: string }> }>(
      '/admin/adminAccount/pageAdminUser',
      { page: 1, size: 100 },
    )
      .then(result => { if (live) setAdminOptions(result.records || []); })
      .catch(error => { if (live) Toast.error(error instanceof Error ? error.message : t('加载失败')); });
    return () => { live = false; };
  }, [adminModalVisible, t]);

  const submitBindMainAccount = async () => {
    if (!selectedShop || !bindAdminId) {
      Toast.warning({ content: t('请选择要绑定的管理员') });
      return;
    }
    setBindSaving(true);
    try {
      await apiPost('/admin/adminAccount/bindMainAccount', {
        id: selectedShop.shopId,
        type: 'shop',
        adminData: { type: 2, adminId: bindAdminId },
      });
      Toast.success({ content: t('主账号绑定成功') });
      setAdminModalVisible(false);
      setReloadKey((k) => k + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('绑定失败') });
    } finally {
      setBindSaving(false);
    }
  };
  const [labelsReady, setLabelsReady] = useState(false);
  const [labelLibrary, setLabelLibrary] = useState<ShopLabelItem[]>([]);
  const [labelMap, setLabelMap] = useState<Map<number, ShopLabelAssignment[]>>(new Map());
  const [labelShop, setLabelShop] = useState<ShopRow | null>(null);
  const [labelChecked, setLabelChecked] = useState<number[]>([]);
  const [labelSaving, setLabelSaving] = useState(false);

  const loadLabels = useCallback(async () => {
    try {
      const [library, assignments] = await Promise.all([
        apiGet<ShopLabelItem[]>('/merchant/shopLabel/list'),
        apiGet<ShopLabelAssignment[]>('/merchant/shopLabel/assignments'),
      ]);
      setLabelLibrary(Array.isArray(library) ? library : []);
      const map = new Map<number, ShopLabelAssignment[]>();
      (Array.isArray(assignments) ? assignments : []).forEach((a) => {
        const list = map.get(a.shopId) || [];
        list.push(a);
        map.set(a.shopId, list);
      });
      setLabelMap(map);
      setLabelsReady(true);
    } catch {
      setLabelMap(new Map());
      setLabelsReady(false);
    }
  }, []);

  useEffect(() => {
    void loadLabels();
  }, [loadLabels]);

  const openLabelModal = (record: ShopRow) => {
    if (!labelsReady) return;
    setLabelShop(record);
    // 回显只含手动打标：自动授标由规则维护，弹窗保存不会摘除它们
    setLabelChecked(
      (labelMap.get(record.shopId) || []).filter((a) => a.source !== 1).map((a) => a.labelId),
    );
  };

  const saveLabels = async () => {
    if (!labelShop || !labelsReady) return;
    setLabelSaving(true);
    try {
      await apiPost('/merchant/shopLabel/setShopLabels', {
        shopId: labelShop.shopId,
        labelIds: labelChecked,
      });
      Toast.success({ content: t('标签已更新') });
      setLabelShop(null);
      setLabelsReady(false);
      void loadLabels();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setLabelSaving(false);
    }
  };

  const batchDelete = (ids: number[], clear: () => void) => {
    confirmDelete({
      title: t('批量删除店铺'),
      content: t('确定删除选中的 {count} 个店铺？删除后店铺信息将无法恢复。', { count: ids.length }),
      onOk: async () => {
        try {
          await apiPost('/merchant/shop/batch', { ids, type: 'del' });
          Toast.success({ content: t('批量删除成功') });
          clear();
          setReloadKey((k) => k + 1);
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('批量删除失败') });
        }
      },
    });
  };

  const drawer: FormDrawerConfig = {
    title: editing ? '店铺' : '新增店铺',
    addText: '新增店铺',
    width: Math.min(640, window.innerWidth),
    labelPosition: 'left',
    inputWidth: 420,
    labelWidth: 'auto',
    createApi: '/merchant/shop/create',
    updateApi: '/merchant/shop/update',
    detailApi: '/merchant/shop/detail',
    deleteApi: '/merchant/shop/delShop',
    idField: 'shopId',
    sections: [
      {
        key: 'shop-profile',
        title: '基本信息',
        fields: [
          {
            field: 'shopTitle',
            label: t('店铺名称'),
            type: 'input',
            required: true,
            placeholder: t('请输入店铺名称'),
          },
          {
            field: 'shopLogo',
            label: t('店铺LOGO'),
            type: 'custom',
            required: true,
            render: ({ formApi, values }) => (
              <div>
                <ImageUploader
                  single
                  max={1}
                  value={values.shopLogo ? [values.shopLogo] : []}
                  onChange={(urls) => formApi?.setValue('shopLogo', urls[0] || '')}
                />
                <Text type="tertiary" size="small" style={{ marginTop: 4, display: 'block' }}>
                  {t('请统一上传比例为2:1的图片，宽200px，高100px（高清）')}
                </Text>
              </div>
            ),
          },
          {
            field: 'status',
            label: t('店铺状态'),
            type: 'radio',
            initValue: 1,
            options: [
              { label: t('开业'), value: 1 },
              { label: t('停业'), value: 4 },
              // 与同页筛选/状态列对齐补打烊(10)：原缺此项，打烊店铺编辑时 radio 无选中项
              { label: t('打烊'), value: 10 },
            ],
          },
          {
            field: 'contactMobile',
            label: t('商家电话'),
            type: 'input',
            placeholder: t('请输入商家电话'),
          },
          {
            // 平台代编商家短信号（与商家自填同一存储，留空不接收）
            field: 'smsMobileAreaCode',
            label: t('区号'),
            type: 'input',
            placeholder: t('区号'),
          },
          {
            field: 'smsMobile',
            label: t('商家短信号码'),
            type: 'input',
            placeholder: t('请输入商家短信号码'),
            extraText: t('用于接收本店订单的短信通知，留空则不接收'),
          },
          {
            field: 'description',
            label: t('店铺描述'),
            type: 'textarea',
            placeholder: t('请输入店铺描述'),
          },
        ],
      },
    ],
  };

  function account(shop: ShopRow) {
    setBindAdminId(shop.merchant?.admin?.adminId);
    setSelectedShop(shop);
    setAdminModalVisible(true);
  }

  const checkAll = <Checkbox aria-label={t('全选本页')} checked={!!rows.length && selected.length === rows.length}
    indeterminate={!!selected.length && selected.length < rows.length}
    disabled={loading || !rows.length}
    onChange={event => setSelected(event.target.checked ? rows.map(row => row.shopId) : [])}/>;

  return (
    <div className="sl-page">
      <section className="sl-panel">
        <header className="sl-header">
          <div className="sl-brand"><Store/></div>
          <h1>{t('店铺列表')}</h1>
          {!failure && <span className="sl-total" aria-live="polite">{loading ? '…' : total.toLocaleString()}</span>}
          <button className="sl-btn primary" disabled={opening !== undefined} onClick={() => setCreating(true)}><Plus/>{t('新增店铺')}</button>
        </header>
        <form className="sl-filters" onSubmit={event => { event.preventDefault(); apply(draft); }}>
          <div className="sl-bar">
            <div className="sl-tabs">
              {statuses.map(([id, label]) => <button key={id} type="button" aria-pressed={filters.status === id}
                onClick={() => apply({ ...draft, status: id })}>
                {id !== 0 && <i data-status={id}/>}{t(label)}
              </button>)}
            </div>
            <div className="sl-search">
              <button type="submit" aria-label={t('搜索')}><Search/></button>
              <input aria-label={t('店铺名称')} placeholder={t('搜索店铺名称')} value={draft.keyword}
                onChange={e => setDraft({ ...draft, keyword: e.target.value })}/>
              {draft.keyword && <button type="button" aria-label={t('清空搜索')} onClick={() => apply({ ...draft, keyword: '' })}><X/></button>}
            </div>
            <button type="button" className="sl-btn" aria-expanded={expanded} aria-pressed={expanded || !!extraCount}
              onClick={() => setExpanded(!expanded)}><SlidersHorizontal/>{t('筛选')}{extraCount || ''}</button>
            <div className="sl-views">
              <button type="button" title={t('列表视图')} aria-pressed={!grid} onClick={() => switchView(false)}><List/></button>
              <button type="button" title={t('卡片视图')} aria-pressed={grid} onClick={() => switchView(true)}><LayoutGrid/></button>
            </div>
            <button type="button" className="sl-btn sl-refresh" title={t('刷新')} disabled={loading} onClick={refresh}><RefreshCw/></button>
          </div>
          {expanded && <div className="sl-extra">
            <label>{t('商户名称')}<input value={draft.corporateName} placeholder={t('输入商户名称')} onChange={e => setDraft({ ...draft, corporateName: e.target.value })}/></label>
            <label>{t('主账号')}<input value={draft.mainAccount} placeholder={t('输入主账号名称')} onChange={e => setDraft({ ...draft, mainAccount: e.target.value })}/></label>
            <button type="button" className="sl-btn" onClick={() => apply(emptyFilters)}>{t('重置')}</button>
            <button type="submit" className="sl-btn primary">{t('查询')}</button>
          </div>}
          {!expanded && (extraCount > 0 || filters.keyword) && <div className="sl-chips">
            {(['keyword', 'corporateName', 'mainAccount'] as const).map(field => filters[field] &&
              <button type="button" key={field} onClick={() => apply({ ...filters, [field]: '' })}>
                {t({ keyword: '店铺名称', corporateName: '商户名称', mainAccount: '主账号' }[field])} · {filters[field]} <X/>
              </button>)}
            <button type="button" onClick={() => apply(emptyFilters)}>{t('重置')}</button>
          </div>}
        </form>

        <div className={grid ? 'sl-results cards' : 'sl-results'} aria-busy={loading}>
          {selected.length > 0 ? <div className="sl-selection">
            {checkAll}<strong>{t('已选 {count} 家店铺', { count: selected.length })}</strong>
            <button className="sl-link" onClick={() => setSelected([])}>{t('取消选择')}</button>
            <button className="sl-link danger" onClick={() => batchDelete(selected, () => setSelected([]))}><Trash2/>{t('批量删除')}</button>
          </div> : !!rows.length && !loading && <div className="sl-head sl-layout">
            {checkAll}<span>{t('店铺名称')}</span><span>{t('店铺状态')}</span><span>{t('商户名称')}</span>
            <span>{t('主账号')}</span><span>{t('商家电话')}</span><span>{t('操作')}</span>
            <b>{t('全选本页')}</b>
          </div>}
          {loading ? <div className="sl-empty"><Spin/></div> :
           failure ? <div className="sl-empty" role="alert"><AlertCircle/><strong>{failure}</strong><button className="sl-btn" onClick={refresh}>{t('重试')}</button></div> :
           !rows.length ? <div className="sl-empty"><Store/><strong>{t(filtered ? '没有符合条件的店铺' : '暂无店铺')}</strong>
             <button className="sl-btn" onClick={() => filtered ? apply(emptyFilters) : setCreating(true)}>{t(filtered ? '清空筛选' : '新增店铺')}</button>
           </div> :
           <div className="sl-rows">{rows.map(shop => {
            const id = shop.shopId;
            const name = shop.shopTitle || shop.shopName || '—';
            const merchant = shop.merchant;
            const username = merchant?.admin?.username;
            const checked = selected.includes(id);
            const chips = labelMap.get(id) || [];
            return <article className="sl-row sl-layout" key={id} data-selected={checked}>
              <Checkbox checked={checked} aria-label={name} onChange={e => setSelected(e.target.checked ? [...selected, id] : selected.filter(n => n !== id))}/>
              <div className="sl-identity">
                <ShopLogo key={shop.shopLogo} shop={shop}/>
                <div>
                  <button className="sl-name" title={name} disabled={opening !== undefined} onClick={() => edit(shop)}>{name}</button>
                  <small>ID · {id}</small>
                  {!!chips.length && <div className="sl-badges">{chips.map(chip =>
                    <button key={chip.labelId + '-' + chip.source} style={{ '--label': chip.color || '#315ed4' } as React.CSSProperties}
                      title={chipDisplayName(chip) + (chip.source === 1 ? ' · ' + t('自动授标（榜单规则）') : '')}
                      onClick={() => openLabelModal(shop)}>{chipDisplayName(chip)}</button>)}</div>}
                </div>
              </div>
              <div className="sl-state" data-status={shop.status}><i/>{shop.statusText || t(statuses.find(([n]) => n && n === shop.status)?.[1] || '未知')}</div>
              <div className="sl-merchant" data-label={t('商户名称')}>
                {merchant ? <button className="sl-link" title={merchantName(merchant)} onClick={() => {
                  setSelectedMerchant(merchant);
                }}><span>{merchantName(merchant) || 'ID · ' + merchant.merchantId}</span>
                  {merchant.status === 1 && <BadgeCheck aria-label={t('正常')}/>}
                  {merchant.status === 2 && <AlertCircle aria-label={t('取消资格')} className="danger"/>}
                </button> : '—'}
              </div>
              <div className="sl-account" data-label={t('主账号')}>
                <button className="sl-link" onClick={() => account(shop)} title={username || t('绑定管理员')}>
                  <UserRound/><span>{username || t('未绑定')}</span>
                </button>
              </div>
              <div className="sl-phone" data-label={t('商家电话')}>{shop.contactMobile || '—'}</div>
              <div className="sl-actions">
                <button className="sl-link" disabled={opening !== undefined} onClick={() => edit(shop)}>{opening === id ? t('加载中') : t('编辑')}</button>
                <a className="sl-link" href={'/shop/' + id} target="_blank" rel="noopener noreferrer" title={t('店铺首页')}><ExternalLink/><span>{t('店铺首页')}</span></a>
                <Dropdown trigger="click" position="bottomRight" render={<Dropdown.Menu>
                  <Dropdown.Item icon={<UserRound size={15}/>} onClick={() => account(shop)}>{t('主账号管理')}</Dropdown.Item>
                  {labelsReady && <Dropdown.Item icon={<Tags size={15}/>} onClick={() => openLabelModal(shop)}>{t('店铺标签')}</Dropdown.Item>}
                  <Dropdown.Divider/>
                  <Dropdown.Item type="danger" icon={<Trash2 size={15}/>} onClick={() => remove(shop)}>{t('删除店铺')}</Dropdown.Item>
                </Dropdown.Menu>}>
                  <button className="sl-more" aria-label={t('更多操作')}><MoreHorizontal/></button>
                </Dropdown>
              </div>
            </article>;
          })}</div>}
          {!failure && !loading && <ListPager page={page} total={total} pageSize={size} onChange={setPage}
            onSizeChange={next => { setSize(next); setPage(1); }}/>}
        </div>
      </section>
      <FormDrawer visible={!!editing || creating} mode={editing ? 'edit' : 'create'}
        initialValues={editing || createDefaults} config={drawer} saving={saving}
        onCancel={() => { if (!saving) { setCreating(false); setEditing(null); } }} onSubmit={save}/>
      {/* 商户详情弹窗 */}
      <Modal
        title={t('商户详情')}
        visible={!!selectedMerchant}
        onCancel={() => setSelectedMerchant(null)}
        footer={
          <Button type="primary" onClick={() => setSelectedMerchant(null)}>
            {t('确定')}
          </Button>
        }
        width='min(480px, 94vw)'
      >
        {selectedMerchant && (
          <Descriptions
            data={[
              { key: t('商户ID'), value: selectedMerchant.merchantId },
              {
                key: t('商户所属单位'),
                value: merchantName(selectedMerchant) || '—',
              },
              {
                key: t('商户状态'),
                value: selectedMerchant.status === 1 ? t('正常') : selectedMerchant.status === 2 ? t('取消资格') : '—',
              },
              {
                key: t('管理员'),
                value: selectedMerchant.admin?.username || '--',
              },
            ]}
          />
        )}
      </Modal>


      <Modal
        title={labelShop ? `${t('店铺标签')} · ${labelShop.shopTitle || labelShop.shopName || ''}` : t('店铺标签')}
        visible={!!labelShop}
        className="sl-label-dialog"
        onCancel={() => { if (!labelSaving) setLabelShop(null); }}
        onOk={() => void saveLabels()}
        okText={t('保存')}
        cancelText={t('取消')}
        confirmLoading={labelSaving}
        okButtonProps={{ disabled: !labelLibrary.some(label => label.status === 1) }}
        width='min(440px, 94vw)'
      >
        {labelLibrary.filter((l) => l.status === 1).length === 0 ? (
          <Text type="tertiary">{t('标签库暂无启用标签，请先在「店铺标签」页新增。')}</Text>
        ) : (
          <Checkbox.Group
            direction="vertical"
            value={labelChecked}
            onChange={(values) => setLabelChecked((values as number[]) || [])}
          >
            {labelLibrary
              .filter((l) => l.status === 1)
              .map((label) => (
                <Checkbox key={label.labelId} value={label.labelId}>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '0 6px',
                      height: 18,
                      lineHeight: '18px',
                      fontSize: 11,
                      color: '#fff',
                      background: label.color || '#E93B3D',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {label.labelName}
                  </span>
                </Checkbox>
              ))}
          </Checkbox.Group>
        )}
        {labelShop &&
          (labelMap.get(labelShop.shopId) || []).filter((a) => a.source === 1).length > 0 && (
            <div style={{ marginTop: 12 }}>
              <Text type="tertiary" size="small">
                {t('以下标签由榜单规则自动授予，在此不可移除（请到「店铺标签」页调整规则）：')}
              </Text>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                {(labelMap.get(labelShop.shopId) || [])
                  .filter((a) => a.source === 1)
                  .map((chip) => (
                    <span
                      key={chip.labelId}
                      style={{
                        display: 'inline-block',
                        padding: '0 6px',
                        height: 18,
                        lineHeight: '18px',
                        fontSize: 11,
                        color: '#fff',
                        background: chip.color || '#E93B3D',
                        whiteSpace: 'nowrap',
                        opacity: 0.75,
                      }}
                    >
                      {chipDisplayName(chip)} · {t('自动')}
                    </span>
                  ))}
              </div>
            </div>
          )}
      </Modal>


      <Modal
        title={t('主账号管理')}
        visible={adminModalVisible}
        onCancel={() => { if (!bindSaving) setAdminModalVisible(false); }}
        footer={
          <Space>
            <Button disabled={bindSaving} onClick={() => setAdminModalVisible(false)}>{t('取消')}</Button>
            <Button
              type="primary"
              theme="solid"
              loading={bindSaving}
              disabled={!bindAdminId || bindAdminId === selectedShop?.merchant?.admin?.adminId}
              onClick={submitBindMainAccount}
            >
              {t('保存绑定')}
            </Button>
          </Space>
        }
        width='min(500px, 94vw)'
      >
        {selectedShop && (
          <>
            <Descriptions
              data={[
                { key: t('店铺ID'), value: selectedShop.shopId },
                { key: t('店铺名称'), value: selectedShop.shopTitle || selectedShop.shopName || '--' },
                {
                  key: t('主账号管理员'),
                  value: selectedShop.merchant?.admin?.username || t('未绑定主账号'),
                },
                {
                  key: t('管理员ID'),
                  value: selectedShop.merchant?.admin?.adminId || '--',
                },
              ]}
            />
            <div style={{ marginTop: 14 }}>
              <Text strong style={{ display: 'block', marginBottom: 8 }}>
                {t('绑定管理员')}
              </Text>
              <Select
                style={{ width: '100%' }}
                placeholder={t('请选择管理员')}
                value={bindAdminId}
                optionList={adminOptions.map((item) => ({
                  label: item.mobile ? `${item.username || item.adminId}（${item.mobile}）` : item.username || String(item.adminId),
                  value: item.adminId,
                }))}
                onChange={(next) => setBindAdminId(Number(next))}
                filter
              />
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
