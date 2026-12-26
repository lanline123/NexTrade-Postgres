import React, { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Cascader,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Select,
  SideSheet,
  Space,
  Switch,
  Table,
  TextArea,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { IconPlus } from '@douyinfe/semi-icons';
import DeleteIcon from '../components/DeleteIcon';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';

const { Text } = Typography;

/* ==================================================================
   供应链供应商模块（对齐原版 api/supplyChain/supplier*.ts live 契约）
================================================================== */
function errMsg(error: unknown, t?: (key: string) => string): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return t ? t('操作失败') : '操作失败';
}

function currentShopId(): string {
  return localStorage.getItem('shopId') || '';
}

interface SupplierOptionItem {
  vendorId: number;
  vendorName: string;
}

async function fetchSupplierOptions(shopId: string | number): Promise<SupplierOptionItem[]> {
  const res = await apiGet<any>('/supplyChain/supplier/list', { shopId, status: 1, page: 1, size: 100 });
  return (res.records || [])
    .filter((item: any) => item.vendorId !== undefined && item.vendorId !== null)
    .map((item: any) => ({
      vendorId: Number(item.vendorId),
      vendorName: item.vendorName || `供应商${item.vendorId}`,
    }));
}

const PHONE_TYPE_OPTIONS = [
  { label: '手机', value: 'mobile' },
  { label: '座机', value: 'landline' },
  { label: '企业座机', value: 'enterprise_landline' },
];

const FALLBACK_CATEGORIES = [
  { id: 1, name: '核心制造厂商' },
  { id: 2, name: '品牌一级代理' },
  { id: 3, name: '综合批发渠道' },
];

const MONEY_PATTERN = /^\d+(?:\.\d{1,2})?$/;

function parseMoneyValid(value: string | number): boolean {
  return MONEY_PATTERN.test(String(value ?? '').trim());
}

/* ==================================================================
   1. 供应商管理 (SupplierList / supplierManage)
   编辑表单对齐原版 supplier/Info.vue + supplier.ts serializeForm 契约：
   vendorName/vendorCode/categoryId/status/address(regionIds)/detailedAddress/
   contactName/contactPhones(唯一主号)/qualificationImages/remark/account
================================================================== */
interface SupplierItem {
  id?: number;
  vendorId?: number;
  vendorName?: string;
  name?: string;
  vendorCode?: string;
  code?: string;
  categoryId?: number | string;
  categoryName?: string;
  contactName?: string;
  phone?: string;
  status?: number; // 1 启用, 2 禁用
  createTime?: string;
}

interface PhoneRow {
  key: string;
  type: 'mobile' | 'landline' | 'enterprise_landline';
  number: string;
  areaCode: string;
}

let phoneKeySeq = 0;
const newPhoneRow = (): PhoneRow => ({ key: `p${phoneKeySeq++}`, type: 'mobile', number: '', areaCode: '' });

interface RegionNode {
  value: number;
  label: string;
  children?: RegionNode[];
}

function normalizeRegionNodes(input: any): RegionNode[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item: any) => {
      const value = Number(item.regionId ?? item.id ?? item.value ?? 0);
      const label = String(item.regionName ?? item.name ?? item.label ?? value);
      const children = item.children ?? item.childList ?? item.childrenList;
      return {
        value,
        label,
        children: Array.isArray(children) ? normalizeRegionNodes(children) : undefined,
      };
    })
    .filter((node) => node.value > 0);
}

function findRegionPath(nodes: RegionNode[], target: number, trail: number[] = []): number[] | null {
  for (const node of nodes) {
    const next = [...trail, node.value];
    if (node.value === target) return next;
    if (node.children?.length) {
      const found = findRegionPath(node.children, target, next);
      if (found) return found;
    }
  }
  return null;
}

interface SupplierFormState {
  code: string;
  name: string;
  categoryId: string;
  status: number;
  contactName: string;
  phones: PhoneRow[];
  primaryPhoneKey: string;
  qualificationImages: string[];
  bankPaymentMethod: string;
  bankAccountName: string;
  bankBankName: string;
  bankAccountNo: string;
  bankBranch: string;
  bankRegionIds: number[];
  regionIds: number[];
  address: string;
  remark: string;
  // 双模式（v6.0.1）：门店进货开关 / 可进货范围（自建供应商表单补齐，
  // 后端 create/update 已贯通 purchaseEnabled/purchaseScope）。
  purchaseEnabled: number;
  purchaseScope: number;
}

function emptySupplierForm(): SupplierFormState {
  return {
    code: '',
    name: '',
    categoryId: '',
    status: 1,
    contactName: '',
    phones: [newPhoneRow()],
    primaryPhoneKey: '',
    qualificationImages: [],
    bankPaymentMethod: '',
    bankAccountName: '',
    bankBankName: '',
    bankAccountNo: '',
    bankBranch: '',
    bankRegionIds: [],
    regionIds: [],
    address: '',
    remark: '',
    purchaseEnabled: 0,
    purchaseScope: 0,
  };
}

function Field({ label, required, tip, children }: { label: string; required?: boolean; tip?: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ marginBottom: 6, fontWeight: 500 }}>
        {required ? <span style={{ color: 'var(--semi-color-danger)', marginRight: 2 }}>*</span> : null}
        {label}
      </div>
      {children}
      {tip ? <div style={{ marginTop: 4, fontSize: 12, color: 'var(--semi-color-text-2)' }}>{tip}</div> : null}
    </div>
  );
}

function SectionTitle({ text }: { text: string }) {
  return (
    <div
      style={{
        fontWeight: 600,
        fontSize: 14,
        margin: '4px 0 14px',
        paddingBottom: 8,
        borderBottom: '1px solid var(--semi-color-border)',
      }}
    >
      {text}
    </div>
  );
}

