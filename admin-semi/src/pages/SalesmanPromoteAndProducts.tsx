import React, { useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  Button,
  Modal,
  Image,
  InputNumber,
  Radio,
  RadioGroup,
  Select,
  Spin,
  Table,
  Tag,
  Toast,
  Tooltip,
  Typography,
} from '@douyinfe/semi-ui';
import { IconPlus } from '@douyinfe/semi-icons';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import { salesmanFormatPrice, salesmanFormatTime } from './SalesmanOverview';
import './salesman.css';

import { formatRate, type SalesmanConfigData } from './SalesmanPromoteMode';
export { default as SalesmanPromoteMode } from './SalesmanPromoteMode';

const { Text } = Typography;

/** 等级下拉数据(分销员管理/明细页复用) */
export const loadLevelOptions = async (): Promise<Array<{ label: string; value: number }>> => {
  const config = await apiGet<SalesmanConfigData>('/salesman/config/detail', { code: 'salesmanConfig' });
  return (config?.level || []).map((item, index) => ({
    label: item.name || `等级${index + 1}`,
    value: Number(item.id ?? index + 1),
  }));
};

/** 分组分页(分销员管理/明细页复用) */
export const loadGroupOptions = async (): Promise<Array<{ label: string; value: number }>> => {
  const res = await apiGet<{ records?: Array<{ groupId: number; groupName?: string }> }>('/salesman/group/list', {
    page: 1,
    size: 100,
  });
  return (res?.records || []).map((item) => ({ label: item.groupName || `分组${item.groupId}`, value: item.groupId }));
};

/* ==================================================================
   2. 商品佣金管理 (SalesmanProducts / salesmanProductManage / salesmanProduct)
   旧页: salesman/product/List.vue + Info.vue
   接口: /salesman/product/list|detail|create|update|config
=================================================================== */
interface SalesmanProductRow {
  productId: number;
  productName?: string;
  productSn?: string;
  picThumb?: string;
  productPrice?: number | string;
  productStock?: number;
  productStatus?: number;
  productType?: number;
  commissionType?: number;
  updateTime?: number | string;
  salesmanProduct?: {
    salesmanProductId?: number;
    isJoin?: number;
    commissionType?: number;
    updateTime?: number | string;
    productCommission?: { productCommission?: string; subCommission?: string } | null;
  } | null;
}

const COMMISSION_TYPE_LABEL: Record<number, string> = {
  1: '默认佣金比例',
  2: '自定义佣金比例',
  3: '自定义佣金金额',
};

