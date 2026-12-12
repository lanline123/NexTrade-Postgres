import React, { useEffect, useMemo, useState } from 'react';
import {
  Button,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  RadioGroup,
  Select,
  SideSheet,
  Space,
  Table,
  Tag,
  TextArea,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { IconPlus, IconSearch } from '@douyinfe/semi-icons';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';
import { apiDownload, apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';

const { Text } = Typography;

/* ==================================================================
   供应链公共工具（对齐原版 views/supplyChain/shared + api/supplyChain 契约）
   说明：本模块金额在 live 接口层均为十进制「元」（createPurchaseOrder /
   savePurchaseReceipt / savePurchaseReturn 均按元提交，列表同样返回元），
   前端汇总计算用「分」(整数) 避免浮点误差，提交时转回元。
================================================================== */
const MONEY_PATTERN = /^\d+(?:\.\d{1,2})?$/;

function errMsg(error: unknown, t?: (key: string) => string): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return t ? t('操作失败') : '操作失败';
}

function currentShopId(): string {
  return localStorage.getItem('shopId') || '';
}

function isPlatformAdmin(): boolean {
  return (localStorage.getItem('adminType') || 'admin') === 'admin';
}

/** 供应商账号（双模式供应商端三面复用采购页；后端强制本家作用域，
 *  前端隐藏买方动作：新建/编辑/提交/删除/入库/完结）。 */
function isVendorAccount(): boolean {
  return ['vendor', 'suppliers', 'supplier'].includes(localStorage.getItem('adminType') || '');
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function toYMD(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function toYMDHM(date: Date): string {
  return `${toYMD(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function toUnixSeconds(value?: string | number | null): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'number') return value > 10000000000 ? Math.floor(value / 1000) : Math.floor(value);
  const ms = new Date(value).getTime();
  if (!Number.isFinite(ms)) return undefined;
  return Math.floor(ms / 1000);
}

function formatUnix(value: unknown, withTime = true): string {
  if (value === undefined || value === null || value === '') return '--';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.replace('T', ' ').slice(0, withTime ? 16 : 10);
  }
  const ts = Number(value);
  if (!Number.isFinite(ts) || ts <= 0) return String(value);
  const date = new Date(ts < 100000000000 ? ts * 1000 : ts);
  return withTime ? toYMDHM(date) : toYMD(date);
}

/** 十进制元 -> 整数分（对齐原版 money.ts parseMoneyToMinorUnits 的校验规则），非法返回 null */
function parseMoneyToMinorUnits(value: string | number): number | null {
  const text = String(value ?? '').trim();
  if (!MONEY_PATTERN.test(text)) return null;
  const [integer, decimal = ''] = text.split('.');
  return Number(integer) * 100 + Number((decimal || '').padEnd(2, '0').slice(0, 2));
}

function centsToYuanText(cents: number): string {
  return (cents / 100).toFixed(2);
}

function fmtYuan(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(2) : '0.00';
}

function todayStart(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function orderIdOf(row: { orderId?: number; id?: number }): number {
  return Number(row.orderId ?? row.id ?? 0);
}

function ProductPic({ src, size = 40 }: { src?: string; size?: number }) {
  if (!src) return null;
  return (
    <img
      src={src}
      alt=""
      style={{ width: size, height: size, borderRadius: 4, objectFit: 'cover', flexShrink: 0 }}
    />
  );
}

function ProductCell({ pic, name, sku }: { pic?: string; name?: string; sku?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <ProductPic src={pic} />
      <div style={{ minWidth: 0 }}>
        <div>{name || '-'}</div>
        {sku ? <Text type="tertiary" size="small">{sku}</Text> : null}
      </div>
    </div>
  );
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

const summaryStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  padding: '12px 0',
  color: 'var(--semi-color-text-1)',
};

/* ---------------- 共享数据加载 ---------------- */
interface ShopOptionItem {
  shopId: number;
  shopTitle?: string;
  shopName?: string;
}

interface SupplierOptionItem {
  vendorId: number;
  vendorName: string;
}

interface LogisticsOptionItem {
  logisticsId: number;
  logisticsName: string;
}

async function fetchShopOptions(): Promise<ShopOptionItem[]> {
  const res = await apiGet<any>('/merchant/shop/list', {
    shopType: 1,
    page: 1,
    size: 100,
    includeSelfOperated: 1,
  });
  return (Array.isArray(res) ? res : res.records || []) as ShopOptionItem[];
}

async function fetchSupplierOptions(shopId: string | number): Promise<SupplierOptionItem[]> {
  const res = await apiGet<any>('/supplyChain/supplier/list', { shopId, status: 1, dual: 1, page: 1, size: 100 });
  return (res.records || [])
    .filter((item: any) => item.vendorId !== undefined && item.vendorId !== null)
    .map((item: any) => ({
      vendorId: Number(item.vendorId),
      vendorName: item.vendorName || `供应商${item.vendorId}`,
    }));
}

async function fetchLogisticsOptions(): Promise<LogisticsOptionItem[]> {
  const res = await apiGet<any>('/setting/logisticsCompany/list', { page: 1, size: 100 });
  const list = Array.isArray(res) ? res : res.records || [];
  return list.map((item: any) => ({
    logisticsId: Number(item.logisticsId ?? item.id ?? 0),
    logisticsName: item.logisticsName || item.name || '',
  }));
}

function shopLabel(shop?: ShopOptionItem): string {
  if (!shop) return '';
  return shop.shopTitle || shop.shopName || `店铺${shop.shopId}`;
}

/* ==================================================================
   供应商商品选择弹窗（原版 purchaseOrder/SelectProduct.vue）
   GET supplyChain/supplierProduct/selection
================================================================== */
export interface ProductSelectorLine {
  vendorProductSkuId: string;
  skuId: string;
  productId: string;
  productName: string;
  skuName: string;
  categoryName: string;
  picThumb: string;
  supplierStock: number | string;
  minPurchaseQty: string;
  purchasePrice: string;
  quantity: string;
}

function ProductSelectorModal({
  visible,
  shopId,
  vendorId,
  selectedIds,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  shopId: string;
  vendorId: string;
  selectedIds: string[];
  onConfirm: (lines: ProductSelectorLine[]) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [records, setRecords] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState<Map<string, any>>(new Map());
  const pageSize = 10;

  useEffect(() => {
    if (!visible) return;
    setKeyword('');
    setAppliedKeyword('');
    setPage(1);
    setPending(new Map());
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const vendor = Number(vendorId);
    if (!Number.isSafeInteger(vendor) || vendor <= 0) {
      setRecords([]);
      setTotal(0);
      return;
    }
    let alive = true;
    setLoading(true);
    apiGet<any>('/supplyChain/supplierProduct/selection', {
      shopId: shopId || undefined,
      vendorId: vendor,
      status: 1,
      keyword: appliedKeyword || undefined,
      page,
      size: pageSize,
    })
      .then((res) => {
        if (!alive) return;
        setRecords(
          (res.records || []).map((row: any, index: number) => ({
            ...row,
            key: String(row.vendorProductSkuId ?? index),
          })),
        );
        setTotal(Number(res.total || 0));
      })
      .catch((error) => alive && Toast.error({ content: errMsg(error, t) }))
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [visible, vendorId, shopId, appliedKeyword, page]);

  const pageKeys = records.map((row) => String(row.vendorProductSkuId ?? row.key));
  const selectedKeysOnPage = pageKeys.filter((key) => pending.has(key));

  const rowSelection: any = {
    selectedRowKeys: selectedKeysOnPage,
    onChange: (keys: Array<string | number>) => {
      setPending((prev) => {
        const next = new Map(prev);
        pageKeys.forEach((key) => next.delete(key));
        records.forEach((row) => {
          const key = String(row.vendorProductSkuId ?? row.key);
          if (keys.map(String).includes(key)) next.set(key, row);
        });
        return next;
      });
    },
    getCheckboxProps: (record: any) => ({
      disabled:
        selectedIds.includes(String(record.vendorProductSkuId)) ||
        // 双模式资格：入驻供应商已开进货时，商品/规格任一未开进货
        // 即不可选（与后端建单校验同口径，不再选完才被拒）。
        (Number(record.vendorSourceType) === 1 &&
          Number(record.vendorPurchaseEnabled) === 1 &&
          (Number(record.purchaseEnabled) !== 1 || Number(record.skuPurchaseEnabled) !== 1)),
    }),
  };

  const columns = [
    {
      title: t('商品信息'),
      dataIndex: 'productName',
      render: (_: any, row: any) => (
        <ProductCell pic={row.picThumb} name={row.productName} sku={row.skuName} />
      ),
    },
    {
      title: t('商品分类'),
      dataIndex: 'categoryName',
      width: 130,
      render: (val: any) => val || '-',
    },
    {
      title: t('供应商库存'),
      dataIndex: 'supplierStock',
      width: 110,
      render: (val: any) => val ?? '-',
    },
    {
      title: t('销售价(元)'),
      dataIndex: 'supplyPrice',
      width: 110,
      render: (val: any) => fmtYuan(val),
    },
    {
      title: t('进货价(元)'),
      dataIndex: 'purchasePrice',
      width: 110,
      render: (val: any, row: any) =>
        Number(row.vendorSourceType) === 1 && Number(row.vendorPurchaseEnabled) === 1
          ? fmtYuan(val)
          : '--',
    },
    {
      title: t('进货状态'),
      width: 110,
      render: (_: any, row: any) => {
        const dual =
          Number(row.vendorSourceType) === 1 && Number(row.vendorPurchaseEnabled) === 1;
        if (!dual) return <Tag color="grey">{t('供货')}</Tag>;
        return Number(row.purchaseEnabled) === 1 && Number(row.skuPurchaseEnabled) === 1 ? (
          <Tag color="green">{t('可进货')}</Tag>
        ) : (
          <Tag color="orange">{t('未开启进货')}</Tag>
        );
      },
    },
    {
      title: '',
      width: 70,
      render: (_: any, row: any) =>
        selectedIds.includes(String(row.vendorProductSkuId)) ? (
          <Text type="tertiary" size="small">{t('已添加')}</Text>
        ) : null,
    },
  ];

  const confirmSelection = () => {
    const lines: ProductSelectorLine[] = [...pending.values()].map((row: any) => ({
      vendorProductSkuId: String(row.vendorProductSkuId),
      skuId: String(row.skuId ?? 0),
      productId: String(row.productId ?? ''),
      productName: row.productName || '',
      skuName: row.skuName || '',
      categoryName: row.categoryName || '',
      picThumb: row.picThumb || '',
      supplierStock: row.supplierStock ?? '-',
      minPurchaseQty: String(row.minPurchaseQty || 1),
      // 双模式商品按进货价初始化（后端建单亦以服务端进货价为准）
      purchasePrice: String(row.purchaseEnabled === 1 ? (row.purchasePrice ?? row.supplyPrice ?? 0) : (row.supplyPrice ?? 0)),
      quantity: String(row.minPurchaseQty || 1),
    }));
    onConfirm(lines);
  };

  return (
    <Modal
      title={t('添加商品')}
      visible={visible}
      onCancel={onCancel}
      width={860}
      footer={
        <Space>
          <Button onClick={onCancel}>{t('取消')}</Button>
          <Button theme="solid" type="primary" disabled={pending.size === 0} onClick={confirmSelection}>
            {t('确认')}
          </Button>
        </Space>
      }
    >
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <Input
          placeholder={t('请输入商品名称')}
          value={keyword}
          showClear
          onChange={(val) => setKeyword(val)}
          style={{ width: 240 }}
          onEnterPress={() => {
            setPage(1);
            setAppliedKeyword(keyword.trim());
          }}
        />
        <Button
          type="primary"
          icon={<IconSearch />}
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
        columns={columns as any}
        rowSelection={rowSelection}
        pagination={{
          currentPage: page,
          pageSize,
          total,
          onChange: (next: number) => setPage(next),
        }}
      />
    </Modal>
  );
}

/* ==================================================================
   1. 采购订单管理 (PurchaseOrders / purchaseOrderManage)
   列表字段与单据状态对齐原版 purchaseOrder/List.vue：
   1 待入库, 2 部分入库, 3 已完成, 4 已关闭；0 草稿、5 已发货为我方新增（原版无草稿、无发货状态）
================================================================== */
interface PurchaseOrderItem {
  id?: number;
  orderId?: number;
  orderSn: string;
  trackingNo?: string;
  status: number;
  totalAmount: number | string;
  totalQuantity: number;
  vendorName?: string;
  supplierName?: string;
  shopName?: string;
  shopId?: number;
  createByName?: string;
  createTime?: string;
  remark?: string;
}

interface InboundLine {
  key: string;
  orderItemId: string;
  vendorProductSkuId: string;
  productName: string;
  skuName: string;
  categoryName: string;
  picThumb: string;
  orderedQuantity: number;
  receivedQuantity: number;
  remainingQuantity: number;
  actualQuantity: string;
  purchasePrice: string;
}

/* ---------------- 新建采购单抽屉（原版 purchaseOrder/Info.vue） ---------------- */
function PurchaseOrderCreateDrawer({
  visible,
  onClose,
  onSaved,
  editOrder,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  // 我方新增：传入草稿单时进入编辑模式（回填详情，保存草稿/提交走 update）
  editOrder?: PurchaseOrderItem | null;
}) {
  const { t } = useI18n();
  const platform = isPlatformAdmin();
  const [saving, setSaving] = useState(false);
  const [shopOptions, setShopOptions] = useState<ShopOptionItem[]>([]);
  const [supplierOptions, setSupplierOptions] = useState<SupplierOptionItem[]>([]);
  const [logisticsOptions, setLogisticsOptions] = useState<LogisticsOptionItem[]>([]);
  const [shopId, setShopId] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [expectedAt, setExpectedAt] = useState('');
  const [shippingMethod, setShippingMethod] = useState(1); // 1 物流发货 2 无需物流
  const [logisticsId, setLogisticsId] = useState('');
  const [trackingNo, setTrackingNo] = useState('');
  const [remark, setRemark] = useState('');
  const [lines, setLines] = useState<ProductSelectorLine[]>([]);
  const [selectorOpen, setSelectorOpen] = useState(false);

  useEffect(() => {
    if (!visible) return;
    (async () => {
      try {
        const [shops, logistics] = await Promise.all([fetchShopOptions(), fetchLogisticsOptions()]);
        setShopOptions(shops);
        setLogisticsOptions(logistics.filter((item) => item.logisticsId > 0 && item.logisticsName));
      } catch (error) {
        Toast.error({ content: errMsg(error, t) });
      }
      if (editOrder) {
        // 草稿编辑：拉详情回填（后端返回驼峰字段，蛇形兜底）
        try {
          const detail: any = await apiGet<any>('/supplyChain/purchaseOrder/detail', {
            id: orderIdOf(editOrder),
          });
          const shopValue = String(
            detail?.shopId ?? detail?.shop_id ?? editOrder.shopId ?? (platform ? '' : currentShopId()),
          );
          setShopId(shopValue === '0' ? '' : shopValue);
          const vendorValue = detail?.vendorId ?? detail?.vendor_id;
          setVendorId(vendorValue ? String(vendorValue) : '');
          const exp = detail?.expectedDeliveryDate ?? detail?.expected_delivery_date;
          if (typeof exp === 'string' && /^\d{4}-\d{2}-\d{2}/.test(exp)) {
            setExpectedAt(exp.slice(0, 10));
          } else if (Number(exp) > 0) {
            setExpectedAt(formatUnix(exp, false));
          } else {
            setExpectedAt('');
          }
          setShippingMethod(Number(detail?.shippingMethod ?? detail?.shipping_method ?? 1) === 2 ? 2 : 1);
          const logisticsValue = detail?.logisticsId ?? detail?.logistics_id;
          setLogisticsId(logisticsValue ? String(logisticsValue) : '');
          setTrackingNo(detail?.trackingNo ?? detail?.tracking_no ?? '');
          setRemark(detail?.remark ?? '');
          setLines(
            (detail?.items || []).map((item: any) => ({
              vendorProductSkuId: String(item.vendorProductSkuId ?? item.vendor_product_sku_id ?? ''),
              skuId: String(item.skuId ?? item.sku_id ?? ''),
              productId: String(item.productId ?? item.product_id ?? ''),
              productName: item.productName ?? item.product_name ?? '',
              skuName: item.skuName ?? item.sku_name ?? '',
              categoryName: item.categoryName ?? item.category_name ?? '',
              picThumb: item.picThumb ?? item.pic_thumb ?? '',
              supplierStock: item.supplierStock ?? '',
              minPurchaseQty: String(item.minPurchaseQty ?? ''),
              purchasePrice: String(item.purchasePrice ?? item.purchase_price ?? ''),
              quantity: String(item.quantity ?? ''),
            })),
          );
          if (shopValue && shopValue !== '0') {
            try {
              setSupplierOptions(await fetchSupplierOptions(shopValue));
            } catch {
              setSupplierOptions([]);
            }
          } else {
            setSupplierOptions([]);
          }
        } catch (error) {
          Toast.error({ content: errMsg(error, t) });
        }
        return;
      }
      setShopId(platform ? '' : currentShopId());
      setVendorId('');
      setExpectedAt('');
      setShippingMethod(1);
      setLogisticsId('');
      setTrackingNo('');
      setRemark('');
      setLines([]);
      if (!platform) {
        try {
          setSupplierOptions(await fetchSupplierOptions(currentShopId()));
        } catch {
          setSupplierOptions([]);
        }
      } else {
        setSupplierOptions([]);
      }
    })();
  }, [visible, editOrder]);

  const handleShopChange = async (value: any) => {
    const next = value === undefined || value === null ? '' : String(value);
    setShopId(next);
    setVendorId('');
    setLines([]);
    if (!next) {
      setSupplierOptions([]);
      return;
    }
    try {
      setSupplierOptions(await fetchSupplierOptions(next));
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
      setSupplierOptions([]);
    }
  };

  const updateLine = (key: string, patch: Partial<ProductSelectorLine>) => {
    setLines((prev) => prev.map((line) => (line.vendorProductSkuId === key ? { ...line, ...patch } : line)));
  };

  const lineQuantity = (line: ProductSelectorLine) => Math.max(0, Math.round(Number(line.quantity) || 0));
  const lineCents = (line: ProductSelectorLine) => {
    const cents = parseMoneyToMinorUnits(line.purchasePrice);
    return cents === null ? 0 : cents * lineQuantity(line);
  };
  const totalCents = lines.reduce((sum, line) => sum + lineCents(line), 0);
  const totalQuantity = lines.reduce((sum, line) => sum + lineQuantity(line), 0);

  const lineColumns = [
    {
      title: t('商品信息'),
      dataIndex: 'productName',
      render: (_: any, row: ProductSelectorLine) => (
        <ProductCell pic={row.picThumb} name={row.productName} sku={row.skuName} />
      ),
    },
    {
      title: t('商品分类'),
      dataIndex: 'categoryName',
      width: 110,
      render: (val: any) => val || '-',
    },
    {
      title: t('供应商库存'),
      dataIndex: 'supplierStock',
      width: 100,
      render: (val: any) => val ?? '-',
    },
    {
      title: t('采购数量'),
      width: 140,
      render: (_: any, row: ProductSelectorLine) => (
        <InputNumber
          size="small"
          style={{ width: 110 }}
          min={Number(row.minPurchaseQty || 1)}
          step={1}
          precision={0}
          value={row.quantity}
          onChange={(val) => updateLine(row.vendorProductSkuId, { quantity: String(val ?? '') })}
        />
      ),
    },
    {
      title: t('供货价(元/件)'),
      width: 140,
      render: (_: any, row: ProductSelectorLine) => (
        <InputNumber
          size="small"
          style={{ width: 120 }}
          min={0}
          value={row.purchasePrice}
          onChange={(val) => updateLine(row.vendorProductSkuId, { purchasePrice: String(val ?? '') })}
        />
      ),
    },
    {
      title: t('小计(元)'),
      width: 100,
      render: (_: any, row: ProductSelectorLine) => centsToYuanText(lineCents(row)),
    },
    {
      title: t('操作'),
      width: 70,
      render: (_: any, row: ProductSelectorLine) => (
        <Button
          theme="borderless"
          type="danger"
          size="small"
          onClick={() => setLines((prev) => prev.filter((line) => line.vendorProductSkuId !== row.vendorProductSkuId))}
        >
          {t('移除')}
        </Button>
      ),
    },
  ];

  const submit = async () => {
    if (!shopId) return Toast.warning(t('请选择采购店铺'));
    if (!vendorId) return Toast.warning(t('请选择供应商'));
    if (!expectedAt) return Toast.warning(t('请选择期望送达日期'));
    if (!lines.length) return Toast.warning(t('请添加商品'));
    if (shippingMethod === 1 && (!logisticsId || !trackingNo.trim())) {
      return Toast.warning(t('请完善物流公司与物流单号'));
    }
    for (const line of lines) {
      if (parseMoneyToMinorUnits(line.purchasePrice) === null) {
        return Toast.warning(t('商品「{name}」的供货价格式不正确（最多两位小数）', { name: line.productName }));
      }
      if (lineQuantity(line) < Number(line.minPurchaseQty || 1)) {
        return Toast.warning(t('商品「{name}」的采购数量不能低于最小起订量 {qty}', { name: line.productName, qty: line.minPurchaseQty }));
      }
    }
    setSaving(true);
    try {
      const payload = {
        shopId: Number(shopId),
        vendorId: Number(vendorId),
        expectedDeliveryDate: toUnixSeconds(expectedAt),
        shippingMethod,
        ...(shippingMethod === 1
          ? {
              logisticsId: Number(logisticsId),
              logisticsName:
                logisticsOptions.find((item) => String(item.logisticsId) === String(logisticsId))?.logisticsName || '',
              trackingNo: trackingNo.trim(),
            }
          : {}),
        remark: remark.trim(),
        items: lines.map((line) => ({
          vendorProductSkuId: Number(line.vendorProductSkuId),
          quantity: lineQuantity(line),
          purchasePrice: Number(line.purchasePrice),
        })),
      };
      if (editOrder) {
        // 草稿编辑后提交：与新建相同的全量校验（上方）通过后走 update 转正式单
        await apiPost('/supplyChain/purchaseOrder/update', {
          id: orderIdOf(editOrder),
          draft: false,
          ...payload,
        });
        Toast.success(t('采购单提交成功'));
      } else {
        await apiPost('/supplyChain/purchaseOrder/create', payload);
        Toast.success(t('采购单创建成功'));
      }
      onSaved();
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setSaving(false);
    }
  };

  // 我方新增：保存草稿——只要求采购店铺，其余（供应商/日期/物流/明细）可暂缺，
  // 已填内容原样提交，后端以 status=0 落库；之后可在列表里继续编辑/提交/删除。
  const saveDraft = async () => {
    if (!shopId) return Toast.warning(t('请选择采购店铺'));
    setSaving(true);
    try {
      const payload = {
        shopId: Number(shopId),
        vendorId: Number(vendorId || 0),
        expectedDeliveryDate: toUnixSeconds(expectedAt),
        shippingMethod,
        ...(shippingMethod === 1
          ? {
              logisticsId: Number(logisticsId || 0),
              logisticsName:
                logisticsOptions.find((item) => String(item.logisticsId) === String(logisticsId))?.logisticsName || '',
              trackingNo: trackingNo.trim(),
            }
          : {}),
        remark: remark.trim(),
        items: lines.map((line) => ({
          vendorProductSkuId: Number(line.vendorProductSkuId),
          quantity: lineQuantity(line),
          purchasePrice: Number(line.purchasePrice),
        })),
      };
      if (editOrder) {
        await apiPost('/supplyChain/purchaseOrder/update', {
          id: orderIdOf(editOrder),
          draft: true,
          ...payload,
        });
      } else {
        await apiPost('/supplyChain/purchaseOrder/create', { draft: true, ...payload });
      }
      Toast.success(t('草稿已保存'));
      onSaved();
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SideSheet
      title={editOrder ? t('编辑采购单') : t('新建采购单')}
      visible={visible}
      onCancel={onClose}
      width={960}
      placement="right"
      bodyStyle={{ overflowY: 'auto' }}
      footer={
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>{t('取消')}</Button>
          <Button loading={saving} onClick={saveDraft}>
            {t('保存草稿')}
          </Button>
          <Button theme="solid" type="primary" loading={saving} onClick={submit}>
            {t('提交')}
          </Button>
        </div>
      }
    >
      <SectionTitle text={t('基本信息')} />
      <Field label={t('采购店铺')} required>
        <Select
          placeholder={t('选择采购店铺')}
          style={{ width: 320 }}
          showClear
          disabled={!platform}
          value={shopId || undefined}
          optionList={shopOptions.map((shop) => ({ label: shopLabel(shop), value: String(shop.shopId) }))}
          onChange={handleShopChange}
        />
      </Field>
      <Field label={t('供应商')} required>
        <Select
          placeholder={shopId ? t('选择供应商') : t('请先选择采购店铺')}
          style={{ width: 320 }}
          showClear
          filter
          disabled={!shopId}
          value={vendorId || undefined}
          optionList={supplierOptions.map((item) => ({ label: item.vendorName, value: String(item.vendorId) }))}
          onChange={(val) => {
            setVendorId(val === undefined || val === null ? '' : String(val));
            setLines([]);
          }}
        />
      </Field>
      <Field label={t('期望送达日期')} required>
        <DatePicker
          style={{ width: 320 }}
          type="date"
          placeholder={t('选择日期')}
          value={expectedAt || undefined}
          disabledDate={(date: any) => Boolean(date && date.getTime() < todayStart().getTime())}
          onChange={(date: any) => setExpectedAt(date ? (date instanceof Date ? toYMD(date) : String(date).slice(0, 10)) : '')}
        />
      </Field>

      <div style={{ height: 16 }} />
      <SectionTitle text={t('物流信息')} />
      <Field label={t('发货方式')} required>
        <RadioGroup
          value={shippingMethod}
          onChange={(e: any) => {
            const mode = Number(e.target.value);
            setShippingMethod(mode);
            if (mode === 2) {
              setLogisticsId('');
              setTrackingNo('');
            }
          }}
        >
          <Radio value={1}>{t('物流发货')}</Radio>
          <Radio value={2}>{t('无需物流')}</Radio>
        </RadioGroup>
      </Field>
      {shippingMethod === 1 ? (
        <>
          <Field label={t('物流公司')} required>
            <Select
              placeholder={t('请选择')}
              style={{ width: 320 }}
              showClear
              filter
              value={logisticsId || undefined}
              optionList={logisticsOptions.map((item) => ({
                label: item.logisticsName,
                value: String(item.logisticsId),
              }))}
              onChange={(val) => setLogisticsId(val === undefined || val === null ? '' : String(val))}
            />
          </Field>
          <Field label={t('物流单号')} required>
            <Input
              placeholder={t('请输入')}
              style={{ width: 320 }}
              value={trackingNo}
              onChange={(val) => setTrackingNo(val)}
            />
          </Field>
        </>
      ) : null}
      <Field label={t('备注')}>
        <TextArea
          placeholder={t('请输入')}
          rows={3}
          maxCount={255}
          style={{ width: 520 }}
          value={remark}
          onChange={(val) => setRemark(val)}
        />
      </Field>

      <div style={{ height: 16 }} />
      <SectionTitle text={t('商品信息')} />
      <div style={{ marginBottom: 12 }}>
        <Button
          type="primary"
          icon={<IconPlus />}
          disabled={!shopId || !vendorId}
          onClick={() => setSelectorOpen(true)}
        >
          {t('添加商品')}
        </Button>
        {!shopId || !vendorId ? (
          <Text type="tertiary" size="small" style={{ marginLeft: 8 }}>
            {t('请先选择采购店铺与供应商')}
          </Text>
        ) : null}
      </div>
      <div style={summaryStyle}>
        <span>{t('商品共')}</span>
        <strong style={{ color: 'var(--semi-color-primary)' }}>{lines.length}</strong>
        <span>{t('种，总数')}</span>
        <strong style={{ color: 'var(--semi-color-primary)' }}>{totalQuantity}</strong>
        <span>{t('，合计')}</span>
        <strong style={{ color: 'var(--semi-color-primary)' }}>{centsToYuanText(totalCents)}</strong>
        <span>{t('元')}</span>
      </div>
      <Table
        dataSource={lines}
        rowKey="vendorProductSkuId"
        columns={lineColumns as any}
        pagination={false}
        empty={t('暂无商品，请点击「添加商品」')}
      />

      <ProductSelectorModal
        visible={selectorOpen}
        shopId={shopId}
        vendorId={vendorId}
        selectedIds={lines.map((line) => line.vendorProductSkuId)}
        onCancel={() => setSelectorOpen(false)}
        onConfirm={(incoming) => {
          setLines((prev) => {
            const next = [...prev];
            incoming.forEach((line) => {
              if (!next.some((item) => item.vendorProductSkuId === line.vendorProductSkuId)) {
                next.push({ ...line, quantity: line.minPurchaseQty || '1' });
              }
            });
            return next;
          });
          setSelectorOpen(false);
        }}
      />
    </SideSheet>
  );
}

/* ---------------- 收货入库抽屉（原版 purchaseOrder/Inbound.vue） ---------------- */
function PurchaseOrderInboundDrawer({
  order,
  onClose,
  onSaved,
}: {
  order: PurchaseOrderItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [orderSn, setOrderSn] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [shopId, setShopId] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [inboundAt, setInboundAt] = useState('');
  const [remark, setRemark] = useState('');
  const [lines, setLines] = useState<InboundLine[]>([]);

  useEffect(() => {
    if (!order) return;
    setLoading(true);
    setInboundAt(toYMDHM(new Date()));
    setRemark('');
    setLines([]);
    let alive = true;
    apiGet<any>('/supplyChain/purchaseOrder/detail', { id: orderIdOf(order) })
      .then((detail) => {
        if (!alive) return;
        setOrderSn(detail.orderSn || order.orderSn || '');
        setVendorName(detail.vendorName || order.vendorName || order.supplierName || '');
        setShopId(String(detail.shopId ?? order.shopId ?? currentShopId() ?? ''));
        setVendorId(String(detail.vendorId ?? ''));
        setLines(
          (detail.items || []).map((item: any, index: number) => {
            const ordered = Math.max(0, Number(item.quantity) || 0);
            const received = Math.max(0, Number(item.receivedQuantity) || 0);
            const remaining =
              item.remainingQuantity === undefined || item.remainingQuantity === null
                ? ordered - received
                : Number(item.remainingQuantity);
            return {
              key: String(item.id ?? `${item.vendorProductSkuId ?? 'sku'}-${index}`),
              orderItemId: String(item.id ?? ''),
              vendorProductSkuId: String(item.vendorProductSkuId ?? ''),
              productName: item.productName || '',
              skuName: item.skuName || '',
              categoryName: item.categoryName || '',
              picThumb: item.picThumb || '',
              orderedQuantity: ordered,
              receivedQuantity: received,
              remainingQuantity: Math.max(0, remaining),
              actualQuantity: '',
              purchasePrice: String(item.purchasePrice || 0),
            };
          }),
        );
      })
      .catch((error) => alive && Toast.error({ content: errMsg(error, t) }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [order]);

  const submit = async () => {
    if (!order) return;
    // 入库时间在表单上标必填：原先不校验，清空时 businessDate 缺省、后端按提交
    // 时刻落库，与用户所选时间不符且无感知（直接入库抽屉是有校验的，口径对齐）
    if (!inboundAt) return Toast.warning(t('请选择入库时间'));
    if (!lines.length) return Toast.warning(t('暂无可入库的商品'));
    const active = lines.filter((line) => Math.round(Number(line.actualQuantity) || 0) > 0);
    if (!active.length) return Toast.warning(t('请填写实际入库量'));
    for (const line of active) {
      if (Math.round(Number(line.actualQuantity)) > line.remainingQuantity) {
        return Toast.warning(t('商品「{name}」的入库量不能超过剩余入库量 {qty}', { name: line.productName, qty: line.remainingQuantity }));
      }
    }
    setSaving(true);
    try {
      await apiPost('/supplyChain/purchaseReceipt/save', {
        shopId: Number(shopId || 0),
        vendorId: Number(vendorId || 0),
        orderId: orderIdOf(order),
        businessDate: toUnixSeconds(inboundAt),
        remark: remark.trim(),
        items: active.map((line) => ({
          orderItemId: Number(line.orderItemId),
          vendorProductSkuId: Number(line.vendorProductSkuId),
          quantity: Math.round(Number(line.actualQuantity)),
          purchasePrice: Number(line.purchasePrice || 0),
        })),
      });
      Toast.success(t('入库成功'));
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
      render: (_: any, row: InboundLine) => (
        <ProductCell pic={row.picThumb} name={row.productName} sku={row.skuName} />
      ),
    },
    {
      title: t('商品分类'),
      dataIndex: 'categoryName',
      width: 110,
      render: (val: any) => val || '-',
    },
    { title: t('预计入库量'), dataIndex: 'orderedQuantity', width: 110 },
    { title: t('已入库量'), dataIndex: 'receivedQuantity', width: 100 },
    {
      title: t('剩余入库量'),
      dataIndex: 'remainingQuantity',
      width: 110,
      render: (val: any) => <span style={{ color: 'var(--semi-color-warning)', fontWeight: 600 }}>{val}</span>,
    },
    {
      title: t('实际入库量'),
      width: 140,
      render: (_: any, row: InboundLine) => (
        <InputNumber
          size="small"
          style={{ width: 120 }}
          min={0}
          step={1}
          precision={0}
          placeholder={t('请输入')}
          value={row.actualQuantity}
          onChange={(val) =>
            setLines((prev) =>
              prev.map((line) => (line.key === row.key ? { ...line, actualQuantity: String(val ?? '') } : line)),
            )
          }
        />
      ),
    },
  ];

  return (
    <SideSheet
      title={t('收货入库')}
      visible={Boolean(order)}
      onCancel={onClose}
      width={900}
      placement="right"
      bodyStyle={{ overflowY: 'auto' }}
      footer={
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>{t('取消')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={submit}>
            {t('确认入库')}
          </Button>
        </div>
      }
    >
      <SectionTitle text={t('基本信息')} />
      <Field label={t('采购单号')}>
        <Text strong>{orderSn || '-'}</Text>
      </Field>
      <Field label={t('入库类型')}>
        <Text>{t('采购入库')}</Text>
      </Field>
      <Field label={t('供应商')}>
        <Text>{vendorName || '-'}</Text>
      </Field>
      <Field label={t('入库时间')} required>
        <DatePicker
          style={{ width: 320 }}
          type="dateTime"
          format="yyyy-MM-dd HH:mm"
          placeholder={t('选择日期时间')}
          value={inboundAt || undefined}
          disabledDate={(date: any) => Boolean(date && date.getTime() > Date.now())}
          onChange={(date: any) => setInboundAt(date ? (date instanceof Date ? toYMDHM(date) : String(date).slice(0, 16)) : '')}
        />
      </Field>
      <Field label={t('备注')}>
        <TextArea
          placeholder={t('请输入')}
          rows={3}
          maxCount={255}
          style={{ width: 520 }}
          value={remark}
          onChange={(val) => setRemark(val)}
        />
      </Field>

      <div style={{ height: 16 }} />
      <SectionTitle text={t('入库信息')} />
      <Table
        loading={loading}
        dataSource={lines}
        rowKey="key"
        columns={columns as any}
        pagination={false}
        empty={loading ? t('加载中...') : t('暂无数据')}
      />
    </SideSheet>
  );
}

/* ---------------- 采购订单详情抽屉（原版 purchaseOrder/Info.vue readonly） ---------------- */
function PurchaseOrderDetailDrawer({
  order,
  onClose,
}: {
  order: PurchaseOrderItem | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<any>(null);

  useEffect(() => {
    if (!order) return;
    setLoading(true);
    setDetail(null);
    let alive = true;
    apiGet<any>('/supplyChain/purchaseOrder/detail', { id: orderIdOf(order) })
      .then((res) => alive && setDetail(res || {}))
      .catch((error) => alive && Toast.error({ content: errMsg(error, t) }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [order]);

  const detailItems = (detail?.items || []).map((item: any, index: number) => ({
    ...item,
    itemKey: String(item.id ?? `${item.vendorProductSkuId ?? ''}-${index}`),
  }));

  return (
    <SideSheet
      title={t('采购订单详情')}
      visible={Boolean(order)}
      onCancel={onClose}
      width={920}
      placement="right"
      bodyStyle={{ overflowY: 'auto' }}
      footer={
        <div style={{ textAlign: 'right' }}>
          <Button onClick={onClose}>{t('关闭')}</Button>
        </div>
      }
    >
      <SectionTitle text={t('基本信息')} />
      <Field label={t('采购单号')}>
        <Text strong>{detail?.orderSn || order?.orderSn || '-'}</Text>
      </Field>
      <Field label={t('供应商')}>
        <Text>{detail?.vendorName || order?.vendorName || order?.supplierName || '-'}</Text>
      </Field>
      <Field label={t('采购组织')}>
        <Text>{detail?.shopName || order?.shopName || '-'}</Text>
      </Field>
      <Field label={t('期望送达日期')}>
        <Text>{formatUnix(detail?.expectedDeliveryDate)}</Text>
      </Field>
      <Field label={t('发货方式')}>
        <Text>{detail ? (Number(detail.shippingMethod) === 2 ? t('无需物流') : t('物流发货')) : '-'}</Text>
      </Field>
      {detail && Number(detail.shippingMethod) !== 2 ? (
        <>
          <Field label={t('物流公司')}>
            <Text>{detail.logisticsName || '-'}</Text>
          </Field>
          <Field label={t('物流单号')}>
            <Text>{detail.trackingNo || '-'}</Text>
          </Field>
        </>
      ) : null}
      <Field label={t('备注')}>
        <Text>{detail?.remark || '-'}</Text>
      </Field>

      <div style={{ height: 16 }} />
      <SectionTitle text={t('商品信息')} />
      <Table
        loading={loading}
        dataSource={detailItems}
        rowKey="itemKey"
        pagination={false}
        columns={
          [
            {
              title: t('商品信息'),
              dataIndex: 'productName',
              render: (_: any, row: any) => (
                <ProductCell pic={row.picThumb} name={row.productName} sku={row.skuName} />
              ),
            },
            {
              title: t('商品分类'),
              dataIndex: 'categoryName',
              width: 110,
              render: (val: any) => val || '-',
            },
            { title: t('采购数量'), dataIndex: 'quantity', width: 100 },
            { title: t('已入库量'), dataIndex: 'receivedQuantity', width: 100 },
            {
              title: t('供货价(元/件)'),
              dataIndex: 'purchasePrice',
              width: 130,
              render: (val: any) => fmtYuan(val),
            },
            {
              title: t('小计(元)'),
              width: 110,
              render: (_: any, row: any) =>
                fmtYuan((Number(row.purchasePrice) || 0) * Math.max(0, Number(row.quantity) || 0)),
            },
          ] as any
        }
      />
    </SideSheet>
  );
}

export function PurchaseOrders() {
  const { t } = useI18n();
  const vendorView = isVendorAccount();
  const [reloadKey, setReloadKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<PurchaseOrderItem | null>(null);
  const [inboundOrder, setInboundOrder] = useState<PurchaseOrderItem | null>(null);
  const [detailOrder, setDetailOrder] = useState<PurchaseOrderItem | null>(null);
  // 我方新增（帖 777863 发货环）：发货弹窗（记录供应商发货的物流信息）
  const [shipOrder, setShipOrder] = useState<PurchaseOrderItem | null>(null);
  const [shipLogisticsName, setShipLogisticsName] = useState('');
  const [shipTrackingNo, setShipTrackingNo] = useState('');
  const [shipSaving, setShipSaving] = useState(false);

  const statusName = (status: number) =>
    // 5 已发货为我方新增（帖 777863 发货环：供应商发货后、门店收货前）
    ({ 0: t('草稿'), 1: t('待入库'), 2: t('部分入库'), 3: t('已完成'), 4: t('已关闭'), 5: t('已发货') })[status] || t('未知状态');
  const statusColor = (status: number): any =>
    ({ 0: 'violet', 1: 'orange', 2: 'blue', 3: 'green', 4: 'grey', 5: 'cyan' })[status] || 'grey';

  const columns: ColumnConfig<PurchaseOrderItem>[] = [
    {
      title: t('采购单号'),
      dataIndex: 'orderSn',
      width: 180,
      render: (val: any) => <span style={{ fontWeight: 600 }}>{val}</span>,
    },
    {
      title: t('物流单号'),
      dataIndex: 'trackingNo',
      width: 160,
      render: (val: any) => val || '--',
    },
    {
      title: t('单据状态'),
      dataIndex: 'status',
      width: 100,
      render: (val: any) => <Tag color={statusColor(Number(val))}>{statusName(Number(val))}</Tag>,
    },
    {
      // 双模式流程标识：1=门店进货（入驻供应商），0=历史采购（自建供应商）。
      title: t('采购流程'),
      dataIndex: 'flowType',
      width: 110,
      render: (val: any) =>
        Number(val) === 1 ? <Tag color="green">{t('双模式进货')}</Tag> : <Tag color="grey">{t('普通采购')}</Tag>,
    },
    {
      title: t('采购总金额(元)'),
      dataIndex: 'productAmount',
      width: 140,
      render: (val: any) => <span style={{ fontWeight: 600, color: 'var(--primary)' }}>{fmtYuan(val)}</span>,
    },
    {
      title: t('采购数量'),
      dataIndex: 'totalQuantity',
      width: 100,
      render: (val: any) => val ?? 0,
    },
    {
      title: t('供应商'),
      dataIndex: 'vendorName',
      width: 150,
      render: (val: any, row: PurchaseOrderItem) => val || row.supplierName || '--',
    },
    {
      title: t('采购组织'),
      dataIndex: 'shopName',
      width: 140,
      render: (val: any) => val || '--',
    },
    {
      title: t('制单时间'),
      dataIndex: 'createTime',
      width: 170,
      render: (val: any) => val || '--',
    },
    {
      title: t('备注'),
      dataIndex: 'remark',
      width: 160,
      render: (val: any) => val || '--',
    },
    {
      title: t('操作'),
      width: 180,
      render: (_: any, record: PurchaseOrderItem) => (
        <Space spacing={2}>
          {!vendorView && record.status === 0 ? (
            <>
              <Button theme="borderless" type="primary" size="small" onClick={() => setEditingOrder(record)}>
                {t('编辑')}
              </Button>
              <Popconfirm
                title={t('确认提交该草稿？提交后进入待入库。')}
                onConfirm={async () => {
                  try {
                    await apiPost('/supplyChain/purchaseOrder/submit', { id: orderIdOf(record) });
                    Toast.success(t('草稿已提交'));
                    setReloadKey((k) => k + 1);
                  } catch (error) {
                    Toast.error({ content: errMsg(error, t) });
                  }
                }}
              >
                <Button theme="borderless" type="primary" size="small">
                  {t('提交')}
                </Button>
              </Popconfirm>
              <Popconfirm
                title={t('确认删除该草稿？')}
                onConfirm={async () => {
                  try {
                    await apiPost('/supplyChain/purchaseOrder/delete', { id: orderIdOf(record) });
                    Toast.success(t('草稿已删除'));
                    setReloadKey((k) => k + 1);
                  } catch (error) {
                    Toast.error({ content: errMsg(error, t) });
                  }
                }}
              >
                <Button theme="borderless" type="danger" size="small">
                  {t('删除')}
                </Button>
              </Popconfirm>
            </>
          ) : null}
          {record.status === 1 ? (
            <Button
              theme="borderless"
              type="primary"
              size="small"
              onClick={() => {
                setShipLogisticsName(String((record as any).logisticsName || ''));
                setShipTrackingNo(String((record as any).trackingNo || ''));
                setShipOrder(record);
              }}
            >
              {t('发货')}
            </Button>
          ) : null}
          {!vendorView && (record.status === 1 || record.status === 2 || record.status === 5) ? (
            <Button theme="borderless" type="primary" size="small" onClick={() => setInboundOrder(record)}>
              {t('入库')}
            </Button>
          ) : null}
          {!vendorView && (record.status === 2 || record.status === 5) ? (
            <Popconfirm
              title={t('确认标记采购完成？')}
              onConfirm={async () => {
                try {
                  await apiPost('/supplyChain/purchaseOrder/finish', {
                    id: orderIdOf(record),
                    shopId: Number(record.shopId ?? currentShopId() ?? 0),
                    remark: '',
                  });
                  Toast.success(t('采购已完成'));
                  setReloadKey((k) => k + 1);
                } catch (error) {
                  Toast.error({ content: errMsg(error, t) });
                }
              }}
            >
              <Button theme="borderless" type="warning" size="small">
                {t('完结')}
              </Button>
            </Popconfirm>
          ) : null}
          <Button theme="borderless" type="primary" size="small" onClick={() => setDetailOrder(record)}>
            {t('详情')}
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <ListPage<PurchaseOrderItem>
        key={reloadKey}
        api="/supplyChain/purchaseOrder/list"
        rowKey={(row) => String(row.orderId ?? row.id ?? '')}
        columns={columns}
        toolbarExtra={
          vendorView ? null : (
            <Button icon={<IconPlus />} type="primary" onClick={() => setCreateOpen(true)}>
              {t('新建采购单')}
            </Button>
          )
        }
        filters={[
          {
            // 后端列表只认 keyword（匹配 order_sn/vendor_name 两列）：
            // 原 orderSn/trackingNo 两框后端根本不接收、输入毫无效果；
            // 物流单号搜索后端无支持，已登记后端立项，前端先撤假框
            field: 'keyword',
            label: t('采购单号'),
            placeholder: t('输入采购单号/供应商'),
            type: 'input',
          },
          {
            field: 'status',
            label: t('状态'),
            type: 'select',
            options: [
              { label: t('全部'), value: '' },
              { label: t('草稿'), value: 0 },
              { label: t('待入库'), value: 1 },
              { label: t('已发货'), value: 5 },
              { label: t('部分入库'), value: 2 },
              { label: t('已完成'), value: 3 },
              { label: t('已关闭'), value: 4 },
            ],
          },
          {
            // 双模式流程筛选（后端 flowType 过滤已就绪，FIX2-B 补 UI）。
            field: 'flowType',
            label: t('采购流程'),
            type: 'select',
            options: [
              { label: t('全部'), value: '' },
              { label: t('普通采购'), value: 0 },
              { label: t('双模式进货'), value: 1 },
            ],
          },
        ]}
      />

      <PurchaseOrderCreateDrawer
        visible={createOpen || Boolean(editingOrder)}
        editOrder={editingOrder}
        onClose={() => {
          setCreateOpen(false);
          setEditingOrder(null);
        }}
        onSaved={() => {
          setCreateOpen(false);
          setEditingOrder(null);
          setReloadKey((k) => k + 1);
        }}
      />
      <PurchaseOrderInboundDrawer
        order={inboundOrder}
        onClose={() => setInboundOrder(null)}
        onSaved={() => {
          setInboundOrder(null);
          setReloadKey((k) => k + 1);
        }}
      />
      <PurchaseOrderDetailDrawer order={detailOrder} onClose={() => setDetailOrder(null)} />
      {/* 我方新增（帖 777863 发货环）：供应商发货弹窗——确认后采购单进入
          「已发货」，门店在入库（收货）动作里确认收货并自动更新库存。 */}
      <Modal
        title={t('供应商发货')}
        visible={Boolean(shipOrder)}
        onCancel={() => setShipOrder(null)}
        onOk={async () => {
          if (!shipOrder) return;
          setShipSaving(true);
          try {
            await apiPost('/supplyChain/purchaseOrder/ship', {
              id: orderIdOf(shipOrder),
              logisticsName: shipLogisticsName.trim() || undefined,
              trackingNo: shipTrackingNo.trim() || undefined,
            });
            Toast.success(t('已发货，等待门店收货'));
            setShipOrder(null);
            setReloadKey((k) => k + 1);
          } catch (error) {
            Toast.error({ content: errMsg(error, t) });
          } finally {
            setShipSaving(false);
          }
        }}
        okText={t('确认发货')}
        cancelText={t('取消')}
        confirmLoading={shipSaving}
        width={440}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Typography.Text type="tertiary">
            {Number((shipOrder as any)?.shippingMethod ?? 1) === 2
              ? t('该采购单为无需物流发货，可直接确认发货。')
              : t('填写物流信息后确认发货，门店收货后库存将自动更新。')}
          </Typography.Text>
          <Input
            placeholder={t('物流公司')}
            value={shipLogisticsName}
            onChange={setShipLogisticsName}
            showClear
          />
          <Input
            placeholder={t('物流单号')}
            value={shipTrackingNo}
            onChange={setShipTrackingNo}
            showClear
          />
        </div>
      </Modal>
    </div>
  );
}

/* ==================================================================
   2. 采购入库 (PurchaseInbound / purchaseInboundManage)
   原版 purchaseInbound/List.vue + Info.vue(direct) + Detail.vue
================================================================== */
interface PurchaseReceiptItem {
  id?: number;
  receiptId?: number;
  receiptSn: string;
  orderSn?: string;
  orderId?: number;
  shopName?: string;
  vendorName?: string;
  supplierName?: string;
  status?: number; // 2 已入库, 其余 待入库
  totalQuantity?: number;
  totalAmount?: number | string;
  createByName?: string;
  createTime?: string;
  remark?: string;
}

/* ---------------- 直接入库抽屉（原版 purchaseInbound/Info.vue direct 模式） ---------------- */
function ReceiptDirectDrawer({
  visible,
  onClose,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const platform = isPlatformAdmin();
  const [saving, setSaving] = useState(false);
  const [shopOptions, setShopOptions] = useState<ShopOptionItem[]>([]);
  const [supplierOptions, setSupplierOptions] = useState<SupplierOptionItem[]>([]);
  const [shopId, setShopId] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [inboundAt, setInboundAt] = useState('');
  const [voucherUrl, setVoucherUrl] = useState('');
  const [remark, setRemark] = useState('');
  const [lines, setLines] = useState<ProductSelectorLine[]>([]);
  const [selectorOpen, setSelectorOpen] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setShopId(platform ? '' : currentShopId());
    setVendorId('');
    setInboundAt(toYMDHM(new Date()));
    setVoucherUrl('');
    setRemark('');
    setLines([]);
    if (platform) {
      fetchShopOptions()
        .then(setShopOptions)
        .catch((error) => Toast.error({ content: errMsg(error, t) }));
    } else {
      fetchSupplierOptions(currentShopId())
        .then(setSupplierOptions)
        .catch(() => setSupplierOptions([]));
    }
  }, [visible]);

  const handleShopChange = async (value: any) => {
    const next = value === undefined || value === null ? '' : String(value);
    setShopId(next);
    setVendorId('');
    setLines([]);
    if (!next) {
      setSupplierOptions([]);
      return;
    }
    try {
      setSupplierOptions(await fetchSupplierOptions(next));
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
      setSupplierOptions([]);
    }
  };

  const updateLine = (key: string, patch: Partial<ProductSelectorLine>) => {
    setLines((prev) => prev.map((line) => (line.vendorProductSkuId === key ? { ...line, ...patch } : line)));
  };

  const lineQty = (line: ProductSelectorLine) => Math.max(0, Math.round(Number(line.quantity) || 0));
  const lineCents = (line: ProductSelectorLine) => {
    const cents = parseMoneyToMinorUnits(line.purchasePrice);
    return cents === null ? 0 : cents * lineQty(line);
  };
  const totalCents = lines.reduce((sum, line) => sum + lineCents(line), 0);
  const totalQty = lines.reduce((sum, line) => sum + lineQty(line), 0);

  const lineColumns = [
    {
      title: t('商品信息'),
      dataIndex: 'productName',
      render: (_: any, row: ProductSelectorLine) => (
        <ProductCell pic={row.picThumb} name={row.productName} sku={row.skuName} />
      ),
    },
    {
      title: t('商品分类'),
      dataIndex: 'categoryName',
      width: 110,
      render: (val: any) => val || '-',
    },
    {
      title: t('入库数量'),
      width: 140,
      render: (_: any, row: ProductSelectorLine) => (
        <InputNumber
          size="small"
          style={{ width: 110 }}
          min={0}
          step={1}
          precision={0}
          value={row.quantity}
          onChange={(val) => updateLine(row.vendorProductSkuId, { quantity: String(val ?? '') })}
        />
      ),
    },
    {
      title: t('成本价(元/件)'),
      width: 140,
      render: (_: any, row: ProductSelectorLine) => (
        <InputNumber
          size="small"
          style={{ width: 120 }}
          min={0}
          value={row.purchasePrice}
          onChange={(val) => updateLine(row.vendorProductSkuId, { purchasePrice: String(val ?? '') })}
        />
      ),
    },
    {
      title: t('小计(元)'),
      width: 100,
      render: (_: any, row: ProductSelectorLine) => centsToYuanText(lineCents(row)),
    },
    {
      title: t('操作'),
      width: 70,
      render: (_: any, row: ProductSelectorLine) => (
        <Button
          theme="borderless"
          type="danger"
          size="small"
          onClick={() => setLines((prev) => prev.filter((line) => line.vendorProductSkuId !== row.vendorProductSkuId))}
        >
          {t('移除')}
        </Button>
      ),
    },
  ];

  const submit = async () => {
    if (!shopId) return Toast.warning(t('请选择采购店铺'));
    if (!vendorId) return Toast.warning(t('请选择供应商'));
    if (!inboundAt) return Toast.warning(t('请选择入库日期'));
    const active = lines.filter((line) => lineQty(line) > 0);
    if (!active.length) return Toast.warning(t('请选择商品并填写入库数量'));
    for (const line of active) {
      if (parseMoneyToMinorUnits(line.purchasePrice) === null) {
        return Toast.warning(t('商品「{name}」的成本价格式不正确（最多两位小数）', { name: line.productName }));
      }
    }
    if (voucherUrl.trim().length > 512) return Toast.warning(t('入库凭证图 URL 过长（最多 512 字符）'));
    setSaving(true);
    try {
      await apiPost('/supplyChain/purchaseReceipt/save', {
        shopId: Number(shopId),
        vendorId: Number(vendorId),
        expectedDeliveryDate: toUnixSeconds(inboundAt),
        shippingMethod: 2,
        businessDate: toUnixSeconds(inboundAt),
        ...(voucherUrl.trim() ? { voucherUrl: voucherUrl.trim() } : {}),
        remark: remark.trim(),
        items: active.map((line) => ({
          vendorProductSkuId: Number(line.vendorProductSkuId),
          quantity: lineQty(line),
          purchasePrice: Number(line.purchasePrice || 0),
        })),
      });
      Toast.success(t('入库成功'));
      onSaved();
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SideSheet
      title={t('直接入库')}
      visible={visible}
      onCancel={onClose}
      width={920}
      placement="right"
      bodyStyle={{ overflowY: 'auto' }}
      footer={
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>{t('取消')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={submit}>
            {t('提交')}
          </Button>
        </div>
      }
    >
      <SectionTitle text={t('基本信息')} />
      <Field label={t('采购店铺')} required>
        <Select
          placeholder={t('选择采购店铺')}
          style={{ width: 320 }}
          showClear
          disabled={!platform}
          value={shopId || undefined}
          optionList={shopOptions.map((shop) => ({ label: shopLabel(shop), value: String(shop.shopId) }))}
          onChange={handleShopChange}
        />
      </Field>
      <Field label={t('供应商')} required>
        <Select
          placeholder={shopId ? t('选择供应商') : t('请先选择采购店铺')}
          style={{ width: 320 }}
          showClear
          filter
          disabled={!shopId}
          value={vendorId || undefined}
          optionList={supplierOptions.map((item) => ({ label: item.vendorName, value: String(item.vendorId) }))}
          onChange={(val) => {
            setVendorId(val === undefined || val === null ? '' : String(val));
            setLines([]);
          }}
        />
      </Field>
      <Field label={t('入库日期')} required>
        <DatePicker
          style={{ width: 320 }}
          type="dateTime"
          format="yyyy-MM-dd HH:mm"
          placeholder={t('选择日期时间')}
          value={inboundAt || undefined}
          disabledDate={(date: any) => Boolean(date && date.getTime() > Date.now())}
          onChange={(date: any) => setInboundAt(date ? (date instanceof Date ? toYMDHM(date) : String(date).slice(0, 16)) : '')}
        />
      </Field>

      <div style={{ height: 16 }} />
      <SectionTitle text={t('附件')} />
      <Field label={t('入库凭证图 URL')} tip={t('请填写一张入库凭证图片的 URL，可留空')}>
        <Input
          placeholder="https://..."
          style={{ width: 520 }}
          value={voucherUrl}
          onChange={(val) => setVoucherUrl(val)}
        />
      </Field>
      {voucherUrl.trim() ? (
        <div style={{ marginBottom: 16 }}>
          <ProductPic src={voucherUrl.trim()} size={96} />
        </div>
      ) : null}
      <Field label={t('备注')}>
        <TextArea
          placeholder={t('请输入')}
          rows={3}
          maxCount={255}
          style={{ width: 520 }}
          value={remark}
          onChange={(val) => setRemark(val)}
        />
      </Field>

      <div style={{ height: 16 }} />
      <SectionTitle text={t('商品信息')} />
      <div style={{ marginBottom: 12 }}>
        <Button
          type="primary"
          icon={<IconPlus />}
          disabled={!shopId || !vendorId}
          onClick={() => setSelectorOpen(true)}
        >
          {t('选择商品')}
        </Button>
        {!shopId || !vendorId ? (
          <Text type="tertiary" size="small" style={{ marginLeft: 8 }}>
            {t('请先选择采购店铺与供应商')}
          </Text>
        ) : null}
      </div>
      <div style={summaryStyle}>
        <span>{t('商品共')}</span>
        <strong style={{ color: 'var(--semi-color-primary)' }}>{lines.length}</strong>
        <span>{t('种，总数')}</span>
        <strong style={{ color: 'var(--semi-color-primary)' }}>{totalQty}</strong>
        <span>{t('，合计')}</span>
        <strong style={{ color: 'var(--semi-color-primary)' }}>{centsToYuanText(totalCents)}</strong>
        <span>{t('元')}</span>
      </div>
      <Table
        dataSource={lines}
        rowKey="vendorProductSkuId"
        columns={lineColumns as any}
        pagination={false}
        empty={t('暂无商品，请点击「选择商品」')}
      />

      <ProductSelectorModal
        visible={selectorOpen}
        shopId={shopId}
        vendorId={vendorId}
        selectedIds={lines.map((line) => line.vendorProductSkuId)}
        onCancel={() => setSelectorOpen(false)}
        onConfirm={(incoming) => {
          setLines((prev) => {
            const next = [...prev];
            incoming.forEach((line) => {
              if (!next.some((item) => item.vendorProductSkuId === line.vendorProductSkuId)) {
                next.push({ ...line, quantity: '0' });
              }
            });
            return next;
          });
          setSelectorOpen(false);
        }}
      />
    </SideSheet>
  );
}

/* ---------------- 入库单详情抽屉（原版 purchaseInbound/Detail.vue） ---------------- */
function ReceiptDetailDrawer({ record, onClose }: { record: PurchaseReceiptItem | null; onClose: () => void }) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<any>(null);

  useEffect(() => {
    if (!record) return;
    // 后端 receipt_detail 按入库单主键 id 查 purchase_receipt 表：原先优先传
    // orderId（采购订单 id），两 id 不相等时打开的是别人的入库单/空详情
    const detailId = Number(record.id ?? record.receiptId ?? 0);
    if (!detailId) {
      Toast.error(t('该入库单缺少入库单ID，无法查看详情'));
      return;
    }
    setLoading(true);
    setDetail(null);
    let alive = true;
    apiGet<any>('/supplyChain/purchaseReceipt/detail', { id: detailId })
      .then((res) => alive && setDetail(res || {}))
      .catch((error) => alive && Toast.error({ content: errMsg(error, t) }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [record]);

  const items = (detail?.items || []).map((item: any, index: number) => ({
    ...item,
    itemKey: String(item.id ?? `${item.skuId ?? ''}-${index}`),
  }));
  const totalQty = items.reduce((sum: number, item: any) => sum + Math.max(0, Number(item.quantity) || 0), 0);
  const totalCents = items.reduce(
    (sum: number, item: any) =>
      sum +
      Math.round(
        (Number(item.amount) || (Number(item.quantity) || 0) * (Number(item.purchasePrice) || 0)) * 100,
      ),
    0,
  );

  return (
    <SideSheet
      title={t('采购入库详情')}
      visible={Boolean(record)}
      onCancel={onClose}
      width={900}
      placement="right"
      bodyStyle={{ overflowY: 'auto' }}
      footer={
        <div style={{ textAlign: 'right' }}>
          <Button onClick={onClose}>{t('关闭')}</Button>
        </div>
      }
    >
      <SectionTitle text={t('基本信息')} />
      <Field label={t('单据编号')}>
        <Text strong>{detail?.receiptSn || record?.receiptSn || '-'}</Text>
      </Field>
      <Field label={t('关联采购单')}>
        <Text>{detail?.orderSn || record?.orderSn || '-'}</Text>
      </Field>
      <Field label={t('供应商')}>
        <Text>{detail?.vendorName || record?.vendorName || record?.supplierName || '-'}</Text>
      </Field>
      <Field label={t('入库日期')}>
        <Text>{formatUnix(detail?.businessDate ?? detail?.expectedDeliveryDate)}</Text>
      </Field>
      <Field label={t('入库凭证')}>
        {detail?.voucherUrl ? (
          <ProductPic src={detail.voucherUrl} size={96} />
        ) : (
          <Text type="tertiary">-</Text>
        )}
      </Field>

      <div style={{ height: 16 }} />
      <SectionTitle text={t('商品信息')} />
      <div style={summaryStyle}>
        <span>{t('商品共')}</span>
        <strong style={{ color: 'var(--semi-color-primary)' }}>{items.length}</strong>
        <span>{t('种，总数')}</span>
        <strong style={{ color: 'var(--semi-color-primary)' }}>{totalQty}</strong>
        <span>{t('，合计')}</span>
        <strong style={{ color: 'var(--semi-color-primary)' }}>{centsToYuanText(totalCents)}</strong>
        <span>{t('元')}</span>
      </div>
      <Table
        loading={loading}
        dataSource={items}
        rowKey="itemKey"
        pagination={false}
        columns={
          [
            {
              title: t('商品信息'),
              dataIndex: 'productName',
              render: (_: any, row: any) => (
                <ProductCell pic={row.picThumb} name={row.productName} sku={row.skuName} />
              ),
            },
            {
              title: t('商品分类'),
              dataIndex: 'categoryName',
              width: 110,
              render: (val: any) => val || '-',
            },
            { title: t('入库数量'), dataIndex: 'quantity', width: 100 },
            {
              title: t('成本价(元/件)'),
              dataIndex: 'purchasePrice',
              width: 130,
              render: (val: any) => fmtYuan(val),
            },
            {
              title: t('小计(元)'),
              width: 110,
              render: (_: any, row: any) =>
                Number.isFinite(Number(row.amount)) && row.amount !== undefined && row.amount !== null
                  ? fmtYuan(row.amount)
                  : fmtYuan((Number(row.quantity) || 0) * (Number(row.purchasePrice) || 0)),
            },
          ] as any
        }
      />
    </SideSheet>
  );
}

export function PurchaseInbound() {
  const { t } = useI18n();
  const [reloadKey, setReloadKey] = useState(0);
  const [directOpen, setDirectOpen] = useState(false);
  const [mappingOpen, setMappingOpen] = useState(false);
  const [detailRecord, setDetailRecord] = useState<PurchaseReceiptItem | null>(null);

  const columns: ColumnConfig<PurchaseReceiptItem>[] = [
    {
      title: t('单据编号'),
      dataIndex: 'receiptSn',
      width: 180,
      render: (val: any) => <span style={{ fontWeight: 600 }}>{val}</span>,
    },
    {
      title: t('采购订单号'),
      dataIndex: 'orderSn',
      width: 180,
      render: (val: any) => val || '--',
    },
    {
      title: t('采购组织'),
      dataIndex: 'shopName',
      width: 130,
      render: (val: any) => val || '--',
    },
    {
      title: t('供应商'),
      dataIndex: 'vendorName',
      width: 150,
      render: (val: any, row: PurchaseReceiptItem) => val || row.supplierName || '--',
    },
    {
      title: t('单据状态'),
      dataIndex: 'status',
      width: 100,
      render: (val: any) => (Number(val) === 2 ? <Tag color="green">{t('已入库')}</Tag> : <Tag color="orange">{t('待入库')}</Tag>),
    },
    {
      title: t('入库数量'),
      dataIndex: 'totalQuantity',
      width: 100,
      render: (val: any) => <span style={{ fontWeight: 600, color: '#00b42a' }}>+{val ?? 0}</span>,
    },
    {
      title: t('入库总金额(元)'),
      dataIndex: 'totalAmount',
      width: 140,
      render: (val: any) => fmtYuan(val),
    },
    {
      title: t('制单人'),
      dataIndex: 'createByName',
      width: 110,
      render: (val: any) => val || '--',
    },
    {
      title: t('制单时间'),
      dataIndex: 'createTime',
      width: 170,
      render: (val: any) => val || '--',
    },
    {
      title: t('操作'),
      width: 90,
      render: (_: any, record: PurchaseReceiptItem) => (
        <Button theme="borderless" type="primary" size="small" onClick={() => setDetailRecord(record)}>
          {t('详情')}
        </Button>
      ),
    },
  ];

  return (
    <div>
      <ListPage<PurchaseReceiptItem>
        key={reloadKey}
        api="/supplyChain/purchaseReceipt/list"
        rowKey={(row) => String(row.receiptId ?? row.id ?? '')}
        columns={columns}
        toolbarExtra={
          <Space>
            <Button onClick={() => setMappingOpen(true)}>{t('入库商品映射')}</Button>
            <Button icon={<IconPlus />} type="primary" onClick={() => setDirectOpen(true)}>
              {t('直接入库')}
            </Button>
          </Space>
        }
        filters={[
          {
            // 后端 keyword 只匹配 receipt_sn 一列：原占位文案承诺的采购单号/
            // 供应商搜不到，且 receiptSn/orderSn 两框后端不接收——合并为一框如实文案
            field: 'keyword',
            label: t('关键词'),
            placeholder: t('输入入库单号'),
            type: 'input',
          },
        ]}
      />

      <ReceiptDirectDrawer
        visible={directOpen}
        onClose={() => setDirectOpen(false)}
        onSaved={() => {
          setDirectOpen(false);
          setReloadKey((k) => k + 1);
        }}
      />
      <ReceiptDetailDrawer record={detailRecord} onClose={() => setDetailRecord(null)} />
      <PurchaseMappingModal visible={mappingOpen} onClose={() => setMappingOpen(false)} />
    </div>
  );
}

/** 入库商品对应关系（FIX2-B 双模式）：双模式商品未绑定门店商品时，
 *  入库前在此建立 供应商规格 → 门店商品/规格 映射
 *  （GET/POST /supplyChain/purchaseMapping/list|save）。 */
function PurchaseMappingModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    shopId: currentShopId(),
    vendorId: '',
    vendorProductId: '',
    vendorProductSkuId: '',
    productId: '',
    skuId: '',
  });

  const reload = async () => {
    setLoading(true);
    try {
      const res = await apiGet<any>('/supplyChain/purchaseMapping/list', {
        shopId: Number(form.shopId || currentShopId() || 0) || undefined,
        page: 1,
        size: 100,
      });
      setRows(res?.records || []);
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (visible) void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const save = async () => {
    const shopId = Number(form.shopId || currentShopId() || 0);
    const vendorProductSkuId = Number(form.vendorProductSkuId);
    const productId = Number(form.productId);
    if (!shopId || !vendorProductSkuId || !productId) {
      return Toast.warning(t('请选择门店、供应商规格与对应商品'));
    }
    setSaving(true);
    try {
      await apiPost('/supplyChain/purchaseMapping/save', {
        shopId,
        vendorId: Number(form.vendorId || 0),
        vendorProductId: Number(form.vendorProductId || 0),
        vendorProductSkuId,
        productId,
        skuId: Number(form.skuId || 0),
      });
      Toast.success(t('入库映射已保存'));
      await reload();
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setSaving(false);
    }
  };

  const numField = (label: string, key: keyof typeof form, placeholder: string) => (
    <Field label={label}>
      <Input
        value={form[key]}
        placeholder={placeholder}
        style={{ width: 200 }}
        onChange={(val) => setForm((prev) => ({ ...prev, [key]: val.replace(/[^0-9]/g, '') }))}
      />
    </Field>
  );

  return (
    <Modal
      title={t('入库商品映射')}
      visible={visible}
      onCancel={onClose}
      width={860}
      footer={
        <Space>
          <Button onClick={onClose}>{t('关闭')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={save}>
            {t('保存映射')}
          </Button>
        </Space>
      }
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        {numField(t('门店ID'), 'shopId', t('入库门店ID'))}
        {numField(t('供应商ID'), 'vendorId', t('选填'))}
        {numField(t('供应商商品ID'), 'vendorProductId', t('选填'))}
        {numField(t('供应商规格ID'), 'vendorProductSkuId', t('必填'))}
        {numField(t('门店商品ID'), 'productId', t('必填'))}
        {numField(t('门店规格ID'), 'skuId', t('选填，0为默认规格'))}
      </div>
      <Table
        loading={loading}
        dataSource={rows}
        rowKey={(row: any) => String(row.id)}
        pagination={false}
        empty={t('暂无入库映射')}
        columns={
          [
            { title: t('门店ID'), dataIndex: 'shop_id', width: 90 },
            { title: t('供应商ID'), dataIndex: 'vendor_id', width: 100 },
            { title: t('供应商商品ID'), dataIndex: 'vendor_product_id', width: 130 },
            { title: t('供应商规格ID'), dataIndex: 'vendor_product_sku_id', width: 130 },
            { title: t('门店商品ID'), dataIndex: 'product_id', width: 110 },
            { title: t('门店规格ID'), dataIndex: 'sku_id', width: 110 },
          ] as any
        }
      />
    </Modal>
  );
}

/* ==================================================================
   3. 采购退货 (PurchaseReturns / purchaseReturnManage)
   原版 purchaseReturn/List.vue + Info.vue(linked 模式)
================================================================== */
interface PurchaseReturnItem {
  id?: number;
  returnId?: number;
  returnSn: string;
  receiptSn?: string;
  orderSn?: string;
  shopName?: string;
  vendorName?: string;
  supplierName?: string;
  status?: number; // 2 已完成, 其余 待确认
  totalQuantity?: number;
  totalAmount?: number | string;
  createByName?: string;
  createTime?: string;
  remark?: string;
}

interface ReturnLine {
  receiptItemId: string;
  skuId: string;
  productName: string;
  skuName: string;
  categoryName: string;
  availableQuantity: number;
  returnableQuantity: number;
  returnQuantity: string;
  inboundPurchasePrice: string;
  returnPrice: string;
  reason: string;
}

function PurchaseReturnCreateDrawer({
  visible,
  onClose,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [receipts, setReceipts] = useState<any[]>([]);
  const [receiptId, setReceiptId] = useState('');
  const [shopId, setShopId] = useState('');
  const [shopName, setShopName] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [remark, setRemark] = useState('');
  const [lines, setLines] = useState<ReturnLine[]>([]);

  useEffect(() => {
    if (!visible) return;
    setReceiptId('');
    setShopId('');
    setShopName('');
    setVendorId('');
    setVendorName('');
    setRemark('');
    setLines([]);
    apiGet<any>('/supplyChain/purchaseReceipt/list', { page: 1, size: 100 })
      .then((res) => {
        const rows = (res.records || []).map((item: any) => ({
          ...item,
          receiptSn: item.receiptSn || item.orderSn,
        }));
        setReceipts(rows);
      })
      .catch((error) => Toast.error({ content: errMsg(error, t) }));
  }, [visible]);

  const selectReceipt = async (row: any) => {
    // 同详情抽屉：detail 按入库单主键查，必须传入库单 id 而非关联采购订单 id
    const detailId = Number(row.id ?? row.receiptId ?? 0);
    if (!detailId) {
      Toast.error(t('该入库单缺少入库单ID，无法带出可退明细'));
      return;
    }
    setLoading(true);
    try {
      const detail = await apiGet<any>('/supplyChain/purchaseReceipt/detail', { id: detailId });
      // 键名双读（同上 C-19）：后端别名层落地前 detail 为蛇形键
      setShopId(String(detail.shopId ?? detail.shop_id ?? ''));
      setShopName(detail.shopName || detail.shop_name || '');
      setVendorId(String(detail.vendorId ?? detail.vendor_id ?? ''));
      setVendorName(detail.vendorName || detail.vendor_name || '');
      setLines(
        (detail.items || []).map((item: any) => {
          // 明细行是 purchase_receipt_item 原表行：没有 returnableQuantity 字段，
          // 可退量须由 入库量 - 已退量 现算（原先恒读到 0，退货单在 UI 里永远建不出来）。
          // 键名双读兼容后端蛇形原键与驼峰别名层（C-19 后端补齐后走驼峰分支）。
          const qty = Number(item.quantity ?? 0);
          const returned = Number(item.returnedQuantity ?? item.returned_quantity ?? 0);
          const returnable =
            item.returnableQuantity != null ? Number(item.returnableQuantity) : Math.max(qty - returned, 0);
          return {
            receiptItemId: String(item.id ?? ''),
            skuId: String(item.skuId ?? item.sku_id ?? 0),
            productName: item.productName || item.product_name || '',
            skuName: item.skuName || item.sku_name || '',
            categoryName: item.categoryName || item.category_name || '',
            availableQuantity: Number(item.availableQuantity ?? returnable),
            returnableQuantity: returnable,
            returnQuantity: '0',
            inboundPurchasePrice: String(item.purchasePrice ?? item.purchase_price ?? 0),
            returnPrice: String(item.purchasePrice ?? item.purchase_price ?? 0),
            reason: '',
          };
        }),
      );
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setLoading(false);
    }
  };

  const handleReceiptChange = (value: any) => {
    const next = value === undefined || value === null ? '' : String(value);
    setReceiptId(next);
    setLines([]);
    if (!next) {
      setShopId('');
      setShopName('');
      setVendorId('');
      setVendorName('');
      return;
    }
    const row = receipts.find((item) => String(item.id ?? item.receiptId) === next);
    if (row) void selectReceipt(row);
  };

  const updateLine = (receiptItemId: string, patch: Partial<ReturnLine>) => {
    setLines((prev) => prev.map((line) => (line.receiptItemId === receiptItemId ? { ...line, ...patch } : line)));
  };

  const lineQty = (line: ReturnLine) => Math.max(0, Math.round(Number(line.returnQuantity) || 0));
  const lineCents = (line: ReturnLine) => {
    const cents = parseMoneyToMinorUnits(line.returnPrice || line.inboundPurchasePrice);
    return cents === null ? 0 : cents * lineQty(line);
  };
  const totalCents = lines.reduce((sum, line) => sum + lineCents(line), 0);
  const totalQty = lines.reduce((sum, line) => sum + lineQty(line), 0);

  const columns = [
    {
      title: t('商品信息'),
      dataIndex: 'productName',
      render: (_: any, row: ReturnLine) => (
        <div>
          <div>{row.productName}</div>
          {row.skuName ? <Text type="tertiary" size="small">{row.skuName}</Text> : null}
        </div>
      ),
    },
    {
      title: t('商品分类'),
      dataIndex: 'categoryName',
      width: 100,
      render: (val: any) => val || '-',
    },
    {
      title: t('可用库存'),
      dataIndex: 'availableQuantity',
      width: 90,
    },
    {
      title: t('可退库存'),
      dataIndex: 'returnableQuantity',
      width: 90,
      render: (val: any) => <span style={{ color: 'var(--semi-color-warning)', fontWeight: 600 }}>{val}</span>,
    },
    {
      title: t('退货数量'),
      width: 140,
      render: (_: any, row: ReturnLine) => (
        <InputNumber
          size="small"
          style={{ width: 110 }}
          min={0}
          max={row.returnableQuantity}
          step={1}
          precision={0}
          value={row.returnQuantity}
          onChange={(val) => updateLine(row.receiptItemId, { returnQuantity: String(val ?? '') })}
        />
      ),
    },
    {
      title: t('退货价(元)'),
      width: 130,
      render: (_: any, row: ReturnLine) => (
        <InputNumber
          size="small"
          style={{ width: 110 }}
          min={0}
          value={row.returnPrice}
          onChange={(val) => updateLine(row.receiptItemId, { returnPrice: String(val ?? '') })}
        />
      ),
    },
    {
      title: t('退货原因'),
      width: 160,
      render: (_: any, row: ReturnLine) => (
        <Input
          size="small"
          placeholder={t('请输入')}
          value={row.reason}
          onChange={(val) => updateLine(row.receiptItemId, { reason: val })}
        />
      ),
    },
    {
      title: t('小计(元)'),
      width: 100,
      render: (_: any, row: ReturnLine) => centsToYuanText(lineCents(row)),
    },
  ];

  const submit = async () => {
    if (!receiptId) return Toast.warning(t('请选择关联采购入库单'));
    if (!shopId) return Toast.warning(t('无法确定退货店铺，请重新选择入库单'));
    if (!vendorId) return Toast.warning(t('无法确定供应商，请重新选择入库单'));
    const active = lines.filter((line) => lineQty(line) > 0);
    if (!active.length) return Toast.warning(t('请填写退货数量'));
    for (const line of active) {
      if (lineQty(line) > line.returnableQuantity) {
        return Toast.warning(t('商品「{name}」退货数量不能超过可退库存 {qty}', { name: line.productName, qty: line.returnableQuantity }));
      }
      if (parseMoneyToMinorUnits(line.returnPrice || line.inboundPurchasePrice) === null) {
        return Toast.warning(t('商品「{name}」的退货价格式不正确（最多两位小数）', { name: line.productName }));
      }
    }
    setSaving(true);
    try {
      await apiPost('/supplyChain/purchaseReturn/save', {
        shopId: Number(shopId || 0),
        receiptId: Number(receiptId),
        businessDate: Math.floor(Date.now() / 1000),
        reason: '',
        remark: remark.trim(),
        items: active.map((line) => ({
          receiptItemId: Number(line.receiptItemId),
          quantity: lineQty(line),
          returnPrice: Number(line.returnPrice || line.inboundPurchasePrice || 0),
          reason: line.reason.trim(),
        })),
      });
      Toast.success(t('退货单提交成功'));
      onSaved();
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SideSheet
      title={t('新建退货单')}
      visible={visible}
      onCancel={onClose}
      width={1020}
      placement="right"
      bodyStyle={{ overflowY: 'auto' }}
      footer={
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>{t('取消')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={submit}>
            {t('确认')}
          </Button>
        </div>
      }
    >
      <SectionTitle text={t('基本信息')} />
      <Field label={t('关联采购入库单')} required>
        <Select
          placeholder={t('请选择入库单')}
          style={{ width: 360 }}
          showClear
          filter
          loading={loading}
          value={receiptId || undefined}
          optionList={receipts.map((row) => ({
            label: String(row.receiptSn || row.orderSn || row.id),
            value: String(row.id ?? row.receiptId),
          }))}
          onChange={handleReceiptChange}
        />
      </Field>
      <Field label={t('退货店铺')}>
        <Text>{shopName || (shopId ? t('店铺{id}', { id: shopId }) : t('选择入库单后自动带出'))}</Text>
      </Field>
      <Field label={t('供应商')}>
        <Text>{vendorName || (vendorId ? t('供应商{id}', { id: vendorId }) : t('选择入库单后自动带出'))}</Text>
      </Field>
      <Field label={t('备注')}>
        <TextArea
          placeholder={t('请输入')}
          rows={3}
          maxCount={255}
          style={{ width: 520 }}
          value={remark}
          onChange={(val) => setRemark(val)}
        />
      </Field>

      <div style={{ height: 16 }} />
      <SectionTitle text={t('商品信息')} />
      <div style={summaryStyle}>
        <span>{t('退货')}</span>
        <strong style={{ color: 'var(--semi-color-primary)' }}>{totalQty}</strong>
        <span>{t('件，合计')}</span>
        <strong style={{ color: 'var(--semi-color-primary)' }}>{centsToYuanText(totalCents)}</strong>
        <span>{t('元')}</span>
      </div>
      <Table
        loading={loading}
        dataSource={lines}
        rowKey="receiptItemId"
        columns={columns as any}
        pagination={false}
        empty={loading ? t('加载中...') : t('请先选择采购入库单')}
      />
    </SideSheet>
  );
}

export function PurchaseReturns() {
  const { t } = useI18n();
  const vendorView = isVendorAccount();
  const [reloadKey, setReloadKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);

  const columns: ColumnConfig<PurchaseReturnItem>[] = [
    {
      title: t('退货单号'),
      dataIndex: 'returnSn',
      width: 190,
      render: (val: any) => <span style={{ fontWeight: 600 }}>{val}</span>,
    },
    {
      title: t('关联入库单号'),
      dataIndex: 'receiptSn',
      width: 190,
      render: (val: any) => val || '--',
    },
    {
      title: t('退货组织'),
      dataIndex: 'shopName',
      width: 130,
      render: (val: any) => val || '--',
    },
    {
      title: t('供应商'),
      dataIndex: 'vendorName',
      width: 150,
      render: (val: any, row: PurchaseReturnItem) => val || row.supplierName || '--',
    },
    {
      title: t('退货状态'),
      dataIndex: 'status',
      width: 100,
      render: (val: any) => (Number(val) === 2 ? <Tag color="green">{t('已完成')}</Tag> : <Tag color="orange">{t('待确认')}</Tag>),
    },
    {
      title: t('退货总数量'),
      dataIndex: 'totalQuantity',
      width: 110,
      render: (val: any) => val ?? 0,
    },
    {
      title: t('退货总金额(元)'),
      dataIndex: 'totalAmount',
      width: 140,
      render: (val: any) => <span style={{ fontWeight: 600, color: '#eb2f96' }}>{fmtYuan(val)}</span>,
    },
    {
      title: t('制单时间'),
      dataIndex: 'createTime',
      width: 170,
      render: (val: any) => val || '--',
    },
    {
      title: t('备注'),
      dataIndex: 'remark',
      width: 160,
      render: (val: any) => val || '--',
    },
  ];

  return (
    <div>
      <ListPage<PurchaseReturnItem>
        key={reloadKey}
        api="/supplyChain/purchaseReturn/list"
        rowKey={(row) => String(row.returnId ?? row.id ?? '')}
        columns={columns}
        toolbarExtra={
          vendorView ? null : (
            <Button icon={<IconPlus />} type="primary" onClick={() => setCreateOpen(true)}>
              {t('新建退货单')}
            </Button>
          )
        }
        filters={[
          {
            // 同入库页：keyword 只匹配 return_sn，另两框后端不接收，一并清理
            field: 'keyword',
            label: t('关键词'),
            placeholder: t('输入退货单号'),
            type: 'input',
          },
        ]}
      />

      <PurchaseReturnCreateDrawer
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={() => {
          setCreateOpen(false);
          setReloadKey((k) => k + 1);
        }}
      />
    </div>
  );
}

/* ==================================================================
   4. 采购对账/结算 (PurchaseReconciliation / purchaseReconciliationManage)
   原版 purchaseReconciliation/List.vue + Info.vue + SelectDocument.vue
   单据状态：1 待对账, 2 已对账, 3 已驳回, 4 已作废；sourceType 1=入库 2=退货
================================================================== */
interface ReconciliationDocument {
  id: string;
  type: 'inbound' | 'return';
  sn: string;
  vendorId: string;
  vendorName: string;
  totalQuantity: string;
  amount: string;
  shopName: string;
  confirmTime: string;
  items: any[];
}

interface PurchaseReconciliationItem {
  id?: number;
  reconciliationId?: number;
  reconciliationSn: string;
  vendorName?: string;
  supplierName?: string;
  createByName?: string;
  createTime?: string;
  status: number; // 1 待对账, 2 已对账, 3 已驳回, 4 已作废
  remark?: string;
}

function CandidatesModal({
  visible,
  shopId,
  supplierId,
  selectedIds,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  shopId: string;
  supplierId: string;
  selectedIds: string[];
  onConfirm: (docs: ReconciliationDocument[]) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<any[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<Array<string | number>>([]);

  useEffect(() => {
    if (!visible) return;
    setSelectedKeys([]);
    if (!supplierId) {
      setRecords([]);
      return;
    }
    setLoading(true);
    let alive = true;
    apiGet<any>('/supplyChain/purchaseReconciliation/candidates', {
      vendorId: Number(supplierId),
      shopId: shopId || undefined,
      page: 1,
      size: 100,
    })
      .then((res) => {
        if (!alive) return;
        setRecords(
          (res.records || []).map((row: any) => {
            const type = Number(row.sourceType) === 2 ? 'return' : 'inbound';
            return {
              ...row,
              // 候选是入库(sourceType=1)与退货(sourceType=2)的 UNION，两套独立主键：
              // 只用 sourceId 作 key 时同号两单勾选/禁用/确认互相串扰——key 用复合键，
              // id 保持原始 sourceId（提交 sources 时按 type+id 组装，不受影响）
              key: `${type}:${row.sourceId ?? ''}`,
              id: String(row.sourceId ?? ''),
              sn: row.sn || row.sourceSn || '',
              type,
              typeName: type === 'return' ? t('采购退货') : t('采购入库'),
              amount: String(row.amount ?? row.sourceAmount ?? 0),
              totalQuantity: String(row.totalQuantity ?? 0),
              vendorId: String(row.vendorId ?? row.supplierId ?? supplierId),
              vendorName: row.vendorName || '',
              shopName: row.shopName || '',
              confirmTime: row.confirmTime || '',
              items: row.items || [],
            };
          }),
        );
      })
      .catch((error) => alive && Toast.error({ content: errMsg(error, t) }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [visible, supplierId, shopId]);

  const rowSelection: any = {
    selectedRowKeys: selectedKeys,
    onChange: (keys: Array<string | number>) => setSelectedKeys(keys || []),
    getCheckboxProps: (record: any) => ({ disabled: selectedIds.includes(String(record.key)) }),
  };

  const confirm = () => {
    const docs: ReconciliationDocument[] = records
      .filter((row) => selectedKeys.map(String).includes(String(row.key)))
      .map((row) => ({
        id: row.id,
        type: row.type,
        sn: row.sn,
        vendorId: row.vendorId,
        vendorName: row.vendorName,
        totalQuantity: row.totalQuantity,
        amount: row.amount,
        shopName: row.shopName,
        confirmTime: row.confirmTime,
        items: row.items,
      }));
    onConfirm(docs);
  };

  return (
    <Modal
      title={t('选择申请单据')}
      visible={visible}
      onCancel={onCancel}
      width={960}
      footer={
        <Space>
          <Button onClick={onCancel}>{t('取消')}</Button>
          <Button theme="solid" type="primary" disabled={selectedKeys.length === 0} onClick={confirm}>
            {t('确认')}
          </Button>
        </Space>
      }
    >
      <Text type="tertiary" size="small">
        {t('仅展示该供应商未对账的入库/退货单据，跨单据供应商需一致。')}
      </Text>
      <Table
        style={{ marginTop: 8 }}
        loading={loading}
        dataSource={records}
        rowKey="key"
        rowSelection={rowSelection}
        pagination={false}
        columns={
          [
            { title: t('单据编号'), dataIndex: 'sn', width: 180 },
            { title: t('单据类型'), dataIndex: 'typeName', width: 100 },
            { title: t('出入库时间'), dataIndex: 'confirmTime', width: 170, render: (val: any) => val || '-' },
            { title: t('所属店铺'), dataIndex: 'shopName', width: 140, render: (val: any) => val || '-' },
            {
              title: t('对账总金额(元)'),
              dataIndex: 'amount',
              width: 130,
              render: (val: any) => fmtYuan(val),
            },
            { title: t('实际入库量'), dataIndex: 'totalQuantity', width: 100 },
          ] as any
        }
        empty={loading ? t('加载中...') : t('暂无可选未对账单据')}
      />
    </Modal>
  );
}

function PurchaseReconciliationCreateDrawer({
  visible,
  onClose,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const platform = isPlatformAdmin();
  const [saving, setSaving] = useState(false);
  const [shopOptions, setShopOptions] = useState<ShopOptionItem[]>([]);
  const [supplierOptions, setSupplierOptions] = useState<SupplierOptionItem[]>([]);
  const [shopId, setShopId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [remark, setRemark] = useState('');
  const [documents, setDocuments] = useState<ReconciliationDocument[]>([]);
  const [selectorOpen, setSelectorOpen] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setShopId(platform ? '' : currentShopId());
    setSupplierId('');
    setSupplierName('');
    setRemark('');
    setDocuments([]);
    if (platform) {
      fetchShopOptions()
        .then(setShopOptions)
        .catch((error) => Toast.error({ content: errMsg(error, t) }));
    } else {
      fetchSupplierOptions(currentShopId())
        .then(setSupplierOptions)
        .catch(() => setSupplierOptions([]));
    }
  }, [visible]);

  const handleShopChange = async (value: any) => {
    const next = value === undefined || value === null ? '' : String(value);
    setShopId(next);
    setSupplierId('');
    setSupplierName('');
    setDocuments([]);
    if (!next) {
      setSupplierOptions([]);
      return;
    }
    try {
      setSupplierOptions(await fetchSupplierOptions(next));
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
      setSupplierOptions([]);
    }
  };

  const acceptDocuments = (docs: ReconciliationDocument[]) => {
    if (!docs.length) return;
    setSupplierId(docs[0].vendorId || supplierId);
    setSupplierName(docs[0].vendorName || supplierName);
    setDocuments(
      docs.map((doc) => ({
        ...doc,
        items: (doc.items || []).map((item: any, index: number) => ({ ...item, itemKey: String(index) })),
      })),
    );
    setSelectorOpen(false);
  };

  const totalCents = documents.reduce(
    (sum, doc) => sum + (doc.type === 'return' ? -1 : 1) * Math.round((Number(doc.amount) || 0) * 100),
    0,
  );
  const totalRows = documents.reduce((sum, doc) => sum + (doc.items?.length || 0), 0);

  const submit = async () => {
    if (platform && !shopId) return Toast.warning(t('请选择采购店铺'));
    if (!supplierId) return Toast.warning(t('请选择供应商'));
    if (!documents.length) return Toast.warning(t('请选择申请单据'));
    setSaving(true);
    try {
      await apiPost('/supplyChain/purchaseReconciliation/create', {
        shopId: Number(shopId || 0),
        vendorId: Number(supplierId),
        remark: remark.trim(),
        sources: documents.map((doc) => ({
          sourceType: doc.type === 'return' ? 2 : 1,
          sourceId: Number(doc.id),
        })),
      });
      Toast.success(t('对账单创建成功'));
      onSaved();
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SideSheet
      title={t('新建对账单')}
      visible={visible}
      onCancel={onClose}
      width={960}
      placement="right"
      bodyStyle={{ overflowY: 'auto' }}
      footer={
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>{t('取消')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={submit}>
            {t('提交')}
          </Button>
        </div>
      }
    >
      <Field label={t('采购店铺')} required>
        <Select
          placeholder={t('选择采购店铺')}
          style={{ width: 320 }}
          showClear
          disabled={!platform}
          value={shopId || undefined}
          optionList={shopOptions.map((shop) => ({ label: shopLabel(shop), value: String(shop.shopId) }))}
          onChange={handleShopChange}
        />
      </Field>
      <Field label={t('供应商')} required>
        <Select
          placeholder={shopId || !platform ? t('选择供应商') : t('请先选择采购店铺')}
          style={{ width: 320 }}
          showClear
          filter
          disabled={platform && !shopId}
          value={supplierId || undefined}
          optionList={supplierOptions.map((item) => ({ label: item.vendorName, value: String(item.vendorId) }))}
          onChange={(val) => {
            setSupplierId(val === undefined || val === null ? '' : String(val));
            setSupplierName('');
            setDocuments([]);
          }}
        />
      </Field>
      <Button
        type="primary"
        disabled={(platform && !shopId) || !supplierId}
        onClick={() => setSelectorOpen(true)}
        style={{ marginBottom: 12 }}
      >
        {t('选择申请单据')}
      </Button>
      <div style={{ marginBottom: 12, color: 'var(--semi-color-text-1)' }}>
        {t('共 {count} 行商品明细，合计金额：', { count: totalRows })}
        <strong style={{ color: '#f59a23' }}>{centsToYuanText(totalCents)}</strong> {t('元')}
      </div>

      {documents.length ? (
        documents.map((doc, index) => (
          <div
            key={`${doc.type}-${doc.id}`}
            style={{ border: '1px solid var(--semi-color-border)', borderRadius: 6, marginBottom: 12 }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 24,
                alignItems: 'center',
                padding: '10px 14px',
                background: 'var(--semi-color-fill-0)',
              }}
            >
              <span>{t('单据类型：')}{doc.type === 'return' ? t('采购退货') : t('采购入库')}</span>
              {doc.sn ? <span>{t('单据编号：')}{doc.sn}</span> : null}
              <span>{t('店铺：')}{doc.shopName || '-'}</span>
              <span>{doc.type === 'return' ? t('出库时间：') : t('入库时间：')}{doc.confirmTime || '-'}</span>
              <span>
                {t('对账总金额：')}<strong style={{ color: '#f59a23' }}>{fmtYuan(doc.amount)}</strong>
              </span>
              <Button
                theme="borderless"
                type="danger"
                size="small"
                style={{ marginLeft: 'auto' }}
                onClick={() => setDocuments((prev) => prev.filter((_, i) => i !== index))}
              >
                {t('删除')}
              </Button>
            </div>
            <div style={{ padding: '6px 14px 10px' }}>
              <Table
                dataSource={doc.items || []}
                rowKey="itemKey"
                pagination={false}
                size="small"
                columns={
                  [
                    {
                      title: t('商品名称'),
                      dataIndex: 'productName',
                      render: (_: any, item: any) => (
                        <div>
                          <div>{item.productName || '-'}</div>
                          {item.skuName ? <Text type="tertiary" size="small">{item.skuName}</Text> : null}
                        </div>
                      ),
                    },
                    { title: t('出入库数量'), dataIndex: 'quantity', width: 110 },
                    { title: t('单价(元)'), dataIndex: 'price', width: 100, render: (val: any) => fmtYuan(val) },
                    { title: t('小计(元)'), dataIndex: 'subtotal', width: 100, render: (val: any) => fmtYuan(val) },
                  ] as any
                }
              />
            </div>
          </div>
        ))
      ) : (
        <Text type="tertiary">{t('尚未选择单据，点击「选择申请单据」勾选需要聚合对账的入库/退货单。')}</Text>
      )}

      <CandidatesModal
        visible={selectorOpen}
        shopId={shopId}
        supplierId={supplierId}
        selectedIds={documents.map((doc) => `${doc.type}:${doc.id}`)}
        onCancel={() => setSelectorOpen(false)}
        onConfirm={acceptDocuments}
      />
    </SideSheet>
  );
}

export function PurchaseReconciliation() {
  const { t } = useI18n();
  const vendorView = isVendorAccount();
  const [reloadKey, setReloadKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [snInput, setSnInput] = useState('');
  const [statusInput, setStatusInput] = useState('');
  // 后端 Pg 只认 keyword（匹配 reconciliation_sn 列）：原先 applied 传
  // reconciliationSn 被 serde 忽略，工具栏单号搜索与导出筛选双双无效
  const [applied, setApplied] = useState<{ keyword?: string; status?: string }>({});
  const [listKey, setListKey] = useState(0);
  // 驳回弹窗（后端 reject 强制 remark 非空，且只有 status=1 可驳回）
  const [rejectTarget, setRejectTarget] = useState<PurchaseReconciliationItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectSaving, setRejectSaving] = useState(false);

  const query = useMemo(() => ({ ...applied }), [applied]);

  const applyFilters = () => {
    setApplied({
      keyword: snInput.trim() || undefined,
      status: statusInput || undefined,
    });
    setListKey((k) => k + 1);
  };

  const submitReject = async () => {
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      Toast.warning(t('请填写驳回原因'));
      return;
    }
    setRejectSaving(true);
    try {
      await apiPost('/supplyChain/purchaseReconciliation/reject', {
        id: Number(rejectTarget.id ?? rejectTarget.reconciliationId ?? 0),
        remark: rejectReason.trim(),
      });
      Toast.success(t('已驳回'));
      setRejectTarget(null);
      setRejectReason('');
      setReloadKey((k) => k + 1);
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setRejectSaving(false);
    }
  };

  const runReconciliationAction = async (
    path: string,
    record: PurchaseReconciliationItem,
    successText: string,
  ) => {
    try {
      await apiPost(path, { id: Number(record.id ?? record.reconciliationId ?? 0) });
      Toast.success(t(successText));
      setReloadKey((k) => k + 1);
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    }
  };

  const resetFilters = () => {
    setSnInput('');
    setStatusInput('');
    setApplied({});
    setListKey((k) => k + 1);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await apiDownload(
        '/supplyChain/purchaseReconciliation/export',
        { ...applied },
        // 后端 export 返回 JSON 信封（无 xlsx 生成）：文件名如实落 .json，
        // 按钮文案同步改「导出JSON」；真 Excel 导出已登记后端立项
        `采购对账单_${toYMDHM(new Date()).replace(/[-: ]/g, '')}.json`,
      );
      Toast.success(t('导出成功'));
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setExporting(false);
    }
  };

  const columns: ColumnConfig<PurchaseReconciliationItem>[] = [
    {
      title: t('对账单编号'),
      dataIndex: 'reconciliationSn',
      width: 190,
      render: (val: any) => <span style={{ fontWeight: 600 }}>{val}</span>,
    },
    {
      title: t('对账单状态'),
      dataIndex: 'status',
      width: 110,
      render: (val: any) => {
        const status = Number(val);
        if (status === 2) return <Tag color="green">{t('已对账')}</Tag>;
        if (status === 3) return <Tag color="red">{t('已驳回')}</Tag>;
        if (status === 4) return <Tag color="grey">{t('已作废')}</Tag>;
        return <Tag color="orange">{t('待对账')}</Tag>;
      },
    },
    {
      title: t('供应商'),
      dataIndex: 'vendorName',
      width: 150,
      render: (val: any, row: PurchaseReconciliationItem) => val || row.supplierName || '--',
    },
    {
      title: t('创建人'),
      dataIndex: 'createByName',
      width: 110,
      render: (val: any) => val || '--',
    },
    {
      title: t('创建时间'),
      dataIndex: 'createTime',
      width: 170,
      render: (val: any) => val || '--',
    },
    {
      title: t('操作'),
      width: 200,
      render: (_: any, record: PurchaseReconciliationItem) => {
        const status = Number(record.status);
        // 后端 reject/resubmit/void 三端点早已注册，原先前端无入口：
        // 已驳回单据在本页是死胡同。门控与后端一致（驳回仅待对账 1；
        // 重新提交/作废仅已驳回 3）
        if (status === 1) {
          return (
            <Space spacing={2}>
              <Popconfirm
                title={t('确认对账吗？')}
                onConfirm={async () => {
                  try {
                    await apiPost('/supplyChain/purchaseReconciliation/approve', {
                      id: Number(record.id ?? record.reconciliationId ?? 0),
                      shopId: Number(currentShopId() || 0),
                      remark: '',
                    });
                    Toast.success(t('对账成功'));
                    setReloadKey((k) => k + 1);
                  } catch (error) {
                    Toast.error({ content: errMsg(error, t) });
                  }
                }}
              >
                <Button theme="borderless" type="primary" size="small">
                  {t('对账')}
                </Button>
              </Popconfirm>
              <Button
                theme="borderless"
                type="danger"
                size="small"
                onClick={() => {
                  setRejectReason('');
                  setRejectTarget(record);
                }}
              >
                {t('驳回')}
              </Button>
            </Space>
          );
        }
        if (status === 3) {
          return (
            <Space spacing={2}>
              <Popconfirm
                title={t('确认重新提交该对账单吗？')}
                onConfirm={() =>
                  runReconciliationAction(
                    '/supplyChain/purchaseReconciliation/resubmit',
                    record,
                    '已重新提交',
                  )
                }
              >
                <Button theme="borderless" type="primary" size="small">
                  {t('重新提交')}
                </Button>
              </Popconfirm>
              <Popconfirm
                title={t('确认作废该对账单吗？作废后来源单据将释放，可重新对账。')}
                okType="danger"
                onConfirm={() =>
                  runReconciliationAction(
                    '/supplyChain/purchaseReconciliation/void',
                    record,
                    '已作废',
                  )
                }
              >
                <Button theme="borderless" type="danger" size="small">
                  {t('作废')}
                </Button>
              </Popconfirm>
            </Space>
          );
        }
        return (
          <Text type="tertiary" size="small">--</Text>
        );
      },
    },
  ];

  return (
    <div>
      <ListPage<PurchaseReconciliationItem>
        key={`${reloadKey}-${listKey}`}
        api="/supplyChain/purchaseReconciliation/list"
        rowKey={(row) => String(row.id ?? row.reconciliationId ?? '')}
        columns={columns}
        query={query}
        filters={[
          {
            field: 'keyword',
            label: t('关键词'),
            placeholder: t('输入对账单号'),
            type: 'input',
          },
        ]}
        toolbarExtra={
          <>
            <Input
              prefix={<IconSearch />}
              placeholder={t('输入对账单号')}
              value={snInput}
              showClear
              style={{ width: 200 }}
              onChange={(val) => setSnInput(val)}
              onEnterPress={applyFilters}
            />
            <Select
              placeholder={t('状态')}
              style={{ width: 130 }}
              value={statusInput || undefined}
              optionList={[
                { label: t('全部'), value: '' },
                { label: t('待对账'), value: '1' },
                { label: t('已对账'), value: '2' },
                { label: t('已驳回'), value: '3' },
                { label: t('已作废'), value: '4' },
              ]}
              onChange={(val) => setStatusInput(val === undefined || val === null ? '' : String(val))}
            />
            <Button type="primary" theme="solid" icon={<IconSearch />} onClick={applyFilters}>
              {t('搜索')}
            </Button>
            <Button onClick={resetFilters}>{t('重置')}</Button>
            <Button loading={exporting} onClick={handleExport}>
              {t('导出JSON')}
            </Button>
            {vendorView ? null : (
              <Button icon={<IconPlus />} type="primary" theme="solid" onClick={() => setCreateOpen(true)}>
                {t('新建对账单')}
              </Button>
            )}
          </>
        }
      />

      <PurchaseReconciliationCreateDrawer
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={() => {
          setCreateOpen(false);
          setReloadKey((k) => k + 1);
        }}
      />

      {/* 驳回对账单：后端强制驳回原因非空 */}
      <Modal
        title={t('驳回对账单')}
        visible={rejectTarget !== null}
        onCancel={() => setRejectTarget(null)}
        onOk={submitReject}
        confirmLoading={rejectSaving}
        okText={t('确认驳回')}
        cancelText={t('取消')}
        width={460}
      >
        <TextArea
          placeholder={t('请填写驳回原因（必填）')}
          value={rejectReason}
          onChange={(val) => setRejectReason(val)}
          rows={3}
          maxCount={200}
          showClear
        />
      </Modal>
    </div>
  );
}

/* ==================================================================
   5. 采购结算/应付 (PurchasePayable / purchasePayableManage)【我方新增】
   对账通过后由后端生成应付单（与对账单 1:1），本页只做付款登记
   台账：分次登记付款（金额/日期/方式/流水号/凭证备注），应付状态
   （1 待付款，2 部分付款，3 已结清）由后端按登记汇总推导，前端
   不提供任何改状态入口；不接真实支付通道、不动钱。
================================================================== */
interface PurchasePayableItem {
  id?: number;
  payableSn: string;
  reconciliationSn?: string;
  vendorName?: string;
  payableAmount?: string;
  paidAmount?: string;
  unpaidAmount?: string;
  status: number; // 1 待付款，2 部分付款，3 已结清（后端推导）
  createTime?: number | string;
}

const PAY_METHOD_OPTIONS = [
  { label: '银行转账', value: 'bank' },
  { label: '微信', value: 'wechat' },
  { label: '支付宝', value: 'alipay' },
  { label: '现金', value: 'cash' },
  { label: '其他', value: 'other' },
];

function payMethodLabel(code?: string): string {
  return PAY_METHOD_OPTIONS.find((o) => o.value === code)?.label || code || '--';
}

function payableStatusTag(status: number, t: (key: string) => string) {
  if (status === 3) return <Tag color="green">{t('已结清')}</Tag>;
  if (status === 2) return <Tag color="blue">{t('部分付款')}</Tag>;
  return <Tag color="orange">{t('待付款')}</Tag>;
}

function PaymentRegisterModal({
  visible,
  payable,
  onClose,
  onSaved,
}: {
  visible: boolean;
  payable: PurchasePayableItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [amount, setAmount] = useState('');
  const [payDate, setPayDate] = useState<Date | undefined>(new Date());
  const [payMethod, setPayMethod] = useState<string>('bank');
  const [serialNo, setSerialNo] = useState('');
  const [voucherRemark, setVoucherRemark] = useState('');
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setAmount('');
    setPayDate(new Date());
    setPayMethod('bank');
    setSerialNo('');
    setVoucherRemark('');
    setRemark('');
  }, [visible]);

  const unpaidCents = payable ? Math.round(Number(payable.unpaidAmount ?? 0) * 100) : 0;

  const submit = async () => {
    if (!payable?.id) return;
    const cents = parseMoneyToMinorUnits(amount);
    if (cents === null || cents <= 0) {
      Toast.error({ content: t('请输入正确的付款金额') });
      return;
    }
    if (cents > unpaidCents) {
      Toast.error({ content: t('付款金额超过未付金额') });
      return;
    }
    if (!payDate) {
      Toast.error({ content: t('请选择付款日期') });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/supplyChain/purchasePayable/payment/create', {
        payableId: Number(payable.id),
        amount: centsToYuanText(cents),
        payDate: Math.floor(payDate.getTime() / 1000),
        payMethod,
        serialNo: serialNo.trim(),
        voucherRemark: voucherRemark.trim(),
        remark: remark.trim(),
      });
      Toast.success(t('登记成功'));
      onSaved();
    } catch (error) {
      Toast.error({ content: errMsg(error, t) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={t('登记付款')}
      visible={visible}
      onCancel={onClose}
      width={520}
      footer={
        <Space>
          <Button onClick={onClose}>{t('取消')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={submit}>
            {t('保存')}
          </Button>
        </Space>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Text type="tertiary" size="small">
          {t('应付单')} {payable?.payableSn || '--'} · {t('未付金额')} ¥{fmtYuan(payable?.unpaidAmount)}
        </Text>
        <Field label={t('付款金额(元)')} required>
          <Input
            placeholder={t('请输入付款金额')}
            value={amount}
            style={{ width: 240 }}
            onChange={(val) => setAmount(val)}
          />
        </Field>
        <Field label={t('付款日期')} required>
          <DatePicker
            type="date"
            value={payDate}
            style={{ width: 240 }}
            onChange={(date: any) => setPayDate(date ? (date instanceof Date ? date : new Date(date)) : undefined)}
          />
        </Field>
        <Field label={t('付款方式')} required>
          <Select
            style={{ width: 240 }}
            value={payMethod}
            optionList={PAY_METHOD_OPTIONS.map((o) => ({ label: t(o.label), value: o.value }))}
            onChange={(val) => setPayMethod(String(val || 'bank'))}
          />
        </Field>
        <Field label={t('流水号/凭证号')}>
          <Input
            placeholder={t('银行流水号或凭证编号')}
            value={serialNo}
            style={{ width: 320 }}
            onChange={(val) => setSerialNo(val)}
          />
        </Field>
        <Field label={t('凭证备注')}>
          <TextArea
            placeholder={t('凭证说明，如凭证存放位置、附件说明')}
            value={voucherRemark}
            rows={2}
            onChange={(val) => setVoucherRemark(val)}
          />
        </Field>
        <Field label={t('备注')}>
          <TextArea value={remark} rows={2} onChange={(val) => setRemark(val)} />
        </Field>
        <Text type="tertiary" size="small">
          {t('仅登记台账，不发起真实付款；登记后应付状态按已付汇总自动更新。')}
        </Text>
      </div>
    </Modal>
  );
}

function PayableDetailSheet({
  visible,
  payableId,
  onClose,
  onChanged,
}: {
  visible: boolean;
  payableId: number;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<any>(null);
  const [registerOpen, setRegisterOpen] = useState(false);

  const load = React.useCallback(() => {
    if (!payableId) return;
    setLoading(true);
    apiGet<any>('/supplyChain/purchasePayable/detail', { id: payableId })
      .then((res) => setDetail(res))
      .catch((error) => Toast.error({ content: errMsg(error, t) }))
      .finally(() => setLoading(false));
  }, [payableId, t]);

  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  const payments: any[] = detail?.payments || [];
  const settled = Number(detail?.status) === 3;

  return (
    <SideSheet
      title={t('应付单详情')}
      visible={visible}
      onCancel={onClose}
      width={860}
      placement="right"
      bodyStyle={{ overflowY: 'auto' }}
    >
      {loading || !detail ? (
        <Text type="tertiary">{t('加载中...')}</Text>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <SectionTitle text={t('应付信息')} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', rowGap: 8 }}>
              <Text>
                {t('应付单号')}：<span style={{ fontWeight: 600 }}>{detail.payableSn}</span>
              </Text>
              <Text>
                {t('付款状态')}：{payableStatusTag(Number(detail.status), t)}
              </Text>
              <Text>
                {t('对账单号')}：{detail.reconciliationSn || '--'}
              </Text>
              <Text>
                {t('供应商')}：{detail.vendorName || '--'}
              </Text>
              <Text>
                {t('应付金额(元)')}：{fmtYuan(detail.payableAmount)}
              </Text>
              <Text>
                {t('已付金额(元)')}：{fmtYuan(detail.paidAmount)}
              </Text>
              <Text>
                {t('未付金额(元)')}：{fmtYuan(detail.unpaidAmount)}
              </Text>
              <Text>
                {t('生成时间')}：{formatUnix(detail.createTime)}
              </Text>
            </div>
            {detail.reconciliation ? (
              <Text type="tertiary" size="small">
                {t('对账构成')}：{t('入库额')} ¥{fmtYuan(detail.reconciliation.receiptAmount)} −{' '}
                {t('退货额')} ¥{fmtYuan(detail.reconciliation.returnAmount)} = ¥
                {fmtYuan(detail.reconciliation.totalAmount)}
              </Text>
            ) : null}
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <SectionTitle text={t('付款记录')} />
              <Button
                theme="solid"
                type="primary"
                size="small"
                disabled={settled}
                onClick={() => setRegisterOpen(true)}
              >
                {t('登记付款')}
              </Button>
            </div>
            <Table
              loading={loading}
              dataSource={payments}
              rowKey={(row: any) => String(row.id)}
              pagination={false}
              empty={t('暂无付款记录')}
              columns={
                [
                  {
                    title: t('付款日期'),
                    dataIndex: 'payDate',
                    width: 110,
                    render: (val: any) => formatUnix(val, false),
                  },
                  {
                    title: t('金额(元)'),
                    dataIndex: 'amount',
                    width: 110,
                    render: (val: any) => fmtYuan(val),
                  },
                  {
                    title: t('方式'),
                    dataIndex: 'payMethod',
                    width: 100,
                    render: (val: any) => t(payMethodLabel(val)),
                  },
                  { title: t('流水号/凭证号'), dataIndex: 'serialNo', width: 150, render: (val: any) => val || '--' },
                  { title: t('凭证备注'), dataIndex: 'voucherRemark', render: (val: any) => val || '--' },
                  { title: t('登记人'), dataIndex: 'createByName', width: 100, render: (val: any) => val || '--' },
                  {
                    title: t('登记时间'),
                    dataIndex: 'createTime',
                    width: 160,
                    render: (val: any) => formatUnix(val),
                  },
                  {
                    title: t('操作'),
                    width: 80,
                    render: (_: any, record: any) => (
                      <Popconfirm
                        title={t('确认作废这条付款登记吗？作废后应付状态将按剩余登记重新计算。')}
                        onConfirm={async () => {
                          try {
                            await apiPost('/supplyChain/purchasePayable/payment/delete', {
                              id: Number(record.id),
                            });
                            Toast.success(t('已作废'));
                            load();
                            onChanged();
                          } catch (error) {
                            Toast.error({ content: errMsg(error, t) });
                          }
                        }}
                      >
                        <Button theme="borderless" type="danger" size="small">
                          {t('作废')}
                        </Button>
                      </Popconfirm>
                    ),
                  },
                ] as any
              }
            />
          </div>
        </div>
      )}

      <PaymentRegisterModal
        visible={registerOpen}
        payable={detail}
        onClose={() => setRegisterOpen(false)}
        onSaved={() => {
          setRegisterOpen(false);
          load();
          onChanged();
        }}
      />
    </SideSheet>
  );
}

export function PurchasePayable() {
  const { t } = useI18n();
  const [reloadKey, setReloadKey] = useState(0);
  const [keywordInput, setKeywordInput] = useState('');
  const [statusInput, setStatusInput] = useState('');
  const [applied, setApplied] = useState<{ keyword?: string; status?: string }>({});
  const [listKey, setListKey] = useState(0);
  const [registerTarget, setRegisterTarget] = useState<PurchasePayableItem | null>(null);
  const [detailId, setDetailId] = useState(0);
  const [detailOpen, setDetailOpen] = useState(false);

  const query = useMemo(() => {
    const q: Record<string, unknown> = { ...applied };
    const shopId = currentShopId();
    if (!isPlatformAdmin() && shopId) q.shopId = Number(shopId);
    return q;
  }, [applied]);

  const applyFilters = () => {
    setApplied({
      keyword: keywordInput.trim() || undefined,
      status: statusInput || undefined,
    });
    setListKey((k) => k + 1);
  };

  const resetFilters = () => {
    setKeywordInput('');
    setStatusInput('');
    setApplied({});
    setListKey((k) => k + 1);
  };

  const columns: ColumnConfig<PurchasePayableItem>[] = [
    {
      title: t('应付单号'),
      dataIndex: 'payableSn',
      width: 200,
      render: (val: any) => <span style={{ fontWeight: 600 }}>{val}</span>,
    },
    {
      title: t('对账单号'),
      dataIndex: 'reconciliationSn',
      width: 190,
      render: (val: any) => val || '--',
    },
    {
      title: t('供应商'),
      dataIndex: 'vendorName',
      width: 150,
      render: (val: any) => val || '--',
    },
    {
      title: t('应付金额(元)'),
      dataIndex: 'payableAmount',
      width: 120,
      render: (val: any) => fmtYuan(val),
    },
    {
      title: t('已付金额(元)'),
      dataIndex: 'paidAmount',
      width: 120,
      render: (val: any) => fmtYuan(val),
    },
    {
      title: t('未付金额(元)'),
      dataIndex: 'unpaidAmount',
      width: 120,
      render: (val: any) => fmtYuan(val),
    },
    {
      title: t('付款状态'),
      dataIndex: 'status',
      width: 110,
      render: (val: any) => payableStatusTag(Number(val), t),
    },
    {
      title: t('生成时间'),
      dataIndex: 'createTime',
      width: 170,
      render: (val: any) => formatUnix(val),
    },
    {
      title: t('操作'),
      width: 170,
      render: (_: any, record: PurchasePayableItem) => (
        <Space>
          <Button
            theme="borderless"
            type="primary"
            size="small"
            onClick={() => {
              setDetailId(Number(record.id ?? 0));
              setDetailOpen(true);
            }}
          >
            {t('详情')}
          </Button>
          {Number(record.status) !== 3 ? (
            <Button
              theme="borderless"
              type="primary"
              size="small"
              onClick={() => setRegisterTarget(record)}
            >
              {t('登记付款')}
            </Button>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <ListPage<PurchasePayableItem>
        key={`${reloadKey}-${listKey}`}
        api="/supplyChain/purchasePayable/list"
        rowKey={(row) => String(row.id ?? '')}
        columns={columns}
        query={query}
        toolbarExtra={
          <>
            <Input
              prefix={<IconSearch />}
              placeholder={t('输入应付单号/对账单号/供应商')}
              value={keywordInput}
              showClear
              style={{ width: 240 }}
              onChange={(val) => setKeywordInput(val)}
              onEnterPress={applyFilters}
            />
            <Select
              placeholder={t('付款状态')}
              style={{ width: 140 }}
              value={statusInput || undefined}
              optionList={[
                { label: t('全部'), value: '' },
                { label: t('待付款'), value: '1' },
                { label: t('部分付款'), value: '2' },
                { label: t('已结清'), value: '3' },
              ]}
              onChange={(val) => setStatusInput(val === undefined || val === null ? '' : String(val))}
            />
            <Button type="primary" theme="solid" icon={<IconSearch />} onClick={applyFilters}>
              {t('搜索')}
            </Button>
            <Button onClick={resetFilters}>{t('重置')}</Button>
          </>
        }
      />

      <PaymentRegisterModal
        visible={!!registerTarget}
        payable={registerTarget}
        onClose={() => setRegisterTarget(null)}
        onSaved={() => {
          setRegisterTarget(null);
          setReloadKey((k) => k + 1);
        }}
      />

      <PayableDetailSheet
        visible={detailOpen}
        payableId={detailId}
        onClose={() => setDetailOpen(false)}
        onChanged={() => setReloadKey((k) => k + 1)}
      />
    </div>
  );
}