function SupplierFormDrawer({
  visible,
  editing,
  categories,
  onClose,
  onSaved,
}: {
  visible: boolean;
  editing: SupplierItem | null;
  categories: Array<{ id: number; name: string }>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<SupplierFormState>(emptySupplierForm());
  const [regionTree, setRegionTree] = useState<RegionNode[]>([]);

  useEffect(() => {
    if (!visible) return;
    if (!editing) {
      const fresh = emptySupplierForm();
      fresh.primaryPhoneKey = fresh.phones[0]?.key || '';
      setForm(fresh);
      return;
    }
    let alive = true;
    apiGet<any>('/supplyChain/supplier/detail', { id: Number(editing.vendorId ?? editing.id ?? 0) })
      .then((detail) => {
        if (!alive) return;
        const phones: PhoneRow[] = (detail.contactPhones || []).map((phone: any) => ({
          key: `p${phoneKeySeq++}`,
          type: phone.type === 'enterprise_landline' ? 'enterprise_landline' : phone.type === 'mobile' ? 'mobile' : 'landline',
          number: phone.number || '',
          areaCode: phone.areaCode || '',
        }));
        const primary = (detail.contactPhones || []).findIndex((phone: any) => phone.primary);
        const nextState: SupplierFormState = {
          code: detail.vendorCode || editing.vendorCode || editing.code || '',
          name: detail.vendorName || editing.vendorName || editing.name || '',
          categoryId: String(detail.categoryId ?? editing.categoryId ?? ''),
          status: Number(detail.status) === 2 ? 2 : 1,
          contactName: detail.contactName || editing.contactName || '',
          phones: phones.length ? phones : [newPhoneRow()],
          primaryPhoneKey: '',
          qualificationImages: (detail.qualificationImages || [])
            .map((image: any) => (typeof image === 'string' ? image : image.picUrl || ''))
            .filter(Boolean),
          bankPaymentMethod: detail.account?.paymentMethod || '',
          bankAccountName: detail.account?.accountName || '',
          bankBankName: detail.account?.bankName || '',
          bankAccountNo: detail.account?.accountNo || '',
          bankBranch: detail.account?.bankBranch || '',
          bankRegionIds: (detail.account?.bankRegionIds || []).map(Number),
          regionIds: (detail.address || []).map(Number),
          address: detail.detailedAddress || '',
          remark: detail.remark || '',
          purchaseEnabled: Number(detail.purchaseEnabled) === 1 ? 1 : 0,
          purchaseScope: Number(detail.purchaseScope) === 1 ? 1 : 0,
        };
        nextState.primaryPhoneKey =
          primary >= 0 && phones[primary] ? phones[primary].key : nextState.phones[0]?.key || '';
        setForm(nextState);
      })
      .catch(() => {
        if (!alive) return;
        const fallback = emptySupplierForm();
        fallback.code = editing.vendorCode || editing.code || '';
        fallback.name = editing.vendorName || editing.name || '';
        fallback.categoryId = '';
        fallback.status = Number(editing.status) === 2 ? 2 : 1;
        fallback.contactName = editing.contactName || '';
        fallback.primaryPhoneKey = fallback.phones[0]?.key || '';
        setForm(fallback);
        Toast.warning(t('供应商详情加载失败，请手动补全后保存'));
      });
    return () => {
      alive = false;
    };
  }, [visible, editing]);

  useEffect(() => {
    if (!visible || regionTree.length) return;
    apiGet<any>('/setting/region/getAllRegionTree')
      .then((res) => setRegionTree(normalizeRegionNodes(Array.isArray(res) ? res : res?.records || res?.tree || [])))
      .catch(() => setRegionTree([]));
  }, [visible, regionTree.length]);

  const patchForm = (patch: Partial<SupplierFormState>) => setForm((prev) => ({ ...prev, ...patch }));

  const submit = async () => {
    if (!form.name.trim()) return Toast.warning(t('供应商名称不能为空'));
    if (!form.categoryId) return Toast.warning(t('请选择供应商分类'));
    const activePhones = form.phones.filter((phone) => phone.number.trim());
    if (!activePhones.length) return Toast.warning(t('请至少填写一个联系电话'));
    let primaryIndex = activePhones.findIndex((phone) => phone.key === form.primaryPhoneKey);
    if (primaryIndex < 0) primaryIndex = 0;
    setSaving(true);
    try {
      const payload: Record<string, any> = {
        shopId: Number(currentShopId() || 0),
        vendorName: form.name.trim(),
        ...(form.code.trim() ? { vendorCode: form.code.trim() } : {}),
        categoryId: Number(form.categoryId),
        status: form.status,
        address: form.regionIds.map(Number),
        detailedAddress: form.address.trim(),
        contactName: form.contactName.trim(),
        contactPhones: activePhones.map((phone, index) => ({
          type: phone.type,
          number: phone.number.trim(),
          ...(phone.type !== 'mobile' && phone.areaCode.trim() ? { areaCode: phone.areaCode.trim() } : {}),
          primary: index === primaryIndex,
        })),
        qualificationImages: form.qualificationImages
          .filter(Boolean)
          .map((url) => ({
            picUrl: url.trim(),
            picName: url.trim().split('/').pop() || 'qualification',
          })),
        remark: form.remark.trim(),
        purchaseEnabled: form.purchaseEnabled === 1 ? 1 : 0,
        purchaseScope: form.purchaseScope === 1 ? 1 : 0,
        account: {
          ...(form.bankPaymentMethod.trim() ? { paymentMethod: form.bankPaymentMethod.trim() } : {}),
          accountName: form.bankAccountName.trim(),
          bankName: form.bankBankName.trim(),
          accountNo: form.bankAccountNo.trim(),
          ...(form.bankRegionIds.length ? { bankRegionIds: form.bankRegionIds.map(Number) } : {}),
          ...(form.bankBranch.trim() ? { bankBranch: form.bankBranch.trim() } : {}),
        },
      };
      if (editing) payload.id = Number(editing.vendorId ?? editing.id ?? 0);
      await apiPost(editing ? '/supplyChain/supplier/update' : '/supplyChain/supplier/create', payload);
      Toast.success(editing ? t('更新成功') : t('创建成功'));
      onSaved();
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setSaving(false);
    }
  };

  const categoryOptions = categories.length ? categories : FALLBACK_CATEGORIES;

  return (
    <SideSheet
      title={editing ? t('编辑供应商') : t('添加供应商')}
      visible={visible}
      onCancel={onClose}
      width={760}
      placement="right"
      bodyStyle={{ overflowY: 'auto' }}
      footer={
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>{t('取消')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={submit}>
            {t('保存')}
          </Button>
        </div>
      }
    >
      <SectionTitle text={t('基本设置')} />
      <Field label={t('供应商名称')} required>
        <Input placeholder={t('请输入供应商名称')} style={{ width: 360 }} value={form.name} onChange={(val) => patchForm({ name: val })} />
      </Field>
      <Field label={t('供应商编码')}>
        <Input placeholder={t('请输入供应商编码')} style={{ width: 360 }} maxLength={50} value={form.code} onChange={(val) => patchForm({ code: val })} />
      </Field>
      <Field label={t('供应商分类')} required>
        <Select
          placeholder={t('请选择')}
          style={{ width: 360 }}
          showClear
          value={form.categoryId || undefined}
          optionList={categoryOptions.map((item) => ({ label: item.name, value: String(item.id) }))}
          onChange={(val) => patchForm({ categoryId: val === undefined || val === null ? '' : String(val) })}
        />
      </Field>
      <Field label={t('启用状态')} tip={t('停用后该供应商不可再被业务单据选择')}>
        <Switch
          checked={form.status === 1}
          onChange={(checked) => patchForm({ status: checked ? 1 : 2 })}
        />
      </Field>
      <Field
        label={t('门店进货')}
        tip={t('开启后门店可按进货价向该供应商进货（双模式）；商品还须逐个开启进货开关并维护进货价')}
      >
        <Radio.Group
          value={form.purchaseEnabled}
          onChange={(e: any) => patchForm({ purchaseEnabled: Number(e?.target?.value ?? e) })}
        >
          <Radio value={1}>{t('开启')}</Radio>
          <Radio value={0}>{t('关闭')}</Radio>
        </Radio.Group>
      </Field>
      <Field label={t('可进货范围')}>
        <Radio.Group
          value={form.purchaseScope}
          onChange={(e: any) => patchForm({ purchaseScope: Number(e?.target?.value ?? e) })}
        >
          <Radio value={0}>{t('全部组织')}</Radio>
          <Radio value={1}>{t('仅所属组织')}</Radio>
        </Radio.Group>
      </Field>
      <Field label={t('供应商地址')} tip={t('选择省/市/区后填写详细地址')}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Cascader
            style={{ width: 360 }}
            placeholder={t('请选择省/市/区')}
            showClear
            treeData={regionTree as any}
            value={form.regionIds.length ? form.regionIds[form.regionIds.length - 1] : undefined}
            onChange={(value: any) => {
              const leaf = Array.isArray(value) ? Number(value[value.length - 1]) : Number(value);
              patchForm({ regionIds: leaf ? findRegionPath(regionTree, leaf) || [] : [] });
            }}
          />
          <TextArea
            placeholder={t('请输入详细地址，例如：XX小区X栋X单元X室')}
            rows={3}
            style={{ width: 500 }}
            value={form.address}
            onChange={(val) => patchForm({ address: val })}
          />
        </div>
      </Field>

      <div style={{ height: 16 }} />
      <SectionTitle text={t('银行账户信息')} />
      <Field label={t('付款方式')}>
        <Select
          placeholder={t('请选择')}
          style={{ width: 360 }}
          showClear
          value={form.bankPaymentMethod || undefined}
          optionList={[{ label: t('银行转账'), value: 'bank_transfer' }]}
          onChange={(val) => patchForm({ bankPaymentMethod: val === undefined || val === null ? '' : String(val) })}
        />
      </Field>
      <Field label={t('账户名称')} tip={t('请填写对公账户信息，向私人银行账户付款可能会付款失败')}>
        <Input placeholder={t('请输入账户名称')} style={{ width: 360 }} value={form.bankAccountName} onChange={(val) => patchForm({ bankAccountName: val })} />
      </Field>
      <Field label={t('银行账号')}>
        <Input placeholder={t('请输入银行账号')} style={{ width: 360 }} value={form.bankAccountNo} onChange={(val) => patchForm({ bankAccountNo: val })} />
      </Field>
      <Field label={t('开户银行')}>
        <Input placeholder={t('请输入开户银行')} style={{ width: 360 }} value={form.bankBankName} onChange={(val) => patchForm({ bankBankName: val })} />
      </Field>
      <Field label={t('开户地区')}>
        <Cascader
          style={{ width: 360 }}
          placeholder={t('请选择开户地区')}
          showClear
          treeData={regionTree as any}
          value={form.bankRegionIds.length ? form.bankRegionIds[form.bankRegionIds.length - 1] : undefined}
          onChange={(value: any) => {
            const leaf = Array.isArray(value) ? Number(value[value.length - 1]) : Number(value);
            patchForm({ bankRegionIds: leaf ? findRegionPath(regionTree, leaf) || [] : [] });
          }}
        />
      </Field>
      <Field label={t('支行名称')}>
        <Input placeholder={t('请输入支行名称')} style={{ width: 500 }} value={form.bankBranch} onChange={(val) => patchForm({ bankBranch: val })} />
      </Field>

      <div style={{ height: 16 }} />
      <SectionTitle text={t('联系人信息')} />
      <Field label={t('联系人姓名')} required>
        <Input placeholder={t('请输入联系人姓名')} style={{ width: 360 }} value={form.contactName} onChange={(val) => patchForm({ contactName: val })} />
      </Field>
      <Field label={t('联系电话')} required tip={t('至少填写一个号码，且必须指定唯一主号')}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {form.phones.map((phone, index) => (
            <div key={phone.key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Select
                style={{ width: 120 }}
                value={phone.type}
                optionList={PHONE_TYPE_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
                onChange={(val) =>
                  patchForm({
                    phones: form.phones.map((row) =>
                      row.key === phone.key ? { ...row, type: (val as PhoneRow['type']) || 'mobile' } : row,
                    ),
                  })
                }
              />
              {phone.type !== 'mobile' ? (
                <Input
                  placeholder={t('区号')}
                  style={{ width: 80 }}
                  value={phone.areaCode}
                  onChange={(val) =>
                    patchForm({
                      phones: form.phones.map((row) => (row.key === phone.key ? { ...row, areaCode: val } : row)),
                    })
                  }
                />
              ) : null}
              <Input
                placeholder={t('请输入手机号或座机号')}
                style={{ width: 220 }}
                value={phone.number}
                onChange={(val) =>
                  patchForm({
                    phones: form.phones.map((row) => (row.key === phone.key ? { ...row, number: val } : row)),
                  })
                }
              />
              <Radio
                checked={form.primaryPhoneKey ? form.primaryPhoneKey === phone.key : index === 0}
                onChange={() => patchForm({ primaryPhoneKey: phone.key })}
              >
                {t('主号')}
              </Radio>
              <Button
                theme="borderless"
                type="danger"
                aria-label={t('删除联系电话')}
                icon={<DeleteIcon />}
                disabled={form.phones.length <= 1}
                onClick={() => {
                  const rest = form.phones.filter((row) => row.key !== phone.key);
                  patchForm({
                    phones: rest,
                    primaryPhoneKey:
                      form.primaryPhoneKey === phone.key ? rest[0]?.key || '' : form.primaryPhoneKey,
                  });
                }}
              />
            </div>
          ))}
          <div>
            <Button
              theme="borderless"
              type="primary"
              icon={<IconPlus />}
              onClick={() => {
                const row = newPhoneRow();
                patchForm({
                  phones: [...form.phones, row],
                  primaryPhoneKey: form.primaryPhoneKey || row.key,
                });
              }}
            >
              {t('添加联系电话')}
            </Button>
          </div>
        </div>
      </Field>

      <div style={{ height: 16 }} />
      <SectionTitle text={t('附件信息')} />
      <Field label={t('资质图片')} tip={t('请填写营业执照等资质文件的图片 URL')}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {form.qualificationImages.map((url, index) => (
            <div key={`${url}-${index}`} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {url ? (
                <img
                  src={url}
                  alt=""
                  style={{ width: 48, height: 48, borderRadius: 4, objectFit: 'cover', flexShrink: 0 }}
                />
              ) : null}
              <Input
                placeholder="https://..."
                style={{ width: 420 }}
                value={url}
                onChange={(val) =>
                  patchForm({
                    qualificationImages: form.qualificationImages.map((item, i) => (i === index ? val : item)),
                  })
                }
              />
              <Button
                theme="borderless"
                type="danger"
                aria-label={t('删除资质图片')}
                icon={<DeleteIcon />}
                onClick={() =>
                  patchForm({ qualificationImages: form.qualificationImages.filter((_, i) => i !== index) })
                }
              />
            </div>
          ))}
          <div>
            <Button
              theme="borderless"
              type="primary"
              icon={<IconPlus />}
              onClick={() => patchForm({ qualificationImages: [...form.qualificationImages, ''] })}
            >
              {t('添加资质图片')}
            </Button>
          </div>
        </div>
      </Field>
      <Field label={t('备注信息')}>
        <TextArea
          placeholder={t('请输入备注信息')}
          rows={3}
          style={{ width: 500 }}
          value={form.remark}
          onChange={(val) => patchForm({ remark: val })}
        />
      </Field>
    </SideSheet>
  );
}

export function SupplierList() {
  const { t } = useI18n();
  const [reloadKey, setReloadKey] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierItem | null>(null);
  const [categories, setCategories] = useState<Array<{ id: number; name: string }>>([]);

  useEffect(() => {
    apiGet<any>('/supplyChain/supplierCategory/list', { page: 1, size: 100 })
      .then((res) =>
        setCategories(
          (res.records || []).map((item: any) => ({ id: Number(item.id), name: item.categoryName || item.name || '' })),
        ),
      )
      .catch(() => setCategories([]));
  }, []);

  const columns: ColumnConfig<SupplierItem>[] = [
    {
      title: t('供应商名称'),
      dataIndex: 'vendorName',
      width: 180,
      render: (val: any, row: SupplierItem) => (
        <span style={{ fontWeight: 500 }}>{val || row.name || '--'}</span>
      ),
    },
    {
      title: t('供应商编号'),
      dataIndex: 'vendorCode',
      width: 150,
      render: (val: any, row: SupplierItem) => val || row.code || '--',
    },
    {
      title: t('供应商分类'),
      dataIndex: 'categoryName',
      width: 130,
      render: (val: any) => val || '--',
    },
    {
      title: t('联系人'),
      dataIndex: 'contactName',
      width: 120,
      render: (val: any) => val || '--',
    },
    {
      title: t('状态'),
      dataIndex: 'status',
      width: 100,
      render: (val: any, row: SupplierItem) => (
        <Switch
          checked={Number(val ?? row.status) === 1}
          onChange={async (checked) => {
            try {
              // 原版 changeSupplierStatus 契约：status 1=启用 2=禁用
              await apiPost('/supplyChain/supplier/status', {
                id: Number(row.vendorId ?? row.id ?? 0),
                shopId: Number(currentShopId() || 0),
                status: checked ? 1 : 2,
              });
              Toast.success(t('状态更新成功'));
              setReloadKey((k) => k + 1);
            } catch (error) {
              Toast.error({ content: errMsg(error, t) });
            }
          }}
        />
      ),
    },
    {
      title: t('创建时间'),
      dataIndex: 'createTime',
      width: 170,
      render: (val: any) => val || '--',
    },
    {
      title: t('操作'),
      width: 120,
      render: (_: any, record: SupplierItem) => (
        <Button
          theme="borderless"
          type="primary"
          size="small"
          onClick={() => {
            setEditing(record);
            setFormOpen(true);
          }}
        >
          {t('编辑')}
        </Button>
      ),
    },
  ];

  return (
    <div>
      <ListPage<SupplierItem>
        key={reloadKey}
        api="/supplyChain/supplier/list"
        rowKey={(row) => String(row.vendorId ?? row.id ?? '')}
        columns={columns}
        toolbarExtra={
          <Button
            icon={<IconPlus />}
            type="primary"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            {t('添加供应商')}
          </Button>
        }
        filters={[
          {
            // 后端 supplier/list 只认 keyword（匹配 vendor_name 列）：
            // 原 vendorName/vendorCode 两框不被接收、搜索无效，合并为 keyword 一框
            field: 'keyword',
            label: t('供应商名称'),
            placeholder: t('输入供应商名称'),
            type: 'input',
          },
        ]}
      />

      <SupplierFormDrawer
        visible={formOpen}
        editing={formOpen ? editing : null}
        categories={categories}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false);
          setReloadKey((k) => k + 1);
        }}
      />
    </div>
  );
}

/* ==================================================================
   2. 供应商分类 (SupplierCategories / supplierCategoryManage)
   保存契约对齐原版 supplierCategory.ts：{id?, shopId, categoryName, status, remark}
================================================================== */
interface SupplierCategoryItem {
  id: number;
  categoryName?: string;
  name?: string;
  /** 列表行原表键（蛇形）双读：category_name/remark/sort_order */
  category_name?: string;
  remark?: string;
  sortOrder?: number;
  sort_order?: number;
  status?: number; // 1 启用, 2 禁用
}

export function SupplierCategories() {
  const { t } = useI18n();
  const [reloadKey, setReloadKey] = useState(0);
  const [formVisible, setFormVisible] = useState(false);
  const [formLoading, setFormLoading] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formState, setFormState] = useState({ categoryName: '', remark: '', status: 1, sortOrder: 50 });

  const openForm = (record?: SupplierCategoryItem) => {
    if (record) {
      setEditingId(record.id);
      // 编辑必须回填备注/排序：原先 remark 写死空串、表单无排序项且提交不带
      // sortOrder，后端 update 以 remark=''、sortOrder=50 覆盖——每编辑一次
      // 分类，备注被清空、排序被重置
      setFormState({
        categoryName: record.categoryName || record.category_name || record.name || '',
        remark: record.remark || '',
        status: Number(record.status) === 2 ? 2 : 1,
        sortOrder: Number(record.sortOrder ?? record.sort_order ?? 50),
      });
    } else {
      setEditingId(null);
      setFormState({ categoryName: '', remark: '', status: 1, sortOrder: 50 });
    }
    setFormVisible(true);
  };

  const handleFormSubmit = async () => {
    if (!formState.categoryName.trim()) {
      Toast.error(t('分类名称不能为空'));
      return;
    }
    setFormLoading(true);
    try {
      await apiPost('/supplyChain/supplierCategory/save', {
        ...(editingId ? { id: editingId } : {}),
        shopId: Number(currentShopId() || 0),
        categoryName: formState.categoryName.trim(),
        status: formState.status,
        remark: formState.remark.trim(),
        sortOrder: formState.sortOrder,
      });
      Toast.success(t('保存成功'));
      setFormVisible(false);
      setReloadKey((k) => k + 1);
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiPost('/supplyChain/supplierCategory/delete', { id, shopId: Number(currentShopId() || 0) });
      Toast.success(t('删除成功'));
      setReloadKey((k) => k + 1);
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    }
  };

  const columns: ColumnConfig<SupplierCategoryItem>[] = [
    {
      title: t('分类名称'),
      dataIndex: 'categoryName',
      render: (val: any, row: SupplierCategoryItem) => (
        <span style={{ fontWeight: 500 }}>{val || row.name || '--'}</span>
      ),
    },
    {
      title: t('状态'),
      dataIndex: 'status',
      width: 100,
      render: (val: any, row: SupplierCategoryItem) => (
        <Switch
          checked={Number(val ?? row.status) === 1}
          onChange={async (checked) => {
            try {
              await apiPost('/supplyChain/supplierCategory/status', {
                id: row.id,
                shopId: Number(currentShopId() || 0),
                status: checked ? 1 : 2,
              });
              Toast.success(t('状态更新成功'));
              setReloadKey((k) => k + 1);
            } catch (error) {
              Toast.error({ content: errMsg(error, t) });
            }
          }}
        />
      ),
    },
    {
      title: t('操作'),
      width: 140,
      render: (_: any, record: SupplierCategoryItem) => (
        <Space>
          <Button theme="borderless" type="primary" size="small" onClick={() => openForm(record)}>
            {t('编辑')}
          </Button>
          <Popconfirm
            title={t('您确认要删除此分类吗？')}
            okType="danger"
            onConfirm={() => handleDelete(record.id)}
          >
            <Button theme="borderless" type="danger" size="small">
              {t('删除')}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <ListPage<SupplierCategoryItem>
        key={reloadKey}
        api="/supplyChain/supplierCategory/list"
        rowKey="id"
        columns={columns}
        toolbarExtra={
          <Button icon={<IconPlus />} type="primary" onClick={() => openForm()}>
            {t('添加分类')}
          </Button>
        }
        filters={[
          {
            field: 'keyword',
            label: t('分类名称'),
            placeholder: t('输入分类名称'),
            type: 'input',
          },
        ]}
      />

      <Modal
        title={editingId ? t('编辑分类') : t('添加分类')}
        visible={formVisible}
        onCancel={() => setFormVisible(false)}
        onOk={handleFormSubmit}
        confirmLoading={formLoading}
        width={520}
        okText={t('确定')}
        cancelText={t('取消')}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <div style={{ marginBottom: 6, fontWeight: 500 }}>{t('分类名称')}</div>
            <Input
              placeholder={t('请输入供应商分类名称')}
              value={formState.categoryName}
              onChange={(val) => setFormState({ ...formState, categoryName: val })}
            />
          </div>
          <div>
            <div style={{ marginBottom: 6, fontWeight: 500 }}>{t('启用状态')}</div>
            <Switch
              checked={formState.status === 1}
              onChange={(checked) => setFormState({ ...formState, status: checked ? 1 : 2 })}
            />
          </div>
          <div>
            <div style={{ marginBottom: 6, fontWeight: 500 }}>{t('排序')}</div>
            <InputNumber
              style={{ width: '100%' }}
              min={0}
              value={formState.sortOrder}
              onChange={(val) => setFormState({ ...formState, sortOrder: Number(val) || 0 })}
            />
          </div>
          <div>
            <div style={{ marginBottom: 6, fontWeight: 500 }}>{t('备注')}</div>
            <TextArea
              placeholder={t('请输入备注')}
              rows={2}
              value={formState.remark}
              onChange={(val) => setFormState({ ...formState, remark: val })}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}

/* ==================================================================
   3. 供应商商品 (SupplierProducts / selfVendorProductManage)
   顶部汇总卡取供应商/供应商商品两列表的 total（原 summary 端点与 list 同 handler、数字恒错）；
   「批量挂接平台商品」抽屉对齐原版 supplierProduct/Manage.vue：
   GET product/product/list 选商品 -> 逐 SKU 设供货价/最小起订量 ->
   POST supplyChain/supplierProduct/batchSave
================================================================== */
interface SupplierProductItem {
  id?: number;
  productId?: number;
  productName?: string;
  vendorName?: string;
  supplierName?: string;
  productSn?: string;
  purchasePrice?: number | string;
  purchaseEnabled?: number;
  supplyStock?: number;
  updateTime?: string;
}

interface ProductLinkLine {
  key: string;
  productId: string;
  skuId: string;
  productName: string;
  skuName: string;
  picThumb: string;
  supplyPrice: string;
  minPurchaseQty: string;
  // 双模式：规格进货价（与供货价分离）/ 规格可进货开关。
  purchasePrice: string;
  skuPurchaseEnabled: number;
}

function ProductPickerModal({
  visible,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  onConfirm: (lines: ProductLinkLine[]) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [records, setRecords] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Array<string | number>>([]);
  // 跨页已选商品累积（key→行）：原先 confirm 只在当前页 records 里过滤，
  // 翻页前勾的商品静默丢失——照采购域 ProductSelectorModal 的累积范式修
  const [pickedMap, setPickedMap] = useState<Map<string, any>>(new Map());
  const pageSize = 10;

  useEffect(() => {
    if (!visible) return;
    setKeyword('');
    setAppliedKeyword('');
    setPage(1);
    setSelectedKeys([]);
    setPickedMap(new Map());
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setLoading(true);
    apiGet<any>('/product/product/list', {
      keyword: appliedKeyword || undefined,
      productType: 1,
      showVendorProduct: 0,
      page,
      size: pageSize,
    })
      .then((res) => {
        if (!alive) return;
        setRecords(
          (res.records || []).map((row: any, index: number) => ({
            ...row,
            key: String(row.productId ?? row.id ?? index),
          })),
        );
        setTotal(Number(res.total || 0));
      })
      .catch((error) => alive && Toast.error({ content: errMsg(error, t) }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [visible, appliedKeyword, page]);

  const rowSelection: any = {
    selectedRowKeys: selectedKeys,
    onChange: (keys: Array<string | number>) => {
      const nextKeys = keys || [];
      setSelectedKeys(nextKeys);
      // 仅按当前页行增删累积：本页勾选的加入、本页取消的移出，其他页已选不动
      setPickedMap((prev) => {
        const next = new Map(prev);
        const keySet = new Set(nextKeys.map(String));
        records.forEach((row) => {
          if (keySet.has(String(row.key))) next.set(String(row.key), row);
          else next.delete(String(row.key));
        });
        return next;
      });
    },
  };

  const confirm = () => {
    const picked = Array.from(pickedMap.values());
    const lines: ProductLinkLine[] = [];
    picked.forEach((row) => {
      const productId = String(row.productId ?? row.id ?? '');
      const skus = Array.isArray(row.productSku) && row.productSku.length ? row.productSku : [{ skuId: 0, skuName: '' }];
      skus.forEach((sku: any) => {
        const skuId = String(sku.skuId ?? sku.productSkuId ?? sku.id ?? 0);
        lines.push({
          key: `${productId}:${skuId}`,
          productId,
          skuId,
          productName: row.productName || '',
          skuName: sku.skuName || sku.skuValue || sku.skuSpecText || '',
          picThumb: row.picThumb || row.picUrl || '',
          supplyPrice: String(sku.productPrice ?? row.productPrice ?? 0),
          minPurchaseQty: '1',
          purchasePrice: String(sku.productPrice ?? row.productPrice ?? 0),
          skuPurchaseEnabled: 1,
        });
      });
    });
    onConfirm(lines);
  };

  return (
    <Modal
      title={t('选择平台商品')}
      visible={visible}
      onCancel={onCancel}
      width={820}
      footer={
        <Space>
          <Button onClick={onCancel}>{t('取消')}</Button>
          <Button theme="solid" type="primary" disabled={pickedMap.size === 0} onClick={confirm}>
            {t('确认')} ({pickedMap.size})
          </Button>
        </Space>
      }
    >
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <Input
          placeholder={t('请输入商品名称')}
          value={keyword}
          showClear
          style={{ width: 240 }}
          onChange={(val) => setKeyword(val)}
          onEnterPress={() => {
            setPage(1);
            setAppliedKeyword(keyword.trim());
          }}
        />
        <Button
          type="primary"
          onClick={() => {
            setPage(1);
            setAppliedKeyword(keyword.trim());
          }}
        >
          {t('搜索')}
        </Button>
      </div>
      <Table
        loading={loading}
        dataSource={records}
        rowKey="key"
        rowSelection={rowSelection}
        pagination={{ currentPage: page, pageSize, total, onChange: (next: number) => setPage(next) }}
        columns={
          [
            {
              title: t('商品信息'),
              dataIndex: 'productName',
              render: (_: any, row: any) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {row.picThumb || row.picUrl ? (
                    <img
                      src={row.picThumb || row.picUrl}
                      alt=""
                      style={{ width: 40, height: 40, borderRadius: 4, objectFit: 'cover' }}
                    />
                  ) : null}
                  <div>{row.productName || '-'}</div>
                </div>
              ),
            },
            {
              title: t('平台售价(元)'),
              dataIndex: 'productPrice',
              width: 120,
              render: (val: any) => (Number.isFinite(Number(val)) ? Number(val).toFixed(2) : '--'),
            },
            {
              title: t('规格数'),
              width: 90,
              render: (_: any, row: any) =>
                Array.isArray(row.productSku) && row.productSku.length ? row.productSku.length : 1,
            },
          ] as any
        }
      />
    </Modal>
  );
}

function SupplierProductBatchDrawer({
  visible,
  onClose,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  const [supplierOptions, setSupplierOptions] = useState<SupplierOptionItem[]>([]);
  const [vendorId, setVendorId] = useState('');
  const [lines, setLines] = useState<ProductLinkLine[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [batchSupplyPrice, setBatchSupplyPrice] = useState('');
  const [batchMinQty, setBatchMinQty] = useState('');
  // 商品级进货开关（双模式）：本次挂接商品统一开关，默认关不影响存量。
  const [productPurchaseEnabled, setProductPurchaseEnabled] = useState(0);

  useEffect(() => {
    if (!visible) return;
    setVendorId('');
    setLines([]);
    setBatchSupplyPrice('');
    setBatchMinQty('');
    setProductPurchaseEnabled(0);
    fetchSupplierOptions(currentShopId() || 0)
      .then(setSupplierOptions)
      .catch(() => setSupplierOptions([]));
  }, [visible]);

  const updateLine = (key: string, patch: Partial<ProductLinkLine>) => {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };

  const submit = async () => {
    if (!vendorId) return Toast.warning(t('请选择供应商'));
    if (!lines.length) return Toast.warning(t('请选择要挂接的平台商品'));
    for (const line of lines) {
      if (!parseMoneyValid(line.supplyPrice)) {
        return Toast.warning(t('商品「{name}」的供货价格式不正确（最多两位小数）', { name: line.productName }));
      }
      if (!parseMoneyValid(line.purchasePrice)) {
        return Toast.warning(t('商品「{name}」的进货价格式不正确（最多两位小数）', { name: line.productName }));
      }
      if ((Math.round(Number(line.minPurchaseQty)) || 0) < 1) {
        return Toast.warning(t('商品「{name}」的最小起订量需大于 0', { name: line.productName }));
      }
    }
    setSaving(true);
    try {
      const grouped = new Map<string, ProductLinkLine[]>();
      lines.forEach((line) => {
        grouped.set(line.productId, [...(grouped.get(line.productId) || []), line]);
      });
      await apiPost('/supplyChain/supplierProduct/batchSave', {
        shopId: Number(currentShopId() || 0),
        vendorId: Number(vendorId),
        products: [...grouped.entries()].map(([productId, skus]) => ({
          productId: Number(productId),
          status: 1,
          purchaseEnabled: productPurchaseEnabled === 1 ? 1 : 0,
          skus: skus.map((line) => ({
            skuId: Number(line.skuId),
            supplyPrice: Number(line.supplyPrice),
            purchasePrice: Number(line.purchasePrice),
            purchaseEnabled: line.skuPurchaseEnabled === 1 ? 1 : 0,
            minPurchaseQty: Math.max(1, Math.round(Number(line.minPurchaseQty) || 1)),
          })),
        })),
      });
      Toast.success(t('挂接成功'));
      onSaved();
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      title: t('商品信息'),
      dataIndex: 'productName',
      render: (_: any, row: ProductLinkLine) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {row.picThumb ? (
            <img src={row.picThumb} alt="" style={{ width: 40, height: 40, borderRadius: 4, objectFit: 'cover' }} />
          ) : null}
          <div>
            <div>{row.productName}</div>
            {row.skuName ? <Text type="tertiary" size="small">{row.skuName}</Text> : null}
          </div>
        </div>
      ),
    },
    {
      title: t('供货价(元)'),
      width: 150,
      render: (_: any, row: ProductLinkLine) => (
        <InputNumber
          size="small"
          style={{ width: 120 }}
          min={0}
          value={row.supplyPrice}
          onChange={(val) => updateLine(row.key, { supplyPrice: String(val ?? '') })}
        />
      ),
    },
    {
      title: t('最小起订量'),
      width: 150,
      render: (_: any, row: ProductLinkLine) => (
        <InputNumber
          size="small"
          style={{ width: 120 }}
          min={1}
          step={1}
          precision={0}
          value={row.minPurchaseQty}
          onChange={(val) => updateLine(row.key, { minPurchaseQty: String(val ?? '') })}
        />
      ),
    },
    {
      title: t('进货价(元)'),
      width: 150,
      render: (_: any, row: ProductLinkLine) => (
        <InputNumber
          size="small"
          style={{ width: 120 }}
          min={0}
          value={row.purchasePrice}
          onChange={(val) => updateLine(row.key, { purchasePrice: String(val ?? '') })}
        />
      ),
    },
    {
      title: t('规格可进货'),
      width: 110,
      render: (_: any, row: ProductLinkLine) => (
        <Switch
          size="small"
          checked={row.skuPurchaseEnabled === 1}
          onChange={(checked) => updateLine(row.key, { skuPurchaseEnabled: checked ? 1 : 0 })}
        />
      ),
    },
    {
      title: t('操作'),
      width: 80,
      render: (_: any, row: ProductLinkLine) => (
        <Button
          theme="borderless"
          type="danger"
          size="small"
          onClick={() => setLines((prev) => prev.filter((line) => line.key !== row.key))}
        >
          {t('删除')}
        </Button>
      ),
    },
  ];

  return (
    <SideSheet
      title={t('批量挂接平台商品')}
      visible={visible}
      onCancel={onClose}
      width={860}
      placement="right"
      bodyStyle={{ overflowY: 'auto' }}
      footer={
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>{t('取消')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={submit}>
            {t('保存')}
          </Button>
        </div>
      }
    >
      <Field label={t('供应商')} required>
        <Select
          placeholder={t('选择供应商')}
          style={{ width: 320 }}
          showClear
          filter
          value={vendorId || undefined}
          optionList={supplierOptions.map((item) => ({ label: item.vendorName, value: String(item.vendorId) }))}
          onChange={(val) => {
            setVendorId(val === undefined || val === null ? '' : String(val));
            setLines([]);
          }}
        />
      </Field>
      <Field
        label={t('商品进货开关')}
        tip={t('开启后本次挂接商品支持门店进货（还须供应商开启门店进货、规格可进货并维护进货价）')}
      >
        <Switch
          checked={productPurchaseEnabled === 1}
          onChange={(checked) => setProductPurchaseEnabled(checked ? 1 : 0)}
        />
      </Field>
      <div style={{ marginBottom: 12 }}>
        <Button type="primary" icon={<IconPlus />} disabled={!vendorId} onClick={() => setPickerOpen(true)}>
          {t('选择平台商品')}
        </Button>
        {lines.length ? (
          <Text style={{ marginLeft: 8 }}>{t('已选择 {count} 条供货明细', { count: lines.length })}</Text>
        ) : null}
      </div>
      {lines.length ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Input
            placeholder={t('供货价(元)')}
            style={{ width: 130 }}
            value={batchSupplyPrice}
            onChange={(val) => setBatchSupplyPrice(val)}
          />
          <Input
            placeholder={t('最小起订量')}
            style={{ width: 130 }}
            value={batchMinQty}
            onChange={(val) => setBatchMinQty(val)}
          />
          <Button
            onClick={() => {
              if (!batchSupplyPrice && !batchMinQty) return Toast.warning(t('请先填写要批量填充的值'));
              setLines((prev) =>
                prev.map((line) => ({
                  ...line,
                  ...(batchSupplyPrice ? { supplyPrice: batchSupplyPrice } : {}),
                  ...(batchMinQty ? { minPurchaseQty: batchMinQty } : {}),
                })),
              );
            }}
          >
            {t('批量填充')}
          </Button>
        </div>
      ) : null}
      <Table
        dataSource={lines}
        rowKey="key"
        columns={columns as any}
        pagination={false}
        empty={t('暂无商品，请点击「选择平台商品」')}
      />

      <ProductPickerModal
        visible={pickerOpen}
        onCancel={() => setPickerOpen(false)}
        onConfirm={(incoming) => {
          setLines((prev) => {
            const next = [...prev];
            incoming.forEach((line) => {
              if (!next.some((item) => item.key === line.key)) next.push(line);
            });
            return next;
          });
          setPickerOpen(false);
        }}
      />
    </SideSheet>
  );
}

export function SupplierProducts() {
  const { t } = useI18n();
  const [reloadKey, setReloadKey] = useState(0);
  const [batchOpen, setBatchOpen] = useState(false);
  const [skuEditRecord, setSkuEditRecord] = useState<SupplierProductItem | null>(null);
  const [togglingId, setTogglingId] = useState<number>(0);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [supplierTotal, setSupplierTotal] = useState(0);
  const [productTotal, setProductTotal] = useState(0);

  useEffect(() => {
    let alive = true;
    setSummaryLoading(true);
    // 原先调的 supplierProduct/summary 与 list 是同一 handler：返回的是商品行
    // 分页（total=商品行数、行里没有 productCount），「供应商数量」实为商品行数、
    // 「挂接商品总数」恒 0。改为两个口径属实的总数查询（后端真聚合端点已登记立项）：
    // 供应商数量=供应商列表 total、挂接商品总数=供应商商品列表 total
    Promise.all([
      apiGet<any>('/supplyChain/supplier/list', { page: 1, size: 1 }).catch(() => null),
      apiGet<any>('/supplyChain/supplierProduct/list', { page: 1, size: 1 }).catch(() => null),
    ])
      .then(([supplierRes, productRes]) => {
        if (!alive) return;
        setSupplierTotal(Number(supplierRes?.total ?? 0) || 0);
        setProductTotal(Number(productRes?.total ?? 0) || 0);
      })
      .finally(() => alive && setSummaryLoading(false));
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const columns: ColumnConfig<SupplierProductItem>[] = [
    {
      title: t('商品名称'),
      dataIndex: 'productName',
      render: (val: any, row: SupplierProductItem) => (
        <div>
          <div style={{ fontWeight: 500 }}>{val || '--'}</div>
          {row.productSn ? <Text type="tertiary" size="small">{t('货号: {sn}', { sn: row.productSn })}</Text> : null}
        </div>
      ),
    },
    {
      title: t('供应商'),
      dataIndex: 'vendorName',
      width: 180,
      render: (val: any, row: SupplierProductItem) => val || row.supplierName || '--',
    },
    {
      title: t('供货价(元)'),
      dataIndex: 'purchasePrice',
      width: 140,
      render: (val: any) => (
        <span style={{ fontWeight: 600, color: 'var(--primary, #1456f0)' }}>
          {Number.isFinite(Number(val)) ? Number(val).toFixed(2) : '--'}
        </span>
      ),
    },
    {
      title: t('供货库存'),
      dataIndex: 'supplyStock',
      width: 120,
      render: (val: any) => val ?? 0,
    },
    {
      title: t('更新时间'),
      dataIndex: 'updateTime',
      width: 170,
      render: (val: any) => val || '--',
    },
    {
      // 双模式商品进货开关（POST supplierProduct/purchaseEnabled）：
      // 与在供状态独立，默认关；开启后还须规格可进货+进货价才可建单。
      title: t('支持进货'),
      dataIndex: 'purchaseEnabled',
      width: 110,
      render: (val: any, row: SupplierProductItem) => (
        <Switch
          size="small"
          checked={Number(val) === 1}
          loading={togglingId === Number(row.id)}
          onChange={async (checked) => {
            const id = Number(row.id);
            if (!id) return;
            setTogglingId(id);
            try {
              await apiPost('/supplyChain/supplierProduct/purchaseEnabled', {
                id,
                purchaseEnabled: checked ? 1 : 0,
              });
              Toast.success(checked ? t('已开启商品进货') : t('已关闭商品进货'));
              setReloadKey((k) => k + 1);
            } catch (error) {
              Toast.error({ content: errMsg(error, t) });
            } finally {
              setTogglingId(0);
            }
          }}
        />
      ),
    },
    {
      title: t('操作'),
      width: 130,
      render: (_: any, row: SupplierProductItem) => (
        <Button theme="borderless" type="primary" size="small" onClick={() => setSkuEditRecord(row)}>
          {t('进货价维护')}
        </Button>
      ),
    },
  ];

  return (
    <div>
      <Card shadows="hover" style={{ marginBottom: 12 }} bodyStyle={{ padding: '16px 24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 48 }}>
            <div>
              <div style={{ fontSize: 13, color: 'var(--semi-color-text-2)', marginBottom: 4 }}>{t('供应商数量')}</div>
              <div style={{ fontSize: 22, fontWeight: 600 }}>{summaryLoading ? '--' : supplierTotal}</div>
            </div>
            <div>
              <div style={{ fontSize: 13, color: 'var(--semi-color-text-2)', marginBottom: 4 }}>{t('挂接商品总数')}</div>
              <div style={{ fontSize: 22, fontWeight: 600 }}>{summaryLoading ? '--' : productTotal}</div>
            </div>
          </div>
          <Text type="tertiary" size="small">
            {t('数据来源：供应商列表与供应商商品列表的总数')}
          </Text>
        </div>
      </Card>
      <ListPage<SupplierProductItem>
        key={reloadKey}
        api="/supplyChain/supplierProduct/list"
        rowKey={(row) => String(row.id ?? row.productId ?? '')}
        columns={columns}
        toolbarExtra={
          <Button icon={<IconPlus />} type="primary" onClick={() => setBatchOpen(true)}>
            {t('批量挂接平台商品')}
          </Button>
        }
        filters={[
          {
            field: 'keyword',
            label: t('商品'),
            placeholder: t('输入商品名称/货号'),
            type: 'input',
          },
          // 原「供应商」筛选框 field=supplierId：后端 Pg 无此字段（且文案让填
          // 名称、后端只可能按数字 id 过滤），输入毫无效果——已撤除，
          // 按供应商过滤待后端给 list 补 vendorId 过滤后恢复
        ]}
      />

      <SupplierProductBatchDrawer
        visible={batchOpen}
        onClose={() => setBatchOpen(false)}
        onSaved={() => {
          setBatchOpen(false);
          setReloadKey((k) => k + 1);
        }}
      />
      <SupplierSkuPurchaseModal
        record={skuEditRecord}
        onClose={() => setSkuEditRecord(null)}
        onSaved={() => setReloadKey((k) => k + 1)}
      />
    </div>
  );
}

interface SupplierSkuRow {
  id: number;
  skuAttrVal?: string;
  skuSn?: string;
  supplyPrice?: number | string;
  purchasePrice?: number | string;
  purchaseEnabled?: number;
}

/** 规格进货价维护（FIX2-B）：详情附规格行，逐行原地保存
 *  （POST supplierProduct/skuPurchase，规格行 ID 稳定不重建）。 */
function SupplierSkuPurchaseModal({
  record,
  onClose,
  onSaved,
}: {
  record: SupplierProductItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [rows, setRows] = useState<SupplierSkuRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!record?.id) return;
    let alive = true;
    setLoading(true);
    apiGet<any>('/supplyChain/supplierProduct/detail', { id: record.id })
      .then((res) => {
        if (!alive) return;
        setRows(
          (res?.skus || []).map((sku: any) => ({
            id: Number(sku.id),
            skuAttrVal: sku.skuAttrVal || sku.sku_attr_val || '',
            skuSn: sku.skuSn || sku.sku_sn || '',
            supplyPrice: sku.supplyPrice ?? sku.supply_price,
            purchasePrice: String(sku.purchasePrice ?? sku.purchase_price ?? 0),
            purchaseEnabled: Number(sku.purchaseEnabled ?? sku.purchase_enabled ?? 1) === 1 ? 1 : 0,
          })),
        );
      })
      .catch((error) => alive && Toast.error({ content: errMsg(error, t) }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [record, t]);

  const save = async () => {
    for (const row of rows) {
      if (!parseMoneyValid(String(row.purchasePrice ?? ''))) {
        return Toast.warning(t('规格「{name}」的进货价格式不正确（最多两位小数）', { name: row.skuAttrVal || row.id }));
      }
    }
    setSaving(true);
    try {
      for (const row of rows) {
        await apiPost('/supplyChain/supplierProduct/skuPurchase', {
          id: row.id,
          purchasePrice: Number(row.purchasePrice),
          purchaseEnabled: row.purchaseEnabled === 1 ? 1 : 0,
        });
      }
      Toast.success(t('进货价已保存'));
      onSaved();
      onClose();
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`${t('进货价维护')} - ${record?.productName || ''}`}
      visible={Boolean(record)}
      onCancel={onClose}
      width={760}
      footer={
        <Space>
          <Button onClick={onClose}>{t('取消')}</Button>
          <Button theme="solid" type="primary" loading={saving} disabled={!rows.length} onClick={save}>
            {t('保存')}
          </Button>
        </Space>
      }
    >
      <Table
        loading={loading}
        dataSource={rows}
        rowKey="id"
        pagination={false}
        empty={t('暂无规格')}
        columns={
          [
            {
              title: t('规格'),
              dataIndex: 'skuAttrVal',
              render: (val: any, row: SupplierSkuRow) => (
                <div>
                  <div>{val || t('默认规格')}</div>
                  {row.skuSn ? <Text type="tertiary" size="small">{row.skuSn}</Text> : null}
                </div>
              ),
            },
            {
              title: t('供货价(元)'),
              dataIndex: 'supplyPrice',
              width: 120,
              render: (val: any) => (Number.isFinite(Number(val)) ? Number(val).toFixed(2) : '--'),
            },
            {
              title: t('进货价(元)'),
              width: 160,
              render: (_: any, row: SupplierSkuRow) => (
                <InputNumber
                  size="small"
                  style={{ width: 130 }}
                  min={0}
                  value={row.purchasePrice}
                  onChange={(val) =>
                    setRows((prev) =>
                      prev.map((item) => (item.id === row.id ? { ...item, purchasePrice: String(val ?? '') } : item)),
                    )
                  }
                />
              ),
            },
            {
              title: t('规格可进货'),
              width: 110,
              render: (_: any, row: SupplierSkuRow) => (
                <Switch
                  size="small"
                  checked={row.purchaseEnabled === 1}
                  onChange={(checked) =>
                    setRows((prev) =>
                      prev.map((item) =>
                        item.id === row.id ? { ...item, purchaseEnabled: checked ? 1 : 0 } : item,
                      ),
                    )
                  }
                />
              ),
            },
          ] as any
        }
      />
    </Modal>
  );
}

/* ==================================================================
   4. 供应链设置 (PurchaseSetting / purchaseSettingManage)
   契约对齐原版 purchaseSetting.ts：detail 返回 autoFinishDays/allowOverReceive/
   inherited；save 提交 {shopId, autoFinishDays, allowOverReceive}
================================================================== */
export function PurchaseSetting() {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [autoFinishDays, setAutoFinishDays] = useState<string>('');
  const [allowOverReceive, setAllowOverReceive] = useState(false);
  const [inherited, setInherited] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    apiGet<any>('/supplyChain/purchaseSetting/detail')
      .then((res) => {
        if (!alive) return;
        setAutoFinishDays(res?.autoFinishDays === null || res?.autoFinishDays === undefined ? '' : String(res.autoFinishDays));
        setAllowOverReceive(Number(res?.allowOverReceive) === 1);
        setInherited(res?.inherited === true);
      })
      .catch(() => undefined)
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiPost('/supplyChain/purchaseSetting/save', {
        shopId: Number(currentShopId() || 0),
        autoFinishDays: autoFinishDays === '' ? null : Number(autoFinishDays),
        allowOverReceive: inherited ? null : allowOverReceive ? 1 : 0,
      });
      Toast.success(t('供应链设置保存成功'));
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title={t('采购与供应链设置')} loading={loading}>
      <div className="auto-config-section">
        <div className="auto-config-field">
          <label>{t('采购单自动完结天数')}</label>
          <div className="auto-config-control">
            <InputNumber
              style={{ width: 240 }}
              min={0}
              max={3650}
              step={1}
              precision={0}
              placeholder={t('留空表示不自动完结')}
              value={autoFinishDays === '' ? undefined : Number(autoFinishDays)}
              onChange={(val) => setAutoFinishDays(val === null || val === undefined ? '' : String(val))}
            />
            <p className="auto-config-field-help">
              {t('采购单超过该天数仍未完结时由系统自动完结；留空表示不启用自动完结。')}
            </p>
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('允许超量收货')}</label>
          <div className="auto-config-control">
            <Switch
              checked={allowOverReceive}
              disabled={inherited}
              onChange={(checked) => setAllowOverReceive(checked)}
            />
            {inherited ? (
              <p className="auto-config-field-help">
                {t('当前店铺未单独配置，继承上级设置，如需修改请先在上级店铺配置。')}
              </p>
            ) : null}
          </div>
        </div>
      </div>
      <div className="auto-config-actions">
        <Button theme="solid" type="primary" loading={saving} onClick={handleSave}>
          {t('保存设置')}
        </Button>
      </div>
    </Card>
  );
}
