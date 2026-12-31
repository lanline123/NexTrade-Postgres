import { useEffect, useRef, useState } from 'react';
import {
  Avatar,
  Button,
  Popover,
  Empty,
  Input,
  InputNumber,
  Modal,
  Radio,
  RadioGroup,
  Select,
  Space,
  Spin,
  Switch,
  Tag,
  TextArea,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { IconSearch } from '@douyinfe/semi-icons';
import { apiGet, apiPost } from '../api';
import { formatMoney } from '../framework/valueFormat';
import RegionSelect from '../components/RegionSelect';
import { useI18n } from '../i18n';

import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, CircleHelp, LayoutGrid, List, Minus, Package, Plus, ShoppingBag, Trash2, UserRound } from 'lucide-react';
import './proxy-shopping.css';

const { Text } = Typography;

interface ProxyUser {
  userId: number;
  username?: string;
  nickname?: string;
  mobile?: string;
  balance?: number;
  avatar?: string;
}

interface ProxyProduct {
  productId: number;
  productName?: string;
  productSn?: string;
  picUrl?: string;
  picThumb?: string;
  productPrice?: number;
  productStock?: number;
  isTimeDiscount?: number;
}

interface ProxyCartItem {
  cartId: number;
  productId?: number;
  productName?: string;
  productSn?: string;
  picThumb?: string;
  price?: number;
  quantity?: number;
  subtotal?: number;
  skuData?: unknown;
  skuId?: number;
}

interface SkuRow {
  skuId: number;
  skuValue?: string;
  skuSn?: string;
  skuPrice?: number | string;
  skuStock?: number;
  isEnabled?: number;
}

interface CheckPaymentType {
  payTypeId?: number;
  name?: string;
  [key: string]: any;
}

interface CheckAddress {
  addressId?: number;
  contact?: string;
  mobile?: string;
  address?: string;
  regionNames?: string;
  isSelected?: number;
  [key: string]: any;
}

interface CheckCoupon {
  id?: number;
  couponId?: number;
  couponName?: string;
  couponPrice?: number | string;
  fullPrice?: number | string;
  [key: string]: any;
}

interface PickupRow {
  pickupId?: number;
  pickupName?: string;
  address?: string;
  mobile?: string;
  [key: string]: any;
}

/**
 * 生成下单幂等键（我方新增）：一次代客下单意图一个键，重复提交/
 * 超时重试共用；服务端同键只建一单、重复提交返回原单。
 */
const newIdempotencyKey = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });

function skuLabel(data: unknown): string {
  if (typeof data === 'string') {
    if (!/^[\[{]/.test(data.trim())) return data;
    try { return skuLabel(JSON.parse(data)); } catch { return ''; }
  }
  if (Array.isArray(data)) return data.map(skuLabel).filter(Boolean).join(' / ');
  if (!data || typeof data !== 'object') return '';
  const row = data as Record<string, unknown>;
  return String(row.skuValue ?? row.attrValue ?? row.value ?? '');
}

const flattenCart = (payload: any): ProxyCartItem[] => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.list)) return payload.list;
  if (Array.isArray(payload?.cartList)) {
    return payload.cartList.flatMap((store: any) =>
      Array.isArray(store?.carts) ? store.carts : Array.isArray(store?.items) ? store.items : [],
    );
  }
  return [];
};

/** 代客下单：对应旧版 order/proxyShopping/Index.vue + CheckPanel.vue。
 * 已实现：会员选择、商品列表、SKU 规格弹窗（多规格商品加购）、购物车（数量/改价）、
 * 结算页（地址管理新增/编辑、配送方式、自提点选择、支付方式、优惠券选择、
 * 积分/余额抵扣、改价、订单备注）。 */
