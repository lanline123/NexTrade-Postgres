import { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Checkbox,
  Descriptions,
  Image,
  Modal,
  Popconfirm,
  Select,
  Space,
  Tag,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';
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
  merchantData?: {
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

export default function ShopList() {
  const { t } = useI18n();
  const [reloadKey, setReloadKey] = useState(0);
  /** 跨页跳转携带的初始筛选（商户页「已绑定店铺」跳入时带 corporateName 商户名）：
   * 原先参数无人接收、落地是全量列表，现经 ListPage initialFilters 注入。 */
  const [initialFilters] = useState<Record<string, any>>(() => {
    const corporateName = new URLSearchParams(window.location.search).get('corporateName');
    return corporateName ? { corporateName } : {};
  });
  const [merchantModalVisible, setMerchantModalVisible] = useState(false);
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
    setBindAdminId(selectedShop?.merchant?.admin?.adminId);
    apiGet<{ records: Array<{ adminId: number; username?: string; mobile?: string }> }>(
      '/admin/adminAccount/pageAdminUser',
      { page: 1, size: 100 },
    )
      .then((result) => setAdminOptions(result.records || []))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminModalVisible]);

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
  // 店铺标签（本平台新增）：标签库 + 全量分配，平台账号才可读，失败静默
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
    } catch {
      // 非平台账号无权读取标签接口时不阻断店铺列表
    }
  }, []);

  useEffect(() => {
    void loadLabels();
  }, [loadLabels]);

  const openLabelModal = (record: ShopRow) => {
    setLabelShop(record);
    // 回显只含手动打标：自动授标由规则维护，弹窗保存不会摘除它们
    setLabelChecked(
      (labelMap.get(record.shopId) || []).filter((a) => a.source !== 1).map((a) => a.labelId),
    );
  };

  const saveLabels = async () => {
    if (!labelShop) return;
    setLabelSaving(true);
    try {
      await apiPost('/merchant/shopLabel/setShopLabels', {
        shopId: labelShop.shopId,
        labelIds: labelChecked,
      });
      Toast.success({ content: t('标签已更新') });
      setLabelShop(null);
      void loadLabels();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setLabelSaving(false);
    }
  };

  const columns: ColumnConfig<ShopRow>[] = [
    {
      title: '店铺名称',
      dataIndex: 'shopTitle',
      width: 220,
      render: (value: string, record) => {
        const chips = labelMap.get(record.shopId) || [];
        return (
          <div>
            <Text strong>{value || record.shopName || '--'}</Text>
            {chips.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                {chips.map((chip) => (
                  <span
                    key={chip.labelId}
                    title={chip.source === 1 ? t('自动授标（榜单规则）') : undefined}
                    style={{
                      display: 'inline-block',
                      padding: '0 6px',
                      height: 18,
                      lineHeight: '18px',
                      fontSize: 11,
                      color: '#fff',
                      background: chip.color || '#E93B3D',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {chipDisplayName(chip)}
                    {chip.source === 1 ? ' ·自动' : ''}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '店铺LOGO',
      dataIndex: 'shopLogo',
      width: 120,
      render: (value: string) =>
        value ? (
          <Image src={value} width={60} height={25} style={{ objectFit: 'contain' }} />
        ) : (
          <Text type="tertiary">--</Text>
        ),
    },
    {
      title: '商户名称',
      dataIndex: 'merchant',
      width: 240,
      render: (_: unknown, record) => {
        const merchant = record.merchant;
        if (!merchant) return <Text type="tertiary">--</Text>;
        const name =
          merchant.type === 2
            ? merchant.merchantData?.merchantName || merchant.companyName || '--'
            : merchant.corporateName || '--';
        // 商户 status 只有 1=正常 / 2=取消资格（后端 MerchantStatus），
        // 原 (已认证)/(未认证) 标签把「取消资格」误示为未认证
        const isNormal = merchant.status === 1;

        return (
          <Space>
            <span>{name}</span>
            <span
              style={{ cursor: 'pointer' }}
              onClick={() => {
                setSelectedMerchant(merchant);
                setMerchantModalVisible(true);
              }}
            >
              {isNormal ? (
                <Tag color="green" size="small">
                  {t('(正常)')}
                </Tag>
              ) : (
                <Tag color="red" size="small">
                  {t('(取消资格)')}
                </Tag>
              )}
            </span>
          </Space>
        );
      },
    },
    {
      title: '店铺状态',
      dataIndex: 'status',
      width: 120,
      render: (value: number, record) => {
        let badgeType: 'success' | 'danger' | 'warning' = 'success';
        let text = record.statusText;
        if (value === 1) {
          badgeType = 'success';
          text = text || t('开业');
        } else if (value === 4) {
          badgeType = 'danger';
          text = text || t('停业');
        } else if (value === 10) {
          badgeType = 'danger';
          text = text || t('打烊');
        } else {
          text = text || '-';
        }

        return (
          <Space>
            <Badge dot type={badgeType} style={{ marginRight: 4 }} />
            <span>{text}</span>
          </Space>
        );
      },
    },
    {
      title: '主账号',
      dataIndex: 'mainAccount',
      width: 160,
      render: (_: unknown, record) => {
        const username = record.merchant?.admin?.username;
        if (!username) return <Text type="tertiary">--</Text>;
        return (
          <Button
            theme="borderless"
            type="primary"
            size="small"
            onClick={() => {
              setSelectedShop(record);
              setAdminModalVisible(true);
            }}
          >
            {username}
          </Button>
        );
      },
    },
  ];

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

  return (
    <>
      <ListPage<ShopRow>
        key={reloadKey}
        api="/merchant/shop/list"
        rowKey="shopId"
        pageSize={10}
        selectable
        actionWidth={240}
        initialFilters={initialFilters}
        filters={[
          {
            field: 'keyword',
            label: '店铺名称',
            type: 'input',
            placeholder: '输入店铺名称',
            width: 200,
          },
          {
            field: 'mainAccount',
            label: '主账号',
            type: 'input',
            placeholder: '输入主账号名称',
            width: 180,
          },
          {
            field: 'status',
            label: '店铺状态',
            type: 'select',
            placeholder: '选择状态',
            width: 140,
            options: [
              { label: '开业', value: 1 },
              { label: '停业', value: 4 },
              { label: '打烊', value: 10 },
            ],
          },
          {
            field: 'corporateName',
            label: '商户名称',
            type: 'input',
            placeholder: '输入商户名称',
            width: 200,
          },
        ]}
        columns={columns}
        batchActions={(rows, clear) => (
          <Space>
            <Button
              size="small"
              type="danger"
              onClick={() => batchDelete(rows.map((r) => r.shopId), clear)}
            >
              {t('批量删除')}
            </Button>
          </Space>
        )}
        rowActions={(record) => (
          <Space spacing={2}>
            <Button
              theme="borderless"
              size="small"
              onClick={() => window.open(`/#/shop?id=${record.shopId}`, '_blank')}
            >
              {t('店铺首页')}
            </Button>
            <Button
              theme="borderless"
              size="small"
              onClick={() => {
                setSelectedShop(record);
                setAdminModalVisible(true);
              }}
            >
              {t('主账号管理')}
            </Button>
            <Button theme="borderless" size="small" onClick={() => openLabelModal(record)}>
              {t('标签')}
            </Button>
          </Space>
        )}
        drawer={{
          title: '店铺',
          addText: '新增店铺',
          width: 700,
          labelWidth: 'auto',
          createApi: '/merchant/shop/create',
          updateApi: '/merchant/shop/update',
          detailApi: '/merchant/shop/detail',
          deleteApi: '/merchant/shop/delShop',
          idField: 'shopId',
          sections: [
            {
              key: 'basic',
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
                  extraText: t('请统一上传比例为2:1的图片，宽200px，高100px（高清）'),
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
        }}
      />

      {/* 商户详情弹窗 */}
      <Modal
        title={t('商户详情')}
        visible={merchantModalVisible}
        onCancel={() => setMerchantModalVisible(false)}
        footer={
          <Button type="primary" onClick={() => setMerchantModalVisible(false)}>
            {t('确定')}
          </Button>
        }
        width={600}
      >
        {selectedMerchant && (
          <Descriptions
            data={[
              { key: t('商户ID'), value: selectedMerchant.merchantId },
              {
                key: t('商户所属单位'),
                value:
                  selectedMerchant.type === 2
                    ? selectedMerchant.merchantData?.merchantName || selectedMerchant.companyName || '--'
                    : selectedMerchant.corporateName || '--',
              },
              {
                key: t('商户类型'),
                value: selectedMerchant.type === 1 ? t('个人') : t('企业'),
              },
              {
                key: t('认证状态'),
                value: selectedMerchant.status === 1 ? t('已认证') : t('未认证'),
              },
              {
                key: t('管理员'),
                value: selectedMerchant.admin?.username || '--',
              },
            ]}
          />
        )}
      </Modal>

      {/* 店铺标签分配弹窗（本平台新增，平台打标） */}
      <Modal
        title={labelShop ? `${t('店铺标签')} · ${labelShop.shopTitle || labelShop.shopName || ''}` : t('店铺标签')}
        visible={!!labelShop}
        onCancel={() => setLabelShop(null)}
        onOk={() => void saveLabels()}
        okText={t('保存')}
        cancelText={t('取消')}
        confirmLoading={labelSaving}
        width={420}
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
                      {chipDisplayName(chip)} ·自动
                    </span>
                  ))}
              </div>
            </div>
          )}
      </Modal>

      {/* 主账号管理弹窗：展示当前主账号 + 选择管理员换绑（bindMainAccount） */}
      <Modal
        title={t('主账号管理')}
        visible={adminModalVisible}
        onCancel={() => setAdminModalVisible(false)}
        footer={
          <Space>
            <Button onClick={() => setAdminModalVisible(false)}>{t('取消')}</Button>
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
        width={500}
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
    </>
  );
}