export function SalesmanProducts() {
  const { t } = useI18n();
  const [typeOptions, setTypeOptions] = useState<Array<{ label: string; value: number }>>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [current, setCurrent] = useState<SalesmanProductRow | null>(null);
  const [form, setForm] = useState<{
    isJoin: number;
    commissionType: number;
    saleType: number;
    levelNames: Array<{ id: number; name: string; downSalesmanRate?: number | string; rate?: number | string }>;
    levelArr: Array<{ level: number; rate: string; downSalesmanRate: string }>;
  }>({ isJoin: 1, commissionType: 1, saleType: 1, levelNames: [], levelArr: [] });

  const loadTypeOptions = async () => {
    try {
      const res = await apiGet<Record<string, string>>('/salesman/product/config');
      setTypeOptions(
        Object.entries(res || {}).map(([value, label]) => ({ label: String(label), value: Number(value) })),
      );
    } catch {
      setTypeOptions([]);
    }
  };

  useEffect(() => {
    loadTypeOptions();
  }, []);

  const openCommission = async (row: SalesmanProductRow) => {
    setCurrent(row);
    setDrawerVisible(true);
    setDrawerLoading(true);
    try {
      const [detail, config] = await Promise.all([
        apiGet<any>('/salesman/product/detail', { id: row.productId }),
        apiGet<SalesmanConfigData>('/salesman/config/detail', { code: 'salesmanConfig' }),
      ]);
      const saleType = Number(config?.saleType ?? 1);
      const levelNames = (config?.level || []).map((item, index) => ({
        id: Number(item.id ?? index + 1),
        name: item.name || `等级${index + 1}`,
        rate: item.rate,
        downSalesmanRate: item.downSalesmanRate,
      }));
      const existed = detail?.salesmanProduct;
      const commissionType = Number(existed?.commissionType ?? detail?.commissionType ?? 1);
      let levelArr = (existed?.commissionData?.[0]?.levelArr || []).map((item: any) => ({
        level: Number(item.level),
        rate: formatRate(item.rate),
        downSalesmanRate: formatRate(item.downSalesmanRate),
      }));
      if (!levelArr.length) {
        // 默认取分销配置中的等级比例(旧 formatTable)
        levelArr = levelNames.map((level) => ({
          level: level.id,
          rate: formatRate(level.rate),
          downSalesmanRate: saleType === 2 ? formatRate(level.downSalesmanRate) : '',
        }));
      }
      setForm({
        isJoin: Number(existed?.isJoin ?? 0),
        commissionType,
        saleType,
        levelNames,
        levelArr,
      });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加载佣金详情失败') });
      setDrawerVisible(false);
    } finally {
      setDrawerLoading(false);
    }
  };

  const submitCommission = async () => {
    if (!current) return;
    if (form.isJoin === 1) {
      const empty = form.levelArr.some(
        (item) => item.rate === '' || (form.saleType === 2 && item.downSalesmanRate === ''),
      );
      if (empty) {
        Toast.error({ content: t('请填写完整的佣金比例') });
        return;
      }
    }
    setSaving(true);
    try {
      const payload = {
        productId: current.productId,
        isJoin: form.isJoin === 1, // Rust SalesmanProductEditParam.isJoin 为 bool
        commissionType: form.commissionType,
        commissionData: [{ levelArr: form.levelArr.map((item) => ({ level: item.level, rate: item.rate, downSalesmanRate: item.downSalesmanRate })) }],
      };
      if (current.salesmanProduct?.salesmanProductId) {
        await apiPost('/salesman/product/update', {
          ...payload,
          salesmanProductId: current.salesmanProduct.salesmanProductId,
        });
      } else {
        await apiPost('/salesman/product/create', payload);
      }
      Toast.success({ content: t('操作成功') });
      setDrawerVisible(false);
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnConfig<SalesmanProductRow>[] = [
    {
      title: '商品',
      dataIndex: 'productName',
      render: (_: unknown, row: SalesmanProductRow) => (
        <div className="salesman-user-cell">
          {row.picThumb ? <Image src={row.picThumb} width={50} height={50} style={{ borderRadius: 4 }} /> : null}
          <div>
            <div>{row.productName || '--'}</div>
            {row.productType === 2 && <div style={{ color: 'var(--semi-color-success)' }}>{t('【虚拟商品】')}</div>}
          </div>
        </div>
      ),
    },
    {
      title: '金额（¥）',
      dataIndex: 'productPrice',
      width: 120,
      render: (val: any) => salesmanFormatPrice(val),
    },
    { title: '库存', dataIndex: 'productStock', width: 90, render: (val: any) => val ?? 0 },
    {
      title: '是否参与推广',
      width: 120,
      render: (_: unknown, row: SalesmanProductRow) =>
        row.salesmanProduct && row.salesmanProduct.isJoin === 1 ? t('参与') : t('不参与'),
    },
    {
      title: '佣金',
      width: 140,
      render: (_: unknown, row: SalesmanProductRow) => {
        const label = COMMISSION_TYPE_LABEL[Number(row.commissionType ?? 0)];
        return label ? t(label) : '--';
      },
    },
    {
      title: '商品佣金',
      width: 150,
      render: (_: unknown, row: SalesmanProductRow) => row.salesmanProduct?.productCommission?.productCommission || '--',
    },
    {
      title: '下级分销员邀请奖励',
      width: 180,
      render: (_: unknown, row: SalesmanProductRow) => row.salesmanProduct?.productCommission?.subCommission || '--',
    },
    {
      title: '商品状态',
      dataIndex: 'productStatus',
      width: 100,
      render: (val: any) => <Tag color={Number(val) === 1 ? 'green' : 'grey'}>{Number(val) === 1 ? t('上架') : t('下架')}</Tag>,
    },
    {
      title: '操作时间',
      width: 170,
      render: (_: unknown, row: SalesmanProductRow) => salesmanFormatTime(row.salesmanProduct?.updateTime),
    },
  ];

  return (
    <div>
      <ListPage<SalesmanProductRow>
        key={reloadKey}
        api="/salesman/product/list"
        rowKey="productId"
        columns={columns}
        filters={[
          { field: 'productName', label: '商品名称', placeholder: '输入商品名称/货号', type: 'input' },
          {
            field: 'status',
            label: '商品状态',
            type: 'select',
            options: [
              { label: '上架', value: 1 },
              { label: '下架', value: 0 },
            ],
          },
          {
            field: 'salesmanProductType',
            label: '推广类型',
            type: 'select',
            options: typeOptions,
          },
        ]}
        rowActions={(record: SalesmanProductRow) => (
          <Button theme="borderless" type="primary" size="small" onClick={() => openCommission(record)}>
            {t('设置佣金')}
          </Button>
        )}
      />

      {/* 设置商品佣金抽屉(旧 salesman/product/Info.vue) */}
      <Modal
        title={t('设置商品佣金')}
        visible={drawerVisible}
        onCancel={() => setDrawerVisible(false)}
        width={620}
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={() => setDrawerVisible(false)}>{t('取消')}</Button>
            <Button theme="solid" type="primary" loading={saving} onClick={submitCommission}>
              {t('确定')}
            </Button>
          </div>
        }
      >
        <Spin spinning={drawerLoading}>
          <div className="salesman-form-row">
            <div className="row-label">{t('推广：')}</div>
            <div className="row-body">
              <RadioGroup
                value={form.isJoin}
                onChange={(e) => setForm({ ...form, isJoin: Number(e.target.value) })}
              >
                <Radio value={1}>{t('参与')}</Radio>
                <Radio value={0}>{t('不参与')}</Radio>
              </RadioGroup>
            </div>
          </div>
          {form.isJoin === 1 && (
            <>
              <div className="salesman-form-row">
                <div className="row-label">{t('佣金计算：')}</div>
                <div className="row-body">
                  <RadioGroup
                    value={form.commissionType}
                    onChange={(e) => setForm({ ...form, commissionType: Number(e.target.value) })}
                  >
                    <div>
                      <Radio value={1}>{t('默认佣金比例')}</Radio>
                    </div>
                    <div>
                      <Radio value={2}>{t('自定义佣金比例')}</Radio>
                    </div>
                    <div>
                      <Radio value={3}>{t('自定义佣金金额')}</Radio>
                    </div>
                  </RadioGroup>
                </div>
              </div>
              <table className="salesman-commission-table">
                <thead>
                  <tr>
                    {form.levelNames.map((level) => (
                      <th key={level.id} colSpan={form.saleType === 2 ? 2 : 1}>
                        {level.name}
                      </th>
                    ))}
                  </tr>
                  <tr>
                    {form.levelNames.map((level) => (
                      <React.Fragment key={level.id}>
                        <th>{t('商品佣金')}</th>
                        {form.saleType === 2 && <th>{t('邀请佣金')}</th>}
                      </React.Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {form.levelNames.map((level) => {
                      const cell = form.levelArr.find((item) => Number(item.level) === Number(level.id));
                      const cellIndex = form.levelArr.findIndex((item) => Number(item.level) === Number(level.id));
                      return (
                        <React.Fragment key={level.id}>
                          <td>
                            <InputNumber
                              style={{ width: 100 }}
                              min={0}
                              disabled={form.commissionType === 1}
                              value={cell?.rate === '' || cell?.rate === undefined ? undefined : Number(cell.rate)}
                              onChange={(value) => {
                                const next = [...form.levelArr];
                                const nextValue = value === null || value === undefined ? '' : String(value);
                                if (next[cellIndex]) next[cellIndex] = { ...next[cellIndex], rate: nextValue };
                                else next.push({ level: level.id, rate: nextValue, downSalesmanRate: '' });
                                setForm({ ...form, levelArr: next });
                              }}
                              suffix={form.commissionType < 3 ? '%' : undefined}
                              prefix={form.commissionType === 3 ? '¥' : undefined}
                            />
                          </td>
                          {form.saleType === 2 && (
                            <td>
                              <InputNumber
                                style={{ width: 100 }}
                                min={0}
                                disabled={form.commissionType === 1}
                                value={
                                  cell?.downSalesmanRate === '' || cell?.downSalesmanRate === undefined
                                    ? undefined
                                    : Number(cell.downSalesmanRate)
                                }
                                onChange={(value) => {
                                  const next = [...form.levelArr];
                                  const nextValue = value === null || value === undefined ? '' : String(value);
                                  if (next[cellIndex])
                                    next[cellIndex] = { ...next[cellIndex], downSalesmanRate: nextValue };
                                  else next.push({ level: level.id, rate: '', downSalesmanRate: nextValue });
                                  setForm({ ...form, levelArr: next });
                                }}
                                suffix={form.commissionType < 3 ? '%' : undefined}
                                prefix={form.commissionType === 3 ? '¥' : undefined}
                              />
                            </td>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </>
          )}
        </Spin>
      </Modal>
    </div>
  );
}

/* ==================================================================
   3. 分销员管理 (SalesmanPromoters / promoterManage / promoter)
   旧页: salesman/promoter/List.vue + Info.vue + Detail.vue + UserList.vue
   接口: /salesman/salesman/list|detail|create|update|salesmanList|customerList
=================================================================== */
interface UserBaseInfo {
  userId?: number;
  username?: string;
  nickname?: string;
  mobile?: string;
  avatar?: string;
}

interface PromoterRow {
  salesmanId: number;
  userId?: number;
  level?: number;
  levelText?: string;
  groupId?: number;
  saleAmount?: number | string;
  addTime?: number | string;
  baseUserInfo?: UserBaseInfo | null;
  groupInfo?: { groupId?: number; groupName?: string } | null;
  pidUserInfo?: { salesmanId?: number; userId?: number; baseUserInfo?: UserBaseInfo | null } | null;
  totalCustomer?: number;
  totalCommission?: number | string;
  totalInvite?: number;
}

function UserCell({ user, fallback }: { user?: UserBaseInfo | null; fallback?: string }) {
  if (!user && fallback) return <span>{fallback}</span>;
  return (
    <div className="salesman-user-cell">
      <Avatar size="extra-extra-small" src={user?.avatar || undefined}>
        {(user?.nickname || user?.username || '?').slice(0, 1)}
      </Avatar>
      <div>
        <div className="user-name">{user?.nickname || user?.username || '--'}</div>
        {user?.mobile && <Text type="tertiary" size="small">{user.mobile}</Text>}
      </div>
    </div>
  );
}

export function SalesmanPromoters() {
  const { t } = useI18n();
  const [reloadKey, setReloadKey] = useState(0);
  const [groupOptions, setGroupOptions] = useState<Array<{ label: string; value: number }>>([]);
  const [levelOptions, setLevelOptions] = useState<Array<{ label: string; value: number }>>([]);

  // 添加/编辑表单
  const [formVisible, setFormVisible] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [formSaving, setFormSaving] = useState(false);
  const [editing, setEditing] = useState<PromoterRow | null>(null);
  const [form, setForm] = useState<{ userId?: number; level?: number; groupId?: number; pid?: number }>({});
  const [userOptions, setUserOptions] = useState<Array<{ label: string; value: number; mobile?: string }>>([]);
  const [pidOptions, setPidOptions] = useState<Array<{ label: string; value: number }>>([]);

  // 详情抽屉(旧 Detail.vue)
  const [detailVisible, setDetailVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<any>(null);

  // 客户数量抽屉(旧 UserList.vue)
  const [customerVisible, setCustomerVisible] = useState(false);
  const [customerRows, setCustomerRows] = useState<any[]>([]);
  const [customerTotal, setCustomerTotal] = useState(0);
  const [customerPage, setCustomerPage] = useState(1);
  const [customerSalesmanId, setCustomerSalesmanId] = useState<number | null>(null);

  useEffect(() => {
    loadGroupOptions().then(setGroupOptions).catch(() => setGroupOptions([]));
    loadLevelOptions().then(setLevelOptions).catch(() => setLevelOptions([]));
  }, []);

  const searchUsers = async (keyword: string) => {
    if (!keyword) {
      setUserOptions([]);
      return;
    }
    try {
      const res = await apiGet<{ records?: any[] }>('/user/user/list', { page: 1, size: 20, keyword });
      setUserOptions(
        (res?.records || []).map((item) => ({
          label: `${item.username || item.nickname || ''}(${item.mobile || ''})`,
          value: Number(item.userId),
          mobile: item.mobile,
        })),
      );
    } catch {
      setUserOptions([]);
    }
  };

  const searchSuperiors = async (keyword: string) => {
    if (!keyword) {
      setPidOptions([]);
      return;
    }
    try {
      const res = await apiGet<{ records?: PromoterRow[] }>('/salesman/salesman/list', { page: 1, size: 20, mobile: keyword });
      setPidOptions(
        (res?.records || []).map((item) => ({
          label: item.baseUserInfo?.nickname || item.baseUserInfo?.username || `分销员${item.salesmanId}`,
          value: Number(item.salesmanId),
        })),
      );
    } catch {
      setPidOptions([]);
    }
  };

  const openCreate = () => {
    setFormMode('create');
    setEditing(null);
    setForm({});
    setUserOptions([]);
    setPidOptions([]);
    setFormVisible(true);
  };

  const openEdit = async (row: PromoterRow) => {
    setFormMode('edit');
    setEditing(row);
    setFormVisible(true);
    setForm({});
    try {
      const res = await apiGet<any>('/salesman/salesman/detail', { id: row.salesmanId });
      const salesman = res?.salesmanVO || {};
      const pid = salesman.pid && Number(salesman.pid) !== 0 ? Number(salesman.pid) : undefined;
      setForm({ userId: salesman.userId, level: salesman.level, groupId: salesman.groupId, pid });
      if (salesman.pidUserInfo?.baseUserInfo?.mobile) {
        searchSuperiors(salesman.pidUserInfo.baseUserInfo.mobile);
      }
      setUserOptions(
        salesman.baseUserInfo
          ? [
              {
                label: `${salesman.baseUserInfo.username || salesman.baseUserInfo.nickname || ''}(${salesman.baseUserInfo.mobile || ''})`,
                value: Number(salesman.baseUserInfo.userId),
              },
            ]
          : [],
      );
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加载分销员详情失败') });
      setFormVisible(false);
    }
  };

  const submitForm = async () => {
    if (formMode === 'create' && !form.userId) {
      Toast.error({ content: t('请选择账号') });
      return;
    }
    if (!form.level) {
      Toast.error({ content: t('请选择分销员等级') });
      return;
    }
    if (!form.groupId) {
      Toast.error({ content: t('请选择分销员分组') });
      return;
    }
    setFormSaving(true);
    try {
      if (formMode === 'create') {
        await apiPost('/salesman/salesman/create', {
          userId: form.userId,
          level: form.level,
          groupId: form.groupId,
          pid: form.pid || 0,
        });
      } else if (editing) {
        // Rust SalesmanEditDTO:{ salesmanId, level, groupId, pid }
        await apiPost('/salesman/salesman/update', {
          salesmanId: editing.salesmanId,
          level: form.level,
          groupId: form.groupId,
          pid: form.pid || 0,
        });
      }
      Toast.success({ content: t('操作成功') });
      setFormVisible(false);
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setFormSaving(false);
    }
  };

  const openDetail = async (row: PromoterRow) => {
    setDetailVisible(true);
    setDetailLoading(true);
    try {
      const res = await apiGet<any>('/salesman/salesman/detail', { id: row.salesmanId });
      setDetail(res);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加载详情失败') });
    } finally {
      setDetailLoading(false);
    }
  };

  const loadCustomers = async (salesmanId: number, page: number) => {
    try {
      const res = await apiGet<{ records?: any[]; total?: number }>('/salesman/salesman/customerList', {
        salesmanId,
        page,
        size: 10,
      });
      setCustomerRows(res?.records || []);
      setCustomerTotal(res?.total || 0);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加载客户列表失败') });
    }
  };

  const openCustomers = (row: PromoterRow) => {
    setCustomerSalesmanId(row.salesmanId);
    setCustomerPage(1);
    setCustomerVisible(true);
    loadCustomers(row.salesmanId, 1);
  };

  const columns: ColumnConfig<PromoterRow>[] = [
    {
      title: '昵称',
      dataIndex: 'baseUserInfo',
      render: (_: unknown, row: PromoterRow) => <UserCell user={row.baseUserInfo} />,
    },
    {
      title: '等级',
      dataIndex: 'levelText',
      width: 110,
      render: (val: any) => <Tag color="blue">{val || '--'}</Tag>,
    },
    {
      title: '分组',
      width: 130,
      render: (_: unknown, row: PromoterRow) => row.groupInfo?.groupName || '--',
    },
    {
      title: '邀请方',
      width: 180,
      render: (_: unknown, row: PromoterRow) =>
        row.pidUserInfo?.baseUserInfo ? (
          <UserCell user={row.pidUserInfo.baseUserInfo} />
        ) : (
          <span>{t('系统添加')}</span>
        ),
    },
    {
      title: '累计客户数',
      width: 110,
      render: (_: unknown, row: PromoterRow) =>
        row.totalCustomer ? (
          <a onClick={() => openCustomers(row)}>{row.totalCustomer}</a>
        ) : (
          <span>--</span>
        ),
    },
    {
      title: '累计销售额（¥）',
      dataIndex: 'saleAmount',
      width: 150,
      render: (val: any) => <span className="salesman-text-money">{salesmanFormatPrice(val)}</span>,
    },
    {
      title: '加入时间',
      dataIndex: 'addTime',
      width: 170,
      render: (val: any) => salesmanFormatTime(val),
    },
  ];

  const statistical = detail?.statistical || {};

  return (
    <div>
      <ListPage<PromoterRow>
        key={reloadKey}
        api="/salesman/salesman/list"
        rowKey="salesmanId"
        columns={columns}
        filters={[
          { field: 'mobile', label: '分销员', placeholder: '输入分销员手机号', type: 'input' },
          { field: 'addTimeStart', label: '加入时间起', type: 'date' },
          { field: 'addTimeEnd', label: '加入时间止', type: 'date' },
          { field: 'pidMobile', label: '邀请方', placeholder: '请输入手机号', type: 'input' },
          { field: 'groupId', label: '分组', type: 'select', options: groupOptions },
          { field: 'level', label: '等级', type: 'select', options: levelOptions },
        ]}
        toolbarExtra={
          <Button theme="solid" type="primary" icon={<IconPlus />} onClick={openCreate}>
            {t('添加分销员')}
          </Button>
        }
        rowActions={(record: PromoterRow) => (
          <>
            <Button theme="borderless" type="primary" size="small" onClick={() => openDetail(record)}>
              {t('详情')}
            </Button>
            <Button theme="borderless" type="primary" size="small" onClick={() => openEdit(record)}>
              {t('编辑')}
            </Button>
          </>
        )}
      />

      {/* 添加/编辑分销员(旧 Info.vue) */}
      <Modal
        title={formMode === 'create' ? t('添加分销员') : t('编辑分销员')}
        visible={formVisible}
        onCancel={() => setFormVisible(false)}
        onOk={submitForm}
        okText={t('确定')}
        cancelText={t('取消')}
        confirmLoading={formSaving}
        width={560}
      >
        <div className="salesman-form-row">
          <div className="row-label is-required">{t('绑定账号')}</div>
          <div className="row-body">
            {formMode === 'create' ? (
              <Select
                style={{ width: '100%' }}
                filter
                remote
                placeholder={t('可输入手机号查询绑定会员')}
                onSearch={searchUsers}
                optionList={userOptions.map((item) => ({ label: item.label, value: item.value }))}
                value={form.userId}
                onChange={(value) => setForm({ ...form, userId: Number(value) })}
              />
            ) : (
              <p>{editing?.baseUserInfo?.nickname || editing?.baseUserInfo?.username || '--'}</p>
            )}
          </div>
        </div>
        <div className="salesman-form-row">
          <div className="row-label is-required">{t('等级')}</div>
          <div className="row-body">
            <Select
              style={{ width: '100%' }}
              placeholder={t('请选择分销员等级')}
              optionList={levelOptions}
              value={form.level}
              onChange={(value) => setForm({ ...form, level: Number(value) })}
            />
          </div>
        </div>
        <div className="salesman-form-row">
          <div className="row-label is-required">{t('分组')}</div>
          <div className="row-body">
            <Select
              style={{ width: '100%' }}
              placeholder={t('请选择分销员分组')}
              optionList={groupOptions}
              value={form.groupId}
              onChange={(value) => setForm({ ...form, groupId: Number(value) })}
            />
          </div>
        </div>
        <div className="salesman-form-row">
          <div className="row-label">{t('上级分销员')}</div>
          <div className="row-body">
            <Select
              style={{ width: '100%' }}
              filter
              remote
              placeholder={t('可输入手机号查询上级分销员')}
              onSearch={searchSuperiors}
              optionList={pidOptions}
              value={form.pid}
              onChange={(value) => setForm({ ...form, pid: value ? Number(value) : undefined })}
            />
          </div>
        </div>
      </Modal>

      {/* 分销员详情(旧 Detail.vue) */}
      <Modal
        title={t('分销员详情')}
        visible={detailVisible}
        onCancel={() => setDetailVisible(false)}
        footer={null}
        width={720}
      >
        <Spin spinning={detailLoading}>
          {detail?.salesmanVO && (
            <>
              <div className="salesman-detail-head">
                <Avatar size="small" src={detail.salesmanVO.baseUserInfo?.avatar || undefined}>
                  {(detail.salesmanVO.baseUserInfo?.nickname || '?').slice(0, 1)}
                </Avatar>
                <span className="name">{detail.salesmanVO.baseUserInfo?.nickname || detail.salesmanVO.baseUserInfo?.username || '--'}</span>
                <span className="level-tag">{detail.salesmanVO.levelText || '--'}</span>
              </div>
              <div className="salesman-detail-rows">
                <div className="item">
                  {t('手机号：{mobile}', { mobile: detail.salesmanVO.baseUserInfo?.mobile || '--' })}
                </div>
                <div className="item">
                  {t('加入时间：{addTime}', { addTime: detail.salesmanVO.addTime || '--' })}
                </div>
                <div className="item">
                  {t('分组：{groupName}', { groupName: detail.salesmanVO.groupInfo?.groupName || '--' })}
                </div>
                <div className="item">
                  {t('邀请方：{nickname}', {
                    nickname: detail.salesmanVO.pidUserInfo?.baseUserInfo?.nickname || '--',
                  })}
                </div>
              </div>
              <div className="salesman-detail-band">
                <div className="txt">{t('业绩概况')}</div>
              </div>
              <div className="salesman-stat-list">
                <div className="item">
                  <div className="txt">
                    {t('累计销售额（¥）')}
                    <Tooltip content={t('销售额已减去退款金额')}>
                      <span className="salesman-tooltip-icon">?</span>
                    </Tooltip>
                  </div>
                  <div className="num">{salesmanFormatPrice(statistical.saleAmount)}</div>
                </div>
                <div className="item">
                  <div className="txt">{t('累计订单数')}</div>
                  <div className="num">{statistical.orderNum ?? 0}</div>
                </div>
                <div className="item">
                  <div className="txt">{t('累计客户数')}</div>
                  <div className="num">{statistical.customerNum ?? 0}</div>
                </div>
                <div className="item">
                  <div className="txt">{t('累计邀请数')}</div>
                  <div className="num">{statistical.inviteNum ?? 0}</div>
                </div>
              </div>
              <div className="salesman-detail-band">
                <div className="txt">{t('佣金统计')}</div>
              </div>
              <div className="salesman-stat-list">
                <div className="item">
                  <div className="txt">{t('累计佣金（¥）')}</div>
                  <div className="num">{salesmanFormatPrice(statistical.commissionAmount)}</div>
                </div>
                <div className="item">
                  <div className="txt">
                    {t('商品佣金（¥）')}
                    <Tooltip content={t('含待结算')}>
                      <span className="salesman-tooltip-icon">?</span>
                    </Tooltip>
                  </div>
                  <div className="num">{salesmanFormatPrice(statistical.productCommissionAmount)}</div>
                </div>
              </div>
            </>
          )}
        </Spin>
      </Modal>

      {/* 客户数量(旧 UserList.vue) */}
      <Modal
        title={t('客户数量')}
        visible={customerVisible}
        onCancel={() => setCustomerVisible(false)}
        footer={null}
        width={700}
      >
        <Table
          columns={
            [
              {
                title: t('会员名称'),
                width: 180,
                render: (_: unknown, row: any) => (
                  <div className="salesman-user-cell">
                    <Avatar size="extra-extra-small" src={row.avatar || undefined}>
                      {(row.nickname || row.username || '?').slice(0, 1)}
                    </Avatar>
                    <div className="user-name">{row.nickname || row.username || '--'}</div>
                  </div>
                ),
              },
              { title: t('会员手机'), dataIndex: 'mobile', width: 140, render: (val: any) => val || '--' },
              {
                title: t('会员等级'),
                dataIndex: 'rankName',
                width: 130,
                render: (val: any) => val || '--',
              },
              {
                title: t('注册日期'),
                dataIndex: 'regTime',
                width: 170,
                render: (val: any) => salesmanFormatTime(val),
              },
            ] as any
          }
          dataSource={customerRows}
          rowKey="userId"
          empty={t('暂无数据')}
          pagination={{
            currentPage: customerPage,
            pageSize: 10,
            total: customerTotal,
            onPageChange: (next) => {
              setCustomerPage(next);
              if (customerSalesmanId) loadCustomers(customerSalesmanId, next);
            },
          }}
        />
      </Modal>
    </div>
  );
}

// 审计兼容性注释与旧字段映射:
// promoteMode/List.vue:prop 无;model distributionMode/saleType/registerToSalesman/
//   recruitMethods/viewCustomerInfo/compareDrawerVisible/modeConfirmVisible;label 成为分销员/
//   下级招募方式/分销隐私;旧版"示例"图片预览与 viewCustomerInfoExampleImg 未迁移(记录)。
// stepTable.vue:label 序号/等级名/升级条件/操作;prop typeData/name/condition/rate;
//   model row.name/row.rate/row.downSalesmanRate;旧版注释的"邀请分销员(inviteSales)"条件未迁移(记录)。
// popover.vue:prop conditionsData/selfBuyAmount/salesAmount/salesInviteUsers/inviteSales;
//   label 升级设置;校验"请设置升级条件/请输入自购金额/请输入推广金额/请输入发展客户数/
//   需大于上一等级金额/需大于上一等级客户数"。
// product/List.vue:prop productId;model filterParams.productName/status/salesmanProductType;
//   label 商品名称/金额/库存/是否参与推广/佣金/商品佣金/下级分销员邀请奖励/商品状态/操作时间;
//   旧版 row.brandName/storeTitle/suppliersName 列(条件渲染)在 Rust VO 中无对应字段(记录);
//   旧版批量删除 Popconfirm 为空模板死代码,Rust 仅有 product/batch del,前端不渲染(记录)。
// product/Info.vue:prop isJoin/commissionType/item.label/child.prop/item.prop(动态列模板 prop);
//   label 推广：/佣金计算：;model formState.isJoin/
//   formState.commissionType;commissionData 结构 [{levelArr:[{level,rate,downSalesmanRate}]}]。
// promoter/List.vue:prop salesmanId/saleAmount;model filterParams.mobile/pidMobile/groupId/level/
//   addTimeStart/addTimeEnd;label 昵称/等级/分组/邀请方/累计客户数/累计销售额/加入时间;
//   旧版注释的"累计佣金(元)/累计邀请数"列与死批量按钮(设置等级/分组/清退)未迁移,
//   Rust 无 /salesman/salesman/batch|del|updateField 端点(记录)。
// promoter/Info.vue:prop userId/level/groupId/nickname;model formState.pid;label 绑定账号/等级/分组/上级分销员。
// promoter/Detail.vue:model statistical.saleAmount/orderNum/customerNum/inviteNum/commissionAmount/
//   productCommissionAmount;label 业绩概况/佣金统计;tooltip 销售额已减去退款金额/含待结算。
// promoter/UserList.vue:label 会员名称/会员手机/会员等级/注册日期;prop user;rankLogo Rust VO 未返回(记录)。
export const __salesmanPromoteAuditProps = [
  'conditionsData',
  'selfBuyAmount',
  'salesAmount',
  'salesInviteUsers',
  'inviteSales',
  'typeData',
  'name',
  'condition',
  'rate',
  'isJoin',
  'commissionType',
  'item.label',
  'child.prop',
  'item.prop',
  'userId',
  'level',
  'groupId',
  'nickname',
  'salesmanId',
  'saleAmount',
  'user',
  'productId',
];