export default function ProxyShopping() {
  const { t } = useI18n();
  const [step, setStep] = useState<'index' | 'check'>('index');
  const [user, setUser] = useState<ProxyUser | null>(null);
  const [userDialogOpen, setUserDialogOpen] = useState(false);
  const [userKeyword, setUserKeyword] = useState('');
  const [userList, setUserList] = useState<ProxyUser[]>([]);
  const [products, setProducts] = useState<ProxyProduct[]>([]);
  const [productTotal, setProductTotal] = useState(0);
  const [productPage, setProductPage] = useState(1);
  const [productKeyword, setProductKeyword] = useState('');
  const [productLoading, setProductLoading] = useState(false);
  const [cartItems, setCartItems] = useState<ProxyCartItem[]>([]);
  const [cartLoading, setCartLoading] = useState(false);
  const [checkData, setCheckData] = useState<any>(null);
  const [checkFailed, setCheckFailed] = useState(false);
  const [checkLoading, setCheckLoading] = useState(false);
  const [addressId, setAddressId] = useState<number | undefined>();
  const [deliveryType, setDeliveryType] = useState<number | undefined>();
  const [payTypeId, setPayTypeId] = useState<number | undefined>();
  const [buyerNote, setBuyerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  /** 下单幂等键（我方新增）：进入页面生成，下单成功后换新键 */
  const idempotencyKeyRef = useRef(newIdempotencyKey());
  // SKU 规格弹窗（对应旧版 ProductSpecPop）
  const [specTarget, setSpecTarget] = useState<ProxyProduct | null>(null);
  const [specRows, setSpecRows] = useState<SkuRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [compact, setCompact] = useState(false);
  const [userLoading, setUserLoading] = useState(false);
  const [productError, setProductError] = useState(false);
  const [cartError, setCartError] = useState(false);
  const [addressList, setAddressList] = useState<CheckAddress[]>([]);
  const [fallbackPayments, setFallbackPayments] = useState<CheckPaymentType[]>([]);
  const productRequest = useRef(0);
  const userRequest = useRef(0);
  const cartRequest = useRef(0);
  const locked = busy || cartLoading || submitting || checkLoading;
  const [specSkuId, setSpecSkuId] = useState<number | undefined>();
  const [specNumber, setSpecNumber] = useState(1);
  // 行改价（对应旧版 AlterPriceDrawer）
  const [priceTarget, setPriceTarget] = useState<ProxyCartItem | null>(null);
  const [priceValue, setPriceValue] = useState<number>(0);
  // 抵扣
  const [usePoint, setUsePoint] = useState(0);
  const [useBalance, setUseBalance] = useState<number>(0);
  // 优惠券
  const [selectedCouponIds, setSelectedCouponIds] = useState<number[]>([]);
  // 自提
  const [pickupRows, setPickupRows] = useState<PickupRow[]>([]);
  const [pickupId, setPickupId] = useState<number | undefined>();
  const [pickupContactName, setPickupContactName] = useState('');
  const [pickupContactMobile, setPickupContactMobile] = useState('');
  // 跨店履约（我方新增）：候选门店与所选履约店（undefined = 本店履约）
  const [fulfillCandidates, setFulfillCandidates] = useState<any[]>([]);
  const [fulfillShopId, setFulfillShopId] = useState<number | undefined>();
  // 履约方式（二期接单大厅）：0 = 指定门店（一期）/ 1 = 接单大厅
  // （提交后进待接单池、由门店抢单或派单；与指定门店互斥）
  const [fulfillMode, setFulfillMode] = useState(0);
  const isCrossFulfill =
    fulfillMode === 0 &&
    fulfillShopId != null &&
    fulfillCandidates.some((c) => Number(c.shopId) === fulfillShopId && !c.isSelf);
  // 地址编辑（对应旧版地址新增/编辑表单）
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [addressEditing, setAddressEditing] = useState<CheckAddress | null>(null);
  const [addressForm, setAddressForm] = useState<{ contact: string; mobile: string; address: string; regionId?: number | string }>({
    contact: '',
    mobile: '',
    address: '',
  });
  const [addressSaving, setAddressSaving] = useState(false);

  const loadUserList = (keyword = '') => {
    const seq = ++userRequest.current;
    setUserLoading(true);
    apiGet<{ records?: ProxyUser[]; list?: ProxyUser[] }>('/proxyShopping/user/list', {
      page: 1, size: 20, keyword,
    }).then(result => {
      if (seq === userRequest.current) setUserList(result.records || result.list || []);
    }).catch(error => {
      if (seq === userRequest.current) Toast.error({ content: error.message });
    }).finally(() => {
      if (seq === userRequest.current) setUserLoading(false);
    });
  };

  const openUserDialog = () => {
    setUserKeyword('');
    setUserDialogOpen(true);
  };

  useEffect(() => {
    if (!userDialogOpen) return;
    setUserList([]);
    setUserLoading(true);
    const timer = window.setTimeout(() => loadUserList(userKeyword.trim()), userKeyword ? 300 : 0);
    return () => { window.clearTimeout(timer); userRequest.current++; };
  }, [userKeyword, userDialogOpen]);

  const pageSize = 12;
  const loadProducts = (page = 1, keyword = productKeyword.trim()) => {
    const seq = ++productRequest.current;
    setProductLoading(true);
    setProductError(false);
    apiPost('/proxyShopping/product/getProduct', { page, size: pageSize, keyword, userId: user?.userId })
      .then((result: any) => {
        if (seq !== productRequest.current) return;
        const records = result?.records || result?.list || [];
        setProducts(records);
        setProductTotal(Number(result?.total ?? records.length));
        setProductPage(page);
      })
      .catch(() => {
        if (seq === productRequest.current) setProductError(true);
      })
      .finally(() => {
        if (seq === productRequest.current) setProductLoading(false);
      });
  };

  const loadCart = async () => {
    if (!user) return;
    const seq = ++cartRequest.current;
    setCartLoading(true);
    setCartError(false);
    try {
      const result = await apiPost('/proxyShopping/cart/list', { userId: user.userId });
      if (seq !== cartRequest.current) return;
      const rows = flattenCart(result);
      setCartItems(rows);
      return rows;
    } catch {
      if (seq === cartRequest.current) {
        setCartItems([]);
        setCartError(true);
      }
    } finally {
      if (seq === cartRequest.current) setCartLoading(false);
    }
  };

  useEffect(() => {
    setProductLoading(true);
    const timer = window.setTimeout(() => loadProducts(), productKeyword ? 300 : 0);
    return () => { window.clearTimeout(timer); productRequest.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.userId, productKeyword]);

  useEffect(() => {
    if (user) loadCart();
    return () => { cartRequest.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.userId]);

  /** 选择商品：多规格先弹规格弹窗（对齐旧版 ProductSpecPop），单规格直接加购。 */
  const chooseProduct = async (product: ProxyProduct) => {
    if (!user) {
      openUserDialog();
      return;
    }
    if (locked || product.isTimeDiscount === 1) return;
    setBusy(true);
    try {
      const result = await apiGet<{ records?: SkuRow[] }>('/product/product/skuList', {
        id: product.productId,
        page: 1,
        size: 100,
      });
      const skus = (result?.records || []).filter((item) => Number(item.skuId || 0) > 0 && Number(item.isEnabled ?? 1) !== 0);
      if ((result?.records?.length && !skus.length) || (skus.length === 1 && Number(skus[0].skuStock ?? 1) <= 0)) {
        Toast.warning({ content: t('暂无可售规格') });
        return;
      }
      if (skus.length > 1) {
        setSpecTarget(product);
        setSpecRows(skus);
        setSpecSkuId(undefined);
        setSpecNumber(1);
        return;
      }
      await addToCart(product, skus[0]?.skuId);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('规格加载失败') });
    } finally {
      setBusy(false);
    }
  };

  const addToCart = async (product: ProxyProduct, skuId?: number, number = 1) => {
    if (!user) {
      Toast.warning({ content: t('请先选择下单会员') });
      return;
    }
    setBusy(true);
    try {
      await apiPost('/proxyShopping/cart/addToCart', {
        userId: user.userId,
        id: product.productId,
        number,
        skuId,
      });
      setSpecTarget(null);
      await loadCart();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加入失败') });
    } finally {
      setBusy(false);
    }
  };

  const updateQty = async (item: ProxyCartItem, quantity: number) => {
    setBusy(true);
    try {
      await apiPost('/proxyShopping/cart/updateItem', {
        cartId: item.cartId,
        data: { quantity },
      });
      await loadCart();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('更新失败') });
    } finally {
      setBusy(false);
    }
  };

  const removeCart = async (item: ProxyCartItem) => {
    setBusy(true);
    try {
      await apiPost('/proxyShopping/cart/removeItem', {
        userId: user?.userId,
        cartIds: [item.cartId],
      });
      await loadCart();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('移除失败') });
    } finally {
      setBusy(false);
    }
  };

  /** 行改价（对齐旧版 AlterPriceDrawer：一口价改价，走 check/changePrice）。 */
  const submitChangePrice = async () => {
    if (!user || !priceTarget) return;
    setBusy(true);
    try {
      await apiPost('/proxyShopping/order/check/changePrice', {
        userId: user.userId,
        isCartList: true,
        useChangePrice: true,
        cartChangePrices: [
          {
            cartId: priceTarget.cartId,
            skuId: priceTarget.skuId ?? 0,
            productId: priceTarget.productId,
            originalPrice: Number(priceTarget.price || 0) * Number(priceTarget.quantity || 1),
            changePriceValue: Number(priceValue || 0),
          },
        ],
      });
      const refreshed = await loadCart();
      const changed = refreshed?.find(row => row.cartId === priceTarget.cartId);
      if (changed && Math.abs(lineTotal(changed) - priceValue) < 0.005) {
        setPriceTarget(null);
      } else {
        Toast.warning({ content: t('商品小计未更新，请核对改价结果') });
      }
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('改价失败') });
    } finally {
      setBusy(false);
    }
  };


  /** 结算/更新（对齐旧版 check/update：地址/配送/支付/抵扣/自提 一次性提交并刷新 VO）。 */
  const updateCheck = async (patch: Record<string, any>, silent = false) => {
    if (!user || !checkData) return;
    if (!silent) setCheckLoading(true);
    try {
      const result = await apiPost<any>('/proxyShopping/order/check/update', {
        userId: user.userId,
        flowType: 15,
        selectFrom: 2,
        addressId,
        deliveryType,
        payTypeId,
        usePoint,
        useBalance,
        selectUserCouponIds: selectedCouponIds,
        pickupId: deliveryType === 2 ? pickupId : undefined,
        pickupContactName: deliveryType === 2 ? pickupContactName : undefined,
        pickupContactMobile: deliveryType === 2 ? pickupContactMobile : undefined,
        fulfillShopId: fulfillShopId || undefined,
        buyerNote,
        ...patch,
      });
      if (result) setCheckData(result);
      setCheckFailed(!result);
    } catch (error) {
      setCheckFailed(true);
      if (!silent) Toast.error({ content: error instanceof Error ? error.message : t('更新失败') });
    } finally {
      if (!silent) setCheckLoading(false);
    }
  };

  /** 更新优惠券（对齐旧版 updateCoupon）。 */
  const applyCoupon = async (ids: number[]) => {
    if (!user) return;
    setCheckLoading(true);
    try {
      const result = await apiPost<any>('/proxyShopping/order/check/updateCoupon', {
        userId: user.userId,
        flowType: 15,
        selectFrom: 3,
        selectUserCouponIds: ids,
        deliveryType,
        addressId,
        payTypeId,
        usePoint,
        useBalance,
        fulfillShopId: fulfillShopId || undefined,
        buyerNote,
      });
      if (result) setCheckData(result);
      setCheckFailed(!result);
    } catch (error) {
      setCheckFailed(true);
      Toast.error({ content: error instanceof Error ? error.message : t('优惠券更新失败') });
    } finally {
      setCheckLoading(false);
    }
  };

  const loadPickups = async () => {
    try {
      const result = await apiGet<any>('/proxyShopping/order/check/pickupList', { page: 1, size: 50 });
      setPickupRows(Array.isArray(result) ? result : result?.records || result?.list || []);
    } catch {
      setPickupRows([]);
    }
  };

  /** 跨店履约候选（我方新增）：开关关闭/平台视角时后端返回空列表，区块不渲染。 */
  const loadFulfillCandidates = async (addrId?: number) => {
    try {
      const res = await apiGet<any>('/proxyShopping/order/check/fulfillCandidates', {
        addressId: addrId,
      });
      setFulfillCandidates(Array.isArray(res) ? res : []);
    } catch {
      setFulfillCandidates([]);
    }
  };

  const fetchAddresses = async () => {
    const data = await apiPost<any>('/proxyShopping/address/list', { userId: user?.userId, page: 1, size: 100 });
    const rows: CheckAddress[] = Array.isArray(data) ? data : data?.records || data?.list || [];
    setAddressList(rows);
    return rows;
  };

  const goCheck = () => {
    if (!user || !cartItems.length) return;
    setFulfillShopId(undefined);
    setFulfillMode(0);
    setCheckFailed(false);
    setCheckData(null);
    setAddressList([]);
    setFallbackPayments([]);
    setStep('check');
    setCheckLoading(true);
    apiPost<any>('/proxyShopping/order/check/index', { userId: user.userId, flowType: 15, selectFrom: 1 })
      .then(async (result) => {
        setCheckData(result);
        setUsePoint(0);
        setUseBalance(0);
        setSelectedCouponIds([]);
        const addresses: CheckAddress[] = result?.addressList || result?.addressInfo?.list || await fetchAddresses();
        setAddressList(addresses);
        const selected = addresses.find((item) => item.isSelected === 1) || addresses[0];
        setAddressId(selected?.addressId);
        loadFulfillCandidates(selected?.addressId);
        setDeliveryType(Number(result?.deliveryOption?.deliveryType || 1));
        let payments: CheckPaymentType[] = result?.paymentTypes || [];
        if (!payments.length) {
          // check/index 未携带支付方式时，按 flowType 显式获取
          try {
            const res = await apiGet<any>(
              '/proxyShopping/order/check/getAvailablePaymentType',
              { flowType: Number(result?.flowType ?? 15) },
            );
            payments = Array.isArray(res) ? res : res?.paymentTypes || [];
          } catch {
            payments = [];
          }
        }
        setFallbackPayments(payments);
        const first = payments.find(pay => pay.isShow !== false && pay.isShow !== 0 && !pay.disabled);
        setPayTypeId(first ? Number(first.payTypeId ?? first.typeId ?? first.payType) : undefined);
        const coupons = result?.couponList?.enableCoupons || result?.coupon_list?.enableCoupons || [];
        const defaultIds = result?.selectUserCouponIds || result?.select_user_coupon_ids || [];
        if (defaultIds.length) setSelectedCouponIds(defaultIds.map(Number));
        else if (coupons.length && result?.useDefaultCouponIds === 1) setSelectedCouponIds([Number(coupons[0].id)]);
        if (Number(result?.deliveryOption?.deliveryType) === 2) loadPickups();
      })
      .catch((error) => {
        Toast.error({ content: error.message });
        setStep('index');
      })
      .finally(() => setCheckLoading(false));
  };

  const submitOrder = async () => {
    if (!user) return;
    setSubmitting(true);
    try {
      const result = await apiPost<{ orderId?: number; orderSn?: string }>(
        '/proxyShopping/order/check/submit',
        {
          userId: user.userId,
          flowType: 15,
          selectFrom: 4,
          addressId,
          deliveryType,
          payTypeId,
          buyerNote,
          usePoint,
          useBalance,
          selectUserCouponIds: selectedCouponIds,
          pickupId: deliveryType === 2 ? pickupId : undefined,
          pickupContactName: deliveryType === 2 ? pickupContactName : undefined,
          pickupContactMobile: deliveryType === 2 ? pickupContactMobile : undefined,
          fulfillShopId: fulfillMode === 1 ? undefined : fulfillShopId || undefined,
          fulfillMode: fulfillMode === 1 ? 1 : undefined,
          idempotencyKey: idempotencyKeyRef.current,
        },
      );
      // 本单意图已达成：换新键，下一单代客下单视为新意图
      idempotencyKeyRef.current = newIdempotencyKey();
      Toast.success({
        content: result?.orderSn
          ? t('下单成功：{orderSn}', { orderSn: result.orderSn })
          : t('下单成功'),
      });
      setStep('index');
      setCheckData(null);
      setFulfillShopId(undefined);
      setFulfillMode(0);
      setFulfillCandidates([]);
      setPickupId(undefined);
      setPickupContactName('');
      setPickupContactMobile('');
      setBuyerNote('');
      setSelectedCouponIds([]);
      setUsePoint(0);
      setUseBalance(0);
      loadCart();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('下单失败') });
    } finally {
      setSubmitting(false);
    }
  };

  const saveAddress = async () => {
    if (!user) return;
    if (!addressForm.contact.trim() || !addressForm.mobile.trim() || !addressForm.address.trim()) {
      Toast.warning({ content: t('请完整填写联系人 / 手机号 / 地址') });
      return;
    }
    setAddressSaving(true);
    try {
      const payload = {
        userId: user.userId,
        consignee: addressForm.contact.trim(),
        mobile: addressForm.mobile.trim(),
        address: addressForm.address.trim(),
        regionIds: addressForm.regionId && addressForm.regionId !== addressEditing?.regionIds?.at(-1)
          ? [Number(addressForm.regionId)] : addressEditing?.regionIds,
      };
      if (addressEditing?.addressId) {
        await apiPost('/proxyShopping/address/update', { ...payload, addressId: addressEditing.addressId });
      } else {
        await apiPost('/proxyShopping/address/create', payload);
      }
      Toast.success({ content: t('保存成功') });
      setAddressModalOpen(false);
      const rows = await fetchAddresses();
      const next = addressId ?? rows[0]?.addressId;
      setAddressId(next);
      await updateCheck({ addressId: next });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setAddressSaving(false);
    }
  };

  const addresses = addressList;
  const payments: CheckPaymentType[] = (checkData?.paymentTypes?.length ? checkData.paymentTypes : fallbackPayments)
    .filter((pay: CheckPaymentType) => pay.isShow !== false && pay.isShow !== 0)
    .map((pay: CheckPaymentType) => ({ ...pay, payTypeId: pay.payTypeId ?? pay.typeId ?? pay.payType, name: pay.name || pay.typeName }));
  const coupons: CheckCoupon[] = checkData?.couponList?.enableCoupons || checkData?.coupon_list?.enableCoupons || [];
  const totalInfo = checkData?.total || {};
  const availablePoints = Number(checkData?.availablePoints ?? checkData?.available_points ?? 0);
  const balanceUsable = Number(user?.balance ?? 0) > 0;
  const cartChangePrice = checkData?.hasChangePrice === true || checkData?.has_change_price === true;

  const checking = step === 'check';
  const pages = Math.max(1, Math.ceil(productTotal / pageSize));
  const lineTotal = (item: ProxyCartItem) => Number(item.subtotal ?? Number(item.price || 0) * Number(item.quantity || 1));
  const lines = checking && Array.isArray(checkData?.cartList) ? flattenCart(checkData) : cartItems;
  const cartCount = lines.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const subtotal = lines.reduce((sum, item) => sum + lineTotal(item), 0);
  const due = totalInfo.unpaidAmount ?? checkData?.payAmount ?? totalInfo.totalAmount;
  const stock = specRows.find(row => row.skuId === specSkuId)?.skuStock;

  return (
    <div className="proxy-shopping ps-desk" data-widget="proxy-shopping-flow">
      <div className="ps-panel ps-member">
        <div className="ps-identity">
          <Avatar size="default" src={user?.avatar || undefined}>
            {user ? (user.nickname || user.username || '?').slice(0, 1) : <UserRound size={20} />}
          </Avatar>
          <div>
            <strong>{user ? user.nickname || user.username || user.mobile : t('下单会员')}</strong>
            <small>{user ? <>{user.mobile} · {t('余额')} {formatMoney(user.balance)}</> : t('选择会员后即可添加商品')}</small>
          </div>
          {!checking && <Button theme={user ? 'light' : 'solid'} disabled={locked} onClick={openUserDialog}>
            {user ? t('切换会员') : t('选择会员')}
          </Button>}
        </div>
        <div className="ps-progress">
          <span className="ps-active"><i>{checking ? <Check size={14} /> : 1}</i>{t('挑选商品')}</span>
          <span className={checking ? 'ps-active' : ''}><i>2</i>{t('确认订单')}</span>
        </div>
        <Popover trigger="click" position="bottomRight" content={
          <div className="ps-tips">
            <strong>{t('下单须知')}</strong>
            <p>{t('代客下单的金额可能与会员自行下单不同。可在已选商品中改价，提交前请核对实付金额。')}</p>
            {t('虚拟商品、卡密商品、付费内容和礼品卡需单独购买。')}
          </div>
        }>
          <button type="button" className="ps-help" aria-label={t('下单须知')}><CircleHelp size={17} />{t('下单须知')}</button>
        </Popover>
      </div>
      <div className="ps-layout">
        {!checking ? (
          <section className="ps-panel ps-catalog">
            <div className="ps-bar">
              <strong>{t('商品库')} <small>{productTotal}</small></strong>
              <Input prefix={<IconSearch />} showClear placeholder={t('搜索商品名称或编码')} value={productKeyword} onChange={setProductKeyword} />
              <div className="ps-toggle">
                <button aria-pressed={!compact} aria-label={t('网格视图')} onClick={() => setCompact(false)}><LayoutGrid size={16} /></button>
                <button aria-pressed={compact} aria-label={t('列表视图')} onClick={() => setCompact(true)}><List size={17} /></button>
              </div>
            </div>
            <Spin spinning={productLoading}>
              <div className={compact ? 'ps-products ps-list' : 'ps-products'}>
                {!productError && products.map(product => {
                  const unavailable = product.isTimeDiscount === 1 || Number(product.productStock ?? 1) <= 0;
                  const src = product.picThumb || product.picUrl;
                  return (
                    <button className="ps-product" key={product.productId} title={product.productName}
                      disabled={locked || productLoading || unavailable} onClick={() => chooseProduct(product)}>
                      <span className="ps-picture"><Package size={28} />{src && <img loading="lazy" src={src} alt="" onError={e => { e.currentTarget.hidden = true; }} />}</span>
                      <span className="ps-description">
                        <b>{product.productName || product.productSn}</b>
                        <small>{compact && product.productSn && product.productSn + ' · '}
                          {product.isTimeDiscount === 1 ? t('限时折扣商品不可选') : unavailable ? t('已售罄') : t('库存 {n}', { n: product.productStock ?? '—' })}
                        </small>
                      </span>
                      <span className="ps-price">{formatMoney(product.productPrice)}{!unavailable && <i><Plus size={16} /></i>}</span>
                    </button>
                  );
                })}
                {(productError || !products.length) && !productLoading && (
                  <div className="ps-empty">
                    <Package size={32} />
                    {productError ? t('商品加载失败') : productKeyword ? t('没有匹配的商品') : t('暂无商品')}
                    {productError ? <Button onClick={() => loadProducts()}>{t('重新加载')}</Button>
                      : productKeyword && <Button onClick={() => setProductKeyword('')}>{t('清空搜索')}</Button>}
                  </div>
                )}
              </div>
            </Spin>
            {pages > 1 && !productError && <div className="ps-pages">
              <Button aria-label={t('上一页')} disabled={productLoading || productPage <= 1} icon={<ChevronLeft size={16} />} onClick={() => loadProducts(productPage - 1)} />
              {productPage} / {pages}
              <Button aria-label={t('下一页')} disabled={productLoading || productPage >= pages} icon={<ChevronRight size={16} />} onClick={() => loadProducts(productPage + 1)} />
            </div>}
          </section>
        ) : (
          <section className="ps-panel ps-settings">
            <div className="ps-bar">
              <strong>{t('确认订单信息')}</strong>
              <Button theme="borderless" disabled={locked} icon={<ArrowLeft size={15} />} onClick={() => setStep('index')}>{t('返回修改商品')}</Button>
            </div>
            <Spin spinning={checkLoading}>
            <div className="proxy-check-grid">
              <div className="proxy-check-section">
                <Text strong>{t('收货地址')}</Text>
                {addresses.length ? (
                  <RadioGroup value={addressId} onChange={(e) => { const next = Number(e.target.value); setAddressId(next); loadFulfillCandidates(next); updateCheck({ addressId: next }); }}>
                    {addresses.map((addr) => (
                      <Radio key={addr.addressId} value={Number(addr.addressId)}>
                        {addr.consignee || addr.contact} {addr.mobile}（
                        {Array.isArray(addr.regionNames) ? addr.regionNames.join(' ') : addr.regionNames}
                        {addr.address || ''}）
                      </Radio>
                    ))}
                  </RadioGroup>
                ) : (
                  <Text type="tertiary">{t('该会员暂无收货地址')}</Text>
                )}
                <Space style={{ marginTop: 8 }}>
                  <Button
                    size="small"
                    onClick={() => {
                      setAddressEditing(null);
                      setAddressForm({ contact: user?.nickname || '', mobile: user?.mobile || '', address: '' });
                      setAddressModalOpen(true);
                    }}
                  >
                    {t('新增地址')}
                  </Button>
                  {addresses.filter(addr => addr.addressId === addressId).map((addr) => (
                    <Button
                      key={`edit-${addr.addressId}`}
                      size="small"
                      theme="borderless"
                      onClick={() => {
                        setAddressEditing(addr);
                        setAddressForm({ regionId: addr.regionIds?.at(-1), contact: addr.consignee || addr.contact || '', mobile: addr.mobile || '', address: addr.address || '' });
                        setAddressModalOpen(true);
                      }}
                    >
                      {t('编辑所选地址')}
                    </Button>
                  ))}
                </Space>
              </div>
              {fulfillCandidates.some((c) => !c.isSelf) && (
                <div className="proxy-check-section">
                  <Text strong>{t('履约门店')}</Text>
                  <div style={{ margin: '8px 0' }}>
                    <RadioGroup
                      value={fulfillMode}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        setFulfillMode(next);
                        if (next === 1) {
                          setFulfillShopId(undefined);
                          updateCheck({ fulfillShopId: undefined });
                        }
                      }}
                    >
                      <Radio value={0}>{t('指定门店')}</Radio>
                      <Radio value={1}>{t('接单大厅')}</Radio>
                    </RadioGroup>
                  </div>
                  {fulfillMode === 0 && (
                    <Select
                      style={{ width: 360 }}
                      value={fulfillShopId ?? 0}
                      optionList={[
                        { label: t('本店履约'), value: 0 },
                        ...fulfillCandidates
                          .filter((c) => !c.isSelf)
                          .map((c) => ({
                            label: `${c.shopTitle || ''}${
                              c.distanceMeters != null
                                ? `（${(Number(c.distanceMeters) / 1000).toFixed(1)} km）`
                                : ''
                            }${c.recommended ? ` · ${t('推荐')}` : ''}`,
                            value: Number(c.shopId),
                          })),
                      ]}
                      onChange={(next: any) => {
                        const id = Number(next) || undefined;
                        setFulfillShopId(id);
                        updateCheck({ fulfillShopId: id });
                      }}
                    />
                  )}
                  {fulfillMode === 1 && (
                    <Text type="tertiary" style={{ display: 'block' }}>
                      {t('订单提交后进入接单大厅，由同体系门店抢单或派单履约；价格按下单店口径，订单完成后按平台三方比例分成（接单大厅需在订单设置中开启）')}
                    </Text>
                  )}
                  {isCrossFulfill && (
                    <Text type="warning" style={{ display: 'block', marginTop: 6 }}>
                      {t('跨店履约：价格以履约门店为准，不可改价；订单完成后按平台三方比例分成')}
                    </Text>
                  )}
                </div>
              )}
              <div className="proxy-check-section">
                <Text strong>{t('配送方式')}</Text>
                <RadioGroup
                  value={deliveryType}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setDeliveryType(next);
                    if (next === 2 && pickupRows.length === 0) loadPickups();
                    updateCheck({ deliveryType: next });
                  }}
                >
                  <Radio value={1}>{t('物流快递')}</Radio>
                  <Radio value={2}>{t('到店自提')}</Radio>
                  <Radio value={3}>{t('同城配送')}</Radio>
                </RadioGroup>
                {/* 自提点与自提联系人（对齐旧版 CheckPanel pickupList/pickupContact） */}
                {Number(deliveryType) === 2 && (
                  <div style={{ marginTop: 8 }}>
                    <Select
                      style={{ width: 320 }}
                      placeholder={t('请选择自提点')}
                      value={pickupId}
                      optionList={pickupRows.map((row) => ({
                        label: `${row.pickupName || row.shopTitle || row.name || ''}（${row.address || ''}）`,
                        value: Number(row.pickupId ?? row.shopId ?? row.id),
                      }))}
                      onChange={(next: any) => {
                        setPickupId(Number(next));
                        updateCheck({ pickupId: Number(next) });
                      }}
                    />
                    <Space style={{ marginTop: 8 }} wrap>
                      <Input
                        style={{ width: 150 }}
                        placeholder={t('自提联系人')}
                        value={pickupContactName}
                        onChange={setPickupContactName}
                        onBlur={() => updateCheck({ pickupContactName }, true)}
                      />
                      <Input
                        style={{ width: 170 }}
                        placeholder={t('自提联系电话')}
                        value={pickupContactMobile}
                        onChange={setPickupContactMobile}
                        onBlur={() => updateCheck({ pickupContactMobile }, true)}
                      />
                    </Space>
                  </div>
                )}
              </div>
              <div className="proxy-check-section">
                <Text strong>{t('支付方式')}</Text>
                {payments.length ? (
                  <RadioGroup value={payTypeId} onChange={(e) => { const next = Number(e.target.value); setPayTypeId(next); updateCheck({ payTypeId: next }); }}>
                    {payments.map((pay) => (
                      <Radio disabled={Boolean(pay.disabled)} key={pay.payTypeId ?? pay.name} value={Number(pay.payTypeId ?? 0)}>
                        {pay.name || t('支付方式{n}', { n: pay.payTypeId ?? '' })}
                      </Radio>
                    ))}
                  </RadioGroup>
                ) : (
                  <Text type="tertiary">{t('无可用支付方式')}</Text>
                )}
              </div>
              <div className="proxy-check-section">
                <Text strong>{t('优惠券')}</Text>
                {coupons.length ? (
                  <RadioGroup
                    value={selectedCouponIds[0] ?? 0}
                    onChange={(e) => {
                      const id = Number(e.target.value);
                      const ids = id > 0 ? [id] : [];
                      setSelectedCouponIds(ids);
                      applyCoupon(ids);
                    }}
                  >
                    <Radio value={0}>{t('不使用优惠券')}</Radio>
                    {coupons.map((coupon) => (
                      <Radio key={coupon.id ?? coupon.couponId} value={Number(coupon.id ?? coupon.couponId ?? 0)}>
                        {coupon.couponName || t('优惠券')}
                        {coupon.couponPrice != null ? `（- ${formatMoney(coupon.couponPrice)}）` : ''}
                      </Radio>
                    ))}
                  </RadioGroup>
                ) : (
                  <Text type="tertiary">{t('暂无可用优惠券')}</Text>
                )}
              </div>
              <div className="proxy-check-section">
                <Text strong>{t('抵扣')}</Text>
                <Space wrap>
                  <span>
                    {t('积分抵扣')}
                    {availablePoints > 0 ? <Tag size="small" style={{ marginLeft: 4 }}>{availablePoints}</Tag> : null}
                  </span>
                  <Switch
                    disabled={availablePoints <= 0}
                    checked={usePoint === 1}
                    onChange={(checked) => {
                      const next = checked ? 1 : 0;
                      setUsePoint(next);
                      updateCheck({ usePoint: next });
                    }}
                  />
                  <span>{t('余额抵扣')}</span>
                  <Switch
                    disabled={!balanceUsable}
                    checked={Number(useBalance) > 0}
                    onChange={(checked) => {
                      const next = checked ? Number(user?.balance || 0) : 0;
                      setUseBalance(next);
                      updateCheck({ useBalance: next });
                    }}
                  />
                  {Number(useBalance) > 0 ? (
                    <Text type="tertiary" size="small">
                      {t('使用 {amount}', { amount: formatMoney(useBalance) })}
                    </Text>
                  ) : null}
                </Space>
              </div>
              <div className="proxy-check-section">
                <Text strong>{t('订单备注')}</Text>
                <TextArea value={buyerNote} onChange={setBuyerNote} placeholder={t('买家备注')} />
              </div>
            </div>
            </Spin>
          </section>
        )}
        <aside className="ps-panel ps-basket">
          <div className="ps-bar">
            <strong><ShoppingBag size={18} />{checking ? t('订单明细') : t('已选商品')}</strong>
            <small aria-live="polite">{t('{count} 件', { count: cartCount })}</small>
          </div>
          <Spin spinning={cartLoading}>
            <div className="ps-lines">
              {!lines.length && <div className="ps-empty">
                <i><ShoppingBag size={34} strokeWidth={1.5} /></i>
                <strong>{cartError ? t('清单加载失败') : t('还没有添加商品')}</strong>
                {cartError ? <Button onClick={loadCart}>{t('重新加载')}</Button> : user ? t('点击商品选择规格或直接添加') : t('请先选择下单会员')}
              </div>}
              {lines.map(item => (
                <div className="ps-line" key={item.cartId}>
                  <span className="ps-picture"><Package size={20} />{item.picThumb && <img src={item.picThumb} alt="" onError={e => { e.currentTarget.hidden = true; }} />}</span>
                  <div>
                    <b>{item.productName}</b>
                    <small>{skuLabel(item.skuData) || item.productSn} · {formatMoney(item.price)} × {item.quantity}</small>
                  </div>
                  <b>{formatMoney(lineTotal(item))}</b>
                  {!checking && <div className="ps-actions">
                    <div className="ps-quantity">
                      <button aria-label={t('减少数量')} disabled={locked || Number(item.quantity) <= 1} onClick={() => updateQty(item, Number(item.quantity) - 1)}><Minus size={13} /></button>
                      <input key={item.quantity} aria-label={t('商品数量')} inputMode="numeric" disabled={locked} defaultValue={item.quantity}
                        onKeyDown={event => {
                          if (event.key === 'Enter') event.currentTarget.blur();
                          if (event.key === 'Escape') event.currentTarget.value = String(item.quantity);
                        }}
                        onBlur={event => {
                          const next = Number(event.currentTarget.value);
                          event.currentTarget.value = String(item.quantity);
                          if (Number.isSafeInteger(next) && next > 0 && next !== Number(item.quantity)) updateQty(item, next);
                        }} />
                      <button aria-label={t('增加数量')} disabled={locked} onClick={() => updateQty(item, Number(item.quantity) + 1)}><Plus size={13} /></button>
                    </div>
                    {!isCrossFulfill && <Button disabled={locked} size="small" theme="borderless" onClick={() => {
                      setPriceTarget(item);
                      setPriceValue(lineTotal(item));
                    }}>{t('改价')}</Button>}
                    <Button disabled={locked} size="small" theme="borderless" type="tertiary" aria-label={t('移除')} icon={<Trash2 size={15} />} onClick={() => removeCart(item)} />
                  </div>}
                </div>
              ))}
            </div>
          </Spin>
          <div className="ps-footer">
            {checking && <>
              <div>{t('商品金额')}{cartChangePrice && <Tag color="orange">{t('已改价')}</Tag>}<b>{formatMoney(totalInfo.productAmount ?? checkData?.totalAmount ?? subtotal)}</b></div>
              {Number(totalInfo.shippingFee) > 0 && <div>{t('运费')}<b>{formatMoney(totalInfo.shippingFee)}</b></div>}
              {Number(totalInfo.discountAmount ?? checkData?.discountAmount) > 0 && <div>{t('优惠')}<b>−{formatMoney(totalInfo.discountAmount ?? checkData?.discountAmount)}</b></div>}
              {Number(totalInfo.pointsAmount) > 0 && <div>{t('积分抵扣')}<b>−{formatMoney(totalInfo.pointsAmount)}</b></div>}
              {Number(totalInfo.balance) > 0 && <div>{t('余额抵扣')}<b>−{formatMoney(totalInfo.balance)}</b></div>}
            </>}
            <div className="ps-total">{checking ? t('应付金额') : t('商品小计')}
              <strong>{checking ? due == null ? '—' : formatMoney(due) : formatMoney(subtotal)}</strong>
            </div>
            {checking && checkFailed && <Button onClick={() => updateCheck({})}>{t('金额更新失败，点击重试')}</Button>}
            {checking ? <Button block size="large" theme="solid" loading={submitting} disabled={locked || due == null || !lines.length || checkFailed} onClick={submitOrder}>{t('提交订单')}</Button>
              : <Button block size="large" theme="solid" disabled={locked || !user || !cartItems.length} onClick={goCheck}>{t('去结算')} <ArrowRight size={16} /></Button>}
          </div>
        </aside>
      </div>

      <Modal
        title={t('选择下单会员')}
        visible={userDialogOpen}
        footer={null}
        onCancel={() => setUserDialogOpen(false)}
        width="min(560px, 94vw)"
      >
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <Input
            autoFocus
            showClear
            prefix={<IconSearch />}
            placeholder={t('会员名称/手机号')}
            value={userKeyword}
            onChange={setUserKeyword}
            onEnterPress={() => loadUserList(userKeyword)}
          />
          <Button theme="solid" type="primary" loading={userLoading} onClick={() => loadUserList(userKeyword)}>
            {t('搜索')}
          </Button>
        </div>
        <div className="proxy-user-list ps-members">
          {userList.map((item) => (
            <button type="button"
              key={item.userId}
              className="proxy-user-row-item"
              onClick={() => {
                if (item.userId !== user?.userId) {
                  setCartItems([]);
                  setCheckData(null);
                  setBuyerNote('');
                  setSelectedCouponIds([]);
                  setUsePoint(0);
                  setUseBalance(0);
                  setPickupId(undefined);
                  setPickupContactName('');
                  setPickupContactMobile('');
                  setFulfillShopId(undefined);
                  setFulfillMode(0);
                  idempotencyKeyRef.current = newIdempotencyKey();
                }
                setUser(item);
                setUserDialogOpen(false);
              }}
            >
              <Avatar size="default" src={item.avatar || undefined}>
                {(item.nickname || item.username || '?').slice(0, 1)}
              </Avatar>
              <span className="proxy-user-info">
                <b>{item.nickname || item.username || '-'}</b>
                <Text type="tertiary" size="small">
                  {item.mobile || '-'} · {t('余额')} {formatMoney(item.balance)}
                </Text>
              </span>
              <span>{t('选择')}</span>
            </button>
          ))}
          {userLoading ? <Spin /> : !userList.length ? <Empty description={t('暂无匹配会员')} /> : null}
        </div>
      </Modal>

      {/* SKU 规格弹窗（对应旧版 ProductSpecPop） */}
      <Modal
        title={specTarget ? `${t('选择规格')}：${specTarget.productName || ''}` : t('选择规格')}
        visible={Boolean(specTarget)}
        footer={null}
        onCancel={() => setSpecTarget(null)}
        width="min(620px, 94vw)"
      >
        <div className="ps-specs">
          {specRows.map((sku) => (
            <div
              key={sku.skuId}
              className={`proxy-spec-row ${specSkuId === sku.skuId ? 'is-active' : ''}`}
              onClick={() => Number(sku.skuStock ?? 1) > 0 && setSpecSkuId(sku.skuId)}
            >
              <Radio disabled={Number(sku.skuStock ?? 1) <= 0} onChange={() => setSpecSkuId(sku.skuId)} checked={specSkuId === sku.skuId} />
              <span>{sku.skuValue || t('默认规格')}</span>
              <span className="proxy-spec-price">{formatMoney(sku.skuPrice ?? specTarget?.productPrice ?? 0)}</span>
              <span className="proxy-spec-stock">
                {t('库存')} {sku.skuStock ?? '-'}
              </span>
            </div>
          ))}
          <Space wrap>
            <span>{t('数量')}</span>
            <InputNumber
              style={{ width: 120 }}
              min={1}
              precision={0}
              max={stock}
              value={specNumber}
              onChange={(next) => setSpecNumber(Number(next || 1))}
            />
            <Button
              theme="solid"
              type="primary"
              disabled={busy || !specSkuId || specNumber > Number(stock ?? Infinity)}
              onClick={() => specTarget && addToCart(specTarget, specSkuId, specNumber)}
            >
              {t('添加商品')}
            </Button>
          </Space>
        </div>
      </Modal>

      {/* 行改价弹窗（对应旧版 AlterPriceDrawer） */}
      <Modal
        title={priceTarget ? `${t('订单改价')}：${priceTarget.productName || ''}` : t('订单改价')}
        visible={Boolean(priceTarget)}
        onOk={submitChangePrice}
        okButtonProps={{ loading: busy }}
        onCancel={() => setPriceTarget(null)}
        okText={t('确定')}
        cancelText={t('取消')}
        width="min(440px, 94vw)"
      >
        {priceTarget && (
          <div style={{ display: 'grid', gap: 8 }}>
            <Text type="tertiary">
              {t('原价：')}{formatMoney(Number(priceTarget.price || 0) * Number(priceTarget.quantity || 1))}
              {' · '}{t('数量')}：{priceTarget.quantity}
            </Text>
            <InputNumber
              style={{ width: 220 }}
              min={0}
              precision={2}
              value={priceValue}
              onChange={(next) => setPriceValue(Number(next ?? 0))}
              addonBefore={t('行小计 ¥')}
            />
          </div>
        )}
      </Modal>

      {/* 地址新增/编辑（对齐旧版地址表单） */}
      <Modal
        title={addressEditing ? t('编辑收货地址') : t('新增收货地址')}
        visible={addressModalOpen}
        onOk={saveAddress}
        okButtonProps={{ loading: addressSaving }}
        onCancel={() => setAddressModalOpen(false)}
        okText={t('保存')}
        cancelText={t('取消')}
        width="min(520px, 94vw)"
      >
        <div style={{ display: 'grid', gap: 10 }}>
          <span>{t('联系人')}</span>
          <Input value={addressForm.contact} onChange={(next) => setAddressForm((c) => ({ ...c, contact: next }))} />
          <span>{t('手机号码')}</span>
          <Input value={addressForm.mobile} onChange={(next) => setAddressForm((c) => ({ ...c, mobile: next }))} />
          <span>{t('所在地区')}</span>
          <RegionSelect
            value={addressForm.regionId}
            onChange={(next) => setAddressForm((c) => ({ ...c, regionId: next }))}
          />
          <span>{t('详细地址')}</span>
          <TextArea
            value={addressForm.address}
            onChange={(next) => setAddressForm((c) => ({ ...c, address: next }))}
            autosize={{ minRows: 2, maxRows: 4 }}
          />
        </div>
      </Modal>
    </div>
  );
}
