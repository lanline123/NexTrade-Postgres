'use client';

import { guestEnabled } from '@/lib/guest';
import { productHref } from '@/lib/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Button, Card, InputNumber, Modal, Tag, Toast } from '@douyinfe/semi-ui';
import { IconCartStroked, IconMinusStroked, IconPlusStroked, IconShoppingBagStroked } from '@douyinfe/semi-icons';
import type { ProductDetailResponse } from '@/lib/api';
import { addToCart } from '@/lib/api';
import { apiGet, apiPost } from '@/lib/client-api';
import { parseFormSchema, fetchUpstreamSpecs, type UpstreamSpec } from '@/lib/upstream';
import { formatDisplayPrice, formatPrice, splitDisplayPrice } from '@/lib/currency';
import { resolveInquiryState, skuIsInquiry } from '@/lib/inquiry';
import { defaultGrouponTier, grouponTierByNum, matchGrouponDetailRow, resolveGrouponTiers } from '@/lib/groupon-tiers';
import { PRICE_GATE_COPY, hasAccessToken, usePriceAccess, type PriceAccessState } from '@/lib/price-gate';
import InquiryFormModal from '@/components/InquiryFormModal';
import DeliveryLinkRows from '@/components/DeliveryLinkRows';
import DeliveryFileRows from '@/components/DeliveryFileRows';
import ShopLabelChips from '@/components/ShopLabelChips';
import RawImageDownloadButton from '@/components/RawImageDownloadButton';
import ProductJoiningClient from '@/components/ProductJoiningClient';
import ProductSpecGroup from '@/components/product/ProductSpecGroup';
import ProductCard, { type ProductCardItem } from '@/components/product/ProductCard';
import { useProductColumns } from '@/components/product/use-product-columns';
import '@/components/product/product-card.scss';
import { ProductLayout, type ProductBlocks, type DetailSection } from '@/components/product/ProductLayouts';

import { useTranslation } from 'react-i18next';
/**
 * 商品详情（源码对照 java-b2b2c-overseas-v5.8.61/view/pc/pages/item/src/Product.vue
 * + components/product/{ProductSku,ProductInfo,PicShow,Buy,Comment,Consultation,
 * CouponList,ShopInfo,ShareModal}.vue）
 *
 * 三套风格（结构级布局，见 components/product/ProductLayouts.tsx）：
 *   1 经典版 old      —— 左画廊 / 右信息 + 下方左侧栏 + Tab（源码 .container）
 *   2 国内标准版 new  —— 左画廊 + Tab / 右 sticky 独立滚动（源码 .container-new）
 *   3 跨境简约版 overseas —— 左画廊 + 锚点长滚动 / 右 sticky 独立滚动（源码 .container-overseas）
 * 由后台「装修 → PC端装修 → 商品页风格」productDetailStyleType 切换，?uiStyle= 可预览。
 *
 * 历史补齐（task-107）：
 * - 商品评价 / 商品咨询 Tab（`product/product/getComment`、`getCommentList`、
 *   `getFeedbackList`，分页「加载更多」）；
 * - 优惠券面板（`product/product/getCoupon` + `user/coupon/claim`）；
 * - 秒杀面板（`promotion/seckill/price`，随 SKU 切换刷新）；
 * - 拼团面板（`promotion/groupon/getGrouponInfo`）；
 * - 预售面板（详情 `presaleInfo` + `product/product/getPresaleDepositAmount` 定金）；
 * - 店铺信息卡（`shop/shop/detail`）；
 * - 猜你喜欢（`common/recommend/guessLike`）；
 * - 分享弹窗（复制链接 + 二维码 + 微博/QQ 空间分享）；
 * - SKU 规格图切换主图（选中带 attrPic 的规格值即切换主图，取消选择恢复）；
 * - B2B 批发阶梯价展示（详情 `wholesalePriceList` 存在时）。
 */

interface SkuValue {
  value: string;
  attributesId: number;
  stock: number;
  /** 规格原图（attrPic）：切到 624px 主图位时用，避免 200px 缩略图被拉伸发糊 */
  pic?: string;
  /** 规格缩略图（attrPicThumb）：用于规格选项 */
  picThumb?: string;
}

interface SkuGroup {
  name: string;
  values: SkuValue[];
}

interface SkuRow {
  skuId?: number;
  skuStock?: number;
  skuPrice?: string | number;
  price?: string | number;
  /** 询价标志（后端契约）：1 = 该型号询价（与商品级 isInquiry 取「或」） */
  isInquiry?: number;
  isEnabled?: number | null;
  limitNumber?: number;
  minBuyCount?: number;
  picThumb?: string;
  picUrl?: string;
  /** 规格值（旧版 skuValue，管道符分隔，如「红色|L」），B2B 批量列表标题用 */
  skuValue?: string;
  skuData?: Array<{ name?: string; value?: string }>;
}

interface CommentRow {
  commentId?: number;
  content?: string;
  commentRank?: number;
  addTime?: string;
  username?: string;
  nickname?: string;
  avatar?: string;
  showPics?: Array<string | Record<string, any>>;
  replies?: Array<Record<string, any>>;
}

interface ConsultRow {
  id?: number;
  content?: string;
  title?: string;
  username?: string;
  addTime?: string;
  createTime?: string;
  replyContent?: string;
  replies?: Array<Record<string, any>>;
}

interface CouponItem {
  couponId?: number;
  couponName?: string;
  couponMoney?: number | string;
  couponDiscount?: number | string;
  couponType?: number;
  couponDesc?: string;
  minOrderAmount?: number | string;
  receiveNum?: number;
  limitNum?: number;
  isReceive?: number;
}

/**
 * getCoupon 接口返回的是数据库原始下划线字段（coupon_money / min_order_amount …），
 * 与详情等接口的驼峰风格不一致；前端若直接按驼峰读取，面额/门槛/券名/券 ID 会全丢
 * （页面表现为 ¥0.00 / 满0可用 / 领取带 undefined ID）。在此统一归一化，兼容两种写法。
 */
function normalizeCoupons(list: unknown): CouponItem[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((raw) => {
      const row = (raw ?? {}) as Record<string, unknown>;
      const pick = (...keys: string[]) => keys.map((key) => row[key]).find((value) => value !== undefined && value !== null);
      return {
        couponId: Number(pick('couponId', 'coupon_id') ?? 0) || undefined,
        couponName: String(pick('couponName', 'coupon_name') ?? ''),
        couponMoney: pick('couponMoney', 'coupon_money') as number | string | undefined,
        couponDiscount: pick('couponDiscount', 'coupon_discount') as number | string | undefined,
        couponType: Number(pick('couponType', 'coupon_type') ?? 1),
        couponDesc: String(pick('couponDesc', 'coupon_desc') ?? ''),
        minOrderAmount: pick('minOrderAmount', 'min_order_amount') as number | string | undefined,
        limitNum: Number(pick('limitNum', 'limit_num') ?? 0) || undefined,
        isReceive: Number(pick('isReceive', 'is_receive') ?? 0),
      };
    })
    .filter((coupon) => coupon.couponId);
}

function yuan(value: unknown): string {
  const amount = Number(value || 0);
  return amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** 兼容后端 snake_case / 前端 camelCase 两种字段命名。 */
function pick(obj: Record<string, any> | undefined | null, keys: string[], fallback: any = undefined): any {
  if (!obj) return fallback;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null) return obj[key];
  }
  return fallback;
}

function pickString(obj: Record<string, any> | undefined | null, keys: string[], fallback = ''): string {
  const value = pick(obj, keys);
  return value === undefined || value === null ? fallback : String(value);
}

function pickNumber(obj: Record<string, any> | undefined | null, keys: string[], fallback = 0): number {
  const value = Number(pick(obj, keys));
  return Number.isFinite(value) ? value : fallback;
}

function formatDateTime(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string' && value.includes('-')) return value;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return '';
  return new Date(num * 1000).toLocaleString('zh-CN');
}

function buildSkuGroups(detail: ProductDetailResponse): SkuGroup[] {
  const spe = ((detail as any).attrList?.spe || []) as Array<Record<string, any>>;
  return spe
    .map((group) => ({
      name: String(group?.attrName ?? ''),
      values: ((group?.attrList || []) as Array<Record<string, any>>)
        .map((value) => ({
          value: String(value?.attrValue ?? ''),
          attributesId: Number(value?.attributesId ?? 0),
          stock: Number(value?.skuStock ?? -1),
          pic: value?.attrPic || value?.attrPicThumb || '',
          picThumb: value?.attrPicThumb || value?.attrPic || '',
        }))
        .filter((value) => value.value),
    }))
    .filter((group) => group.name && group.values.length > 0);
}

export default function ProductDetailClient({
  detail: initialDetail,
  uiStyle = 'overseas',
  initialCoupons = null,
  initialUpstreamSpecs = null,
}: {
  detail: ProductDetailResponse;
  /** 1=经典(old) / 2=新版(new) / 3=跨境(overseas)，源码 ?uiStyle= 可预览 */
  uiStyle?: 'old' | 'new' | 'overseas';
  /** 服务端注水的优惠券原始行（getCoupon 无登录态结果）；null = 注水失败，
   *  客户端回落挂载后请求。登录态 isReceive 由客户端带 token 刷新校正。 */
  initialCoupons?: unknown[] | null;
  initialUpstreamSpecs?: UpstreamSpec[] | null;
}) {
  const { t } = useTranslation();
  /**
   * 价格门控补拉（第 2 期）：SSR 载荷是服务端无登录态取数，门控开启时
   * 价格已被后端置空（priceVisible=false）。本地有登录态时带 token
   * 重拉一次详情：已认证会员直接换上真实价格载荷；未认证则维持
   * 脱敏载荷并按 priceGate 渲染四态文案。
   */
  const [detailOverride, setDetailOverride] = useState<ProductDetailResponse | null>(null);
  const detail = detailOverride ?? initialDetail;
  const priceAccess = usePriceAccess();
  const initialProductId = Number((initialDetail.item as any)?.productId) || 0;
  useEffect(() => {
    if ((initialDetail as any).priceVisible !== false) return;
    if (!hasAccessToken() || !initialProductId) return;
    let cancelled = false;
    apiGet<ProductDetailResponse>(`product/product/detail?id=${initialProductId}`)
      .then((fresh) => {
        if (!cancelled && fresh && (fresh as any).priceVisible !== false) {
          setDetailOverride(fresh);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // 仅挂载时按初始载荷判断一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const item = detail.item || {};
  const productId = Number(item.productId) || 0;
  const shopId = Number((detail as any).shopId ?? item.shopId) || 0;
  const pictures = detail.picList?.length
    ? detail.picList
    : [{ picUrl: item.picLarge || item.picUrl, picThumb: item.picThumb }];

  const [activeImage, setActiveImage] = useState(0);
  const [skuPic, setSkuPic] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [skuId, setSkuId] = useState<number | undefined>(undefined);
  const [adding, setAdding] = useState(false);
  /** 上游货源规格（我方新增）：非空时规格区改用上游规格渲染，价格/库存以绑定为准 */
  const [upstreamSpecs, setUpstreamSpecs] = useState<UpstreamSpec[]>(initialUpstreamSpecs ?? []);

  /**
   * SKU 实时可用性（价格 / 库存 / 划线价）。
   *
   * 旧版 pages/item/src/Product.vue 切规格时调 GET /product/product/getProductAvailability
   * 重拉当前 SKU 的 price/stock，页面价格、库存、限购上限随规格变化。
   * 新版此前直接用 skuList 里的静态 skuPrice → 切规格后价格/库存不刷新（价格错误风险）。
   */
  const [availability, setAvailability] = useState<Record<string, any> | null>(null);

  /**
   * B2B 批量采购（旧版 components/product/B2bTab.vue + B2bSku.vue + ProductAmount.vue）。
   * 仅当 isB2B && skuList.length > 1 && bulkPurchase === 1 时启用。
   */
  const [b2bTabIndex, setB2bTabIndex] = useState<0 | 1>(0);
  const [b2bSkuList, setB2bSkuList] = useState<Array<Record<string, any>>>([]);
  const [b2bAmount, setB2bAmount] = useState<Record<string, any> | null>(null);

  /**
   * 带价附加属性选中项（attr_type=2）。
   * 旧版 components/product/ProductAttr.vue 的 checkedAttrs：按组下标记录 attributesId，
   * 提交时以逗号串拼接。此处保持同构。
   */
  const [selectedExtraAttrs, setSelectedExtraAttrs] = useState<Array<number | string | null>>([]);
  // 旧版 OverseasThumb/Thumb：视频缩略图（videoCover + ▶）排在相册之后，点中主区播放 video
  const videoList = ((detail as any).videoList || []) as Array<{ videoUrl?: string; videoCover?: string }>;
  const [playingVideo, setPlayingVideo] = useState(-1);
  // 「相关文章」区块（旧版 ProductRelevanceArticle）与 Tab 开关
  const [relateArticles, setRelateArticles] = useState<Array<Record<string, any>>>([]);
  const [afterSalesFlag, setAfterSalesFlag] = useState(true);
  const [commentEnabled, setCommentEnabled] = useState(1);

  // —— 评价 / 咨询 ——
  const [tab, setTab] = useState<'detail' | 'paid' | 'comment' | 'consult' | 'service'>('detail');
  const [commentStat, setCommentStat] = useState<Record<string, any>>({});
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [commentTotal, setCommentTotal] = useState(0);
  const [commentPage, setCommentPage] = useState(1);
  const [commentLoading, setCommentLoading] = useState(false);
  const [consults, setConsults] = useState<ConsultRow[]>([]);
  const [consultTotal, setConsultTotal] = useState(0);
  const [consultPage, setConsultPage] = useState(1);
  const [consultLoading, setConsultLoading] = useState(false);
  const [consultText, setConsultText] = useState('');
  const [consultSubmitting, setConsultSubmitting] = useState(false);

  // —— 营销 / 店铺 / 推荐 ——
  const [coupons, setCoupons] = useState<CouponItem[]>(() => normalizeCoupons(initialCoupons ?? []));
  const [couponExpanded, setCouponExpanded] = useState(false);
  const [seckillPrice, setSeckillPrice] = useState<number | null>(null);
  const [grouponInfo, setGrouponInfo] = useState<Record<string, any> | null>(null);
  const [presaleDeposit, setPresaleDeposit] = useState(0);
  const [shopInfo, setShopInfo] = useState<Record<string, any> | null>(null);
  const [recommend, setRecommend] = useState<Array<Record<string, any>>>([]);
  /** 猜你喜欢 / 精选好物：商品卡统一走 ProductCard，列数按容器宽度算 5~6 列 */
  const recommendGridRef = useRef<HTMLDivElement | null>(null);
  const recommendColumns = useProductColumns(recommendGridRef);

  // —— 收藏 / 分享 ——
  const [collected, setCollected] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  // —— 询价留资 ——
  const [inquiryOpen, setInquiryOpen] = useState(false);
  /** 留资表单的显式目标型号（B2B 批量表格行内询价时指定）；null = 用当前所选 SKU */
  const [inquirySku, setInquirySku] = useState<{ skuId?: number; skuValue?: string } | null>(null);
  const [shareUrl, setShareUrl] = useState('');
  const [qrData, setQrData] = useState('');

  // 分享链接挂载即备好：此前只在打开分享弹窗时赋值，顶部微博/QQ 空间锚点
  // 首次点击会带空 url 分享（2026-11-22 体检修复）
  useEffect(() => {
    if (typeof window !== 'undefined') setShareUrl(window.location.href.split('#')[0]);
  }, []);

  const skuGroups = useMemo(() => buildSkuGroups(detail), [detail]);
  const skuList = (detail.skuList || []) as SkuRow[];
  const [selected, setSelected] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    if (typeof window !== 'undefined') {
      const urlSkuId = new URL(window.location.href).searchParams.get('skuId')?.trim() || '';
      const matched = urlSkuId ? ((detail.skuList || []) as SkuRow[]).find((sku) => String(sku.skuId ?? '') === urlSkuId) : undefined;
      if (matched) {
        (matched.skuData || []).forEach((entry) => {
          if (entry.name && entry.value) initial[String(entry.name)] = String(entry.value);
        });
        return initial;
      }
      if (urlSkuId) {
        const url = new URL(window.location.href);
        url.searchParams.delete('skuId');
        window.history.replaceState({ ...window.history.state }, '', url.href);
      }
    }
    const checked = ((detail as any).checkedValue || []) as string[];
    checked.forEach((token) => {
      const text = String(token || '');
      const index = text.indexOf(':');
      if (index > 0) initial[text.slice(0, index)] = text.slice(index + 1);
    });
    return initial;
  });

  const selectedSku = useMemo(() => {
    if (skuGroups.length) {
      const picked = skuGroups
        .map((group) => selected[group.name])
        .filter((value): value is string => Boolean(value));
      if (picked.length !== skuGroups.length) return undefined;
      return skuList.find((sku) => {
        const data = sku.skuData || [];
        if (data.length !== skuGroups.length) return false;
        return skuGroups.every((group) =>
          data.some((entry) => String(entry.name || '') === group.name && String(entry.value || '') === selected[group.name]),
        );
      });
    }
    if (skuId) return skuList.find((sku) => Number(sku.skuId) === Number(skuId));
    return undefined;
  }, [skuGroups, selected, skuList, skuId]);

  /** 当前所选的上游规格（所选 SKU 命中绑定时，价格/库存以绑定为准，
   * 不走商品可用性口径）；SKU 无专属绑定时回落商品级绑定（skuId = 0，
   * 2026-12-09 双层改造，与后端 resolve_binding 同口径） */
  const selectedUpstreamSpec = useMemo(
    () =>
      upstreamSpecs.find(
        (spec) => Number(spec.skuId) === Number(selectedSku?.skuId ?? skuId ?? 0),
      ) ?? upstreamSpecs.find((spec) => Number(spec.skuId) === 0),
    [upstreamSpecs, selectedSku?.skuId, skuId],
  );

  /**
   * 实时可用性优先：切规格后 price/stock 由 getProductAvailability 重拉，
   * 静态 skuList 只作为兜底（接口失败时用）。
   */
  const livePrice = availability?.price;
  const liveStock = availability?.stock;
  const stock = selectedUpstreamSpec
    ? Number(selectedUpstreamSpec.stock ?? 0)
    : Number(liveStock ?? selectedSku?.skuStock ?? item.productStock ?? 0);
  const limit = Number(selectedSku?.limitNumber ?? item.limitNumber ?? 0);
  const minBuy = Number(item.minBuyCount ?? 0);
  const minQuantity = minBuy >= 2 ? minBuy : 1;
  // 上限取限购与库存的较小者：此前限购 > 库存时按限购放行、可超库存下单（2026-11-22 体检修复）
  const maxQuantity = limit > 0 ? (stock > 0 ? Math.min(limit, stock) : limit) : stock > 0 ? stock : 1;
  const outOfStock = stock <= 0 || selectedUpstreamSpec?.status === 2;
  const skuDisabled = selectedSku?.isEnabled === 0 || selectedUpstreamSpec?.status === 3;
  const price = selectedUpstreamSpec
    ? selectedUpstreamSpec.salePrice
    : livePrice ?? selectedSku?.skuPrice ?? selectedSku?.price ?? item.productPrice;
  const requireSku = skuGroups.length > 0 && !selectedSku;

  /**
   * 询价态（固定契约）：SKU 有效询价 = 行 isInquiry=1 或商品 isInquiry=1。
   * 未选规格时：商品级开关开、或后端派生态为 all，则整品按询价呈现
   * （「立即询价」直接打开表单，型号可空）；partial 且未选规格时维持正常价展示，
   * 选到询价型号后切换。
   */
  const productIsInquiry = Number((item as any).isInquiry) === 1;
  const selectedInquiry = selectedSku
    ? skuIsInquiry(selectedSku, productIsInquiry)
    : productIsInquiry || resolveInquiryState(item) === 'all';
  /**
   * 价格门控（第 2 期）：载荷被后端脱敏（priceVisible=false）且非询价态时，
   * 价格位渲染四态文案、购买区换门控入口。文案子态（审核中/驳回）由
   * usePriceAccess 补查给出，hook 未就绪时按载荷 priceGate 兜底。
   * 询价商品全员同态，不受门控影响。
   */
  const priceGated = (detail as any).priceVisible === false && !selectedInquiry;
  const gateState: Exclude<PriceAccessState, 'visible'> =
    priceAccess !== 'visible'
      ? priceAccess
      : (detail as any).priceGate === 'login'
        ? 'needLogin'
        : 'needAuth';
  const gateCopy = priceGated ? PRICE_GATE_COPY[gateState] : null;
  /** 当前所选型号的展示文本（留资表单只读带入）：优先 skuValue 管道串，其次规格值拼接 */
  const selectedSkuValueText = selectedSku
    ? String(selectedSku.skuValue ?? '').replace(/\|/g, '，') ||
      (selectedSku.skuData || []).map((entry) => String(entry.value || '')).filter(Boolean).join(' / ')
    : '';
  /** 留资表单实际目标：显式指定（B2B 行）优先，否则跟随当前所选 SKU */
  const formSkuId = inquirySku?.skuId ?? (selectedSku?.skuId ? Number(selectedSku.skuId) : skuId);
  const formSkuValue = inquirySku?.skuValue ?? selectedSkuValueText;
  /** 主购买区的「立即询价」：目标 = 当前所选型号 */
  const openInquiryForSelected = () => {
    setInquirySku(null);
    setInquiryOpen(true);
  };

  /* 卡片「询价」按钮跳入时带 ?inquiry=1：挂载后自动打开留资表单 */
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (new URLSearchParams(window.location.search).get('inquiry') === '1') {
      setInquirySku(null);
      setInquiryOpen(true);
    }
  }, []);
  // 优先原图：picThumb 是 200px 缩略图，放进 624px 主图位会明显发糊
  const mainImage = skuPic || selectedSku?.picUrl || selectedSku?.picThumb || pictures[activeImage]?.picUrl || pictures[activeImage]?.picThumb || '';

  const wholesalePriceList = useMemo(() => {
    const raw = (item as any).wholesalePriceList ?? (detail as any).wholesalePriceList;
    if (Array.isArray(raw)) return raw as Array<Record<string, any>>;
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as Array<Record<string, any>>) : [];
      } catch {
        return [];
      }
    }
    return [];
  }, [item, detail]);

  const presaleInfo = (item as any).presaleInfo ?? (detail as any).presaleInfo;

  useEffect(() => {
    if (quantity > maxQuantity) setQuantity(maxQuantity);
  }, [maxQuantity, quantity]);

  useEffect(() => {
    if (!outOfStock && quantity < minQuantity) setQuantity(minQuantity);
  }, [minQuantity, quantity, outOfStock]);

  useEffect(() => {
    if (skuGroups.length === 0 && skuList.length === 1 && !skuId) {
      setSkuId(Number(skuList[0].skuId));
    }
  }, [skuGroups.length, skuList, skuId]);

  /**
   * 切规格 → 重拉当前 SKU 的实时可用性（价格 / 库存）。
   * 旧版 pages/item/src/Product.vue 通过 getProductAvailability 实现，新版此前缺失。
   */
  useEffect(() => {
    if (!productId) return;
    const targetSkuId = Number(selectedSku?.skuId ?? skuId ?? 0);
    let alive = true;
    setAvailability(null);
    apiGet<Record<string, any>>('product/product/getProductAvailability', {
      id: productId,
      skuId: targetSkuId || undefined,
    })
      .then((result) => {
        if (alive && result) setAvailability(result);
      })
      .catch(() => {
        /* 接口失败时回退静态 skuList 的 skuPrice / skuStock */
      });
    return () => {
      alive = false;
    };
  }, [productId, selectedSku?.skuId, skuId]);

  /** 上游货源规格拉取（我方新增）：非空时规格选择区改用上游规格渲染 */
  useEffect(() => {
    if (!productId || (initialUpstreamSpecs !== null && !hasAccessToken())) return;
    let alive = true;
    fetchUpstreamSpecs(productId)
      .then((rows) => {
        if (alive) setUpstreamSpecs(rows);
      })
      .catch(() => {
        /* 无上游规格时保持现有 SKU 渲染 */
      });
    return () => {
      alive = false;
    };
  }, [productId, initialUpstreamSpecs]);

  /** 选中上游规格：同步规格组选中态（skuData 匹配）+ skuId，与现有 SKU 逻辑共存 */
  const selectUpstreamSpec = (spec: UpstreamSpec) => {
    const row = skuList.find((sku) => Number(sku.skuId) === Number(spec.skuId));
    if (row?.skuData?.length) {
      const next: Record<string, string> = {};
      row.skuData.forEach((entry) => {
        if (entry.name && entry.value) next[String(entry.name)] = String(entry.value);
      });
      setSelected(next);
    }
    setSkuId(Number(spec.skuId));
    setQuantity(1);
    if (row) setSkuPic(row.picUrl || row.picThumb || '');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('skuId', String(spec.skuId));
      window.history.replaceState({ ...window.history.state }, '', url.href);
    }
  };

  const selectableSpecs = skuList.length ? upstreamSpecs.filter(spec => Number(spec.skuId) > 0) : upstreamSpecs;

  /** 上游规格到达且尚无选择时，默认选中第一个有货规格 */
  useEffect(() => {
    if (!upstreamSpecs.length || skuId || selectedSku) return;
    const first = selectableSpecs.find((spec) => spec.status === 1 && Number(spec.stock) > 0);
    if (first) selectUpstreamSpec(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upstreamSpecs]);

  /**
   * B2B 批量采购模式：拉取每个 SKU 的实时 price / stock。
   * 旧版 pages/item/src/Product.vue:956 getBatchProductAvailabilityList。
   */
  const isB2BMode = useMemo(() => {
    const bulk = Number((detail as any).bulkPurchase ?? (item as any).bulkPurchase ?? 0) === 1;
    return bulk && skuList.length > 1;
  }, [detail, item, skuList.length]);

  useEffect(() => {
    if (!isB2BMode || !skuList.length) {
      setB2bSkuList([]);
      return undefined;
    }
    let alive = true;
    const skuIds = skuList.map((sku) => Number(sku.skuId)).filter(Boolean).join(',');
    if (!skuIds) return undefined;
    apiGet<Record<string, any>>('product/product/getBatchProductAvailability', { skuIds })
      .then((result) => {
        if (!alive || !result) return;
        const rows = skuList.map((sku) => {
          const sid = String(sku.skuId ?? '');
          const live = result[sid] || {};
          return {
            skuId: sku.skuId,
            title: String(sku.skuValue ?? '').replace(/\|/g, ','),
            price: live.price ?? sku.skuPrice ?? item.productPrice,
            stock: live.stock ?? sku.skuStock ?? 0,
            /* 询价型号：价格列显示「询价」、数量不可填（不进合计/金额接口） */
            isInquiry: skuIsInquiry(sku, productIsInquiry) ? 1 : 0,
            num: 0,
          };
        });
        setB2bSkuList(rows);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [isB2BMode, skuList, item.productPrice]);

  // —— 首屏并行加载：优惠券 / 拼团 / 店铺 / 推荐 / 评价统计 / 评价首屏 / 咨询首屏 ——
  useEffect(() => {
    if (!productId) return;
    let alive = true;
    // 旧版 Product.vue:841：周期购商品跳 pcmobile（H5 承载）
    if (Number((detail as any).deliveryMode) === 2) {
      const target = new URLSearchParams({ path: '/pages/product/index', id: String(productId) });
      if (shopId) target.set('shopId', String(shopId));
      window.location.href = `/pcmobile?${target.toString()}`;
      return;
    }
    // 旧版 ProductRelevanceArticle：详情区「相关文章」区块
    apiGet<Array<Record<string, any>>>('category/category/relateArticle', { productId })
      .then((list) => alive && setRelateArticles(Array.isArray(list) ? list : []))
      .catch(() => undefined);
    // 旧版 afterSalesFlag：售后 Tab 开关（showTemplateContent=false 隐藏，缺省展示）
    apiGet<Record<string, any> | null>('common/config/afterSalesService')
      .then((config) => alive && setAfterSalesFlag(Number(config?.showTemplateContent ?? 1) !== 0))
      .catch(() => undefined);
    // D1146：评价开关关闭时隐藏「评价」Tab（旧 commonStore.productCommentEnabled）
    apiGet<Record<string, any> | null>('common/config/base')
      .then((base) => alive && setCommentEnabled(Number(base?.productCommentEnabled ?? 1)))
      .catch(() => undefined);
    // 优惠券已服务端注水首屏直出；仅注水失败（null）或本地有登录态时才
    // 客户端请求：前者回落旧路径，后者校正 isReceive/等级过滤（token 只存
    // localStorage，服务端注水拿不到登录态），刷新只换按钮状态不顶布局
    if (initialCoupons === null || hasAccessToken()) {
      apiGet<unknown>('product/product/getCoupon', { id: productId, shopId })
        .then((list) => alive && setCoupons(normalizeCoupons(list)))
        .catch(() => undefined);
    }
    apiGet<Record<string, any> | null>('promotion/groupon/getGrouponInfo', { productId })
      .then((info) => alive && setGrouponInfo(info || null))
      .catch(() => undefined);
    if (shopId > 0) {
      apiGet<Record<string, any> | null>('shop/shop/detail', { shopId })
        .then((info) => alive && setShopInfo(info || null))
        .catch(() => undefined);
    }
    apiGet<Array<Record<string, any>>>('common/recommend/guessLike', { page: 1, size: 8, shopId: shopId || undefined })
      .then((list) => alive && setRecommend(Array.isArray(list) ? list : []))
      .catch(() => undefined);
    apiGet<Record<string, any>>('product/product/getComment', { id: productId, shopId })
      .then((stat) => {
        if (!alive) return;
        setCommentStat(stat || {});
        setCommentTotal(pickNumber(stat, ['total'], 0));
      })
      .catch(() => undefined);
    setCommentLoading(true);
    apiGet<{ records?: CommentRow[]; total?: number }>('product/product/getCommentList', { id: productId, page: 1, shopId })
      .then((result) => {
        if (!alive) return;
        setComments(Array.isArray(result?.records) ? result.records : []);
        setCommentTotal((prev) => Math.max(prev, pickNumber(result, ['total'], 0)));
      })
      .catch(() => undefined)
      .finally(() => alive && setCommentLoading(false));
    setConsultLoading(true);
    apiGet<{ records?: ConsultRow[]; total?: number }>('product/product/getFeedbackList', { productId, page: 1, size: 5 })
      .then((result) => {
        if (!alive) return;
        setConsults(Array.isArray(result?.records) ? result.records : []);
        setConsultTotal(pickNumber(result, ['total'], 0));
      })
      .catch(() => undefined)
      .finally(() => alive && setConsultLoading(false));
    // 收藏初始态：此前恒为 false，已收藏用户进页显示未收藏、再点会重复 save 而非取消（2026-11-22 体检修复）
    apiGet<boolean>('product/product/isCollect', { id: productId, shopId })
      .then((result) => {
        if (alive) setCollected(result === true);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [productId, shopId, initialCoupons]);

  // —— 秒杀价随 SKU 变化刷新；预售定金按 SKU 查询 ——
  useEffect(() => {
    if (!productId) return;
    let alive = true;
    const query: Record<string, any> = { productId };
    if (selectedSku?.skuId) query.skuId = Number(selectedSku.skuId);
    apiGet<{ seckillPrice?: number | string | null }>('promotion/seckill/price', query)
      .then((result) => {
        if (!alive) return;
        const value = pick(result, ['seckillPrice', 'seckill_price']);
        setSeckillPrice(value === undefined || value === null ? null : Number(value));
      })
      .catch(() => alive && setSeckillPrice(null));
    // getPresaleDepositAmount 要求 skuId 必填：未选规格时回退默认 SKU。
    const depositSkuId = Number(selectedSku?.skuId || skuId || skuList[0]?.skuId || 0);
    if (presaleInfo && depositSkuId > 0) {
      apiGet<number | string>('product/product/getPresaleDepositAmount', { productId, skuId: depositSkuId })
        .then((amount) => alive && setPresaleDeposit(Number(amount) || 0))
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, [productId, selectedSku?.skuId, presaleInfo]);

  const requireLogin = () => {
    if (typeof window === 'undefined') return true;
    if (localStorage.getItem('accessToken')) return true;
    window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
    return false;
  };

  /** 规格选择 + SKU 主图切换 + 地址栏 skuId 同步。 */
  const toggleSpec = (group: SkuGroup, value: SkuValue) => {
    if (value.stock === 0) {
      Toast.warning({ content: '该规格暂时缺货' });
      return;
    }
    const active = selected[group.name] === value.value;
    const next = { ...selected, [group.name]: active ? '' : value.value };
    setSelected(next);
    setQuantity(1);
    // SKU 图切换：选中带图的规格值 → 主图切到该图；取消选择 → 恢复相册主图
    setSkuPic(active ? '' : value.pic || '');
    const matched = skuGroups.length
      ? skuList.find((sku) => {
          const data = sku.skuData || [];
          return (
            data.length === skuGroups.length &&
            skuGroups.every((entry) => data.some((row) => String(row.name || '') === entry.name && String(row.value || '') === next[entry.name]))
          );
        })
      : undefined;
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (matched?.skuId) url.searchParams.set('skuId', String(matched.skuId));
      else url.searchParams.delete('skuId');
      window.history.replaceState({ ...window.history.state }, '', url.href);
      if (matched?.skuId) setSkuId(Number(matched.skuId));
      // 取消选择/无匹配 SKU 时必须清掉旧 skuId：否则询价/参团会带上已取消的规格（2026-11-22 体检修复）
      else setSkuId(undefined);
    }
  };

  const changeQuantity = (value: number) => {
    const next = Math.floor(Number(value) || 1);
    if (next < minQuantity) {
      Toast.error({ content: t('起售{n}件', { n: minQuantity }) });
      return;
    }
    if (next > maxQuantity) {
      Toast.error({ content: limit > 0 && maxQuantity === limit ? t('限购{n}件', { n: limit }) : t('库存不足') });
      return;
    }
    setQuantity(next);
  };

  const add = async (next?: 'cart' | 'buy') => {
    // 价格门控兜底：浮动购买栏等入口与主购买区同口径——未认证访客不给购买，
    // 直接去门控入口（登录/认证），不再把加购发给后端吃拦截报错（2026-11-22 体检修复）
    if (priceGated && gateCopy) {
      window.location.href = gateCopy.href;
      return;
    }
    // B2B 批量采购模式：按批量表逐行加购。此前批量数量只喂合计试算、无人消费，
    // 点购买只按单品 quantity 加 1 件单规格且无提示（2026-11-22 体检修复）。
    // 「立即购买」批量场景先整批入车再跳购物车勾选结算（批量无单件 isQuick 语义）。
    if (isB2BMode && b2bTabIndex === 1) {
      const rows = b2bSkuList.filter((row) => Number(row.num) > 0 && Number(row.isInquiry) !== 1);
      if (!rows.length) {
        Toast.warning({ content: '请先填写采购数量' });
        return;
      }
      if (!localStorage.getItem('accessToken') && !(await guestEnabled()) && !requireLogin()) return;
      setAdding(true);
      try {
        for (const row of rows) {
          await addToCart({
            id: Number(item.productId),
            number: Number(row.num) || 1,
            skuId: Number(row.skuId) || undefined,
          } as Parameters<typeof addToCart>[0]);
        }
        if (next === 'buy') {
          window.location.href = '/cart';
          return;
        }
        Toast.success({ content: '已加入购物车' });
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('pc-cart-change'));
      } catch (error) {
        Toast.error({ content: error instanceof Error ? error.message : '加入购物车失败' });
      } finally {
        setAdding(false);
      }
      return;
    }
    if (requireSku) {
      Toast.warning({ content: '请先选择商品规格' });
      return;
    }
    if (outOfStock || skuDisabled) {
      Toast.error({ content: '该商品暂时缺货' });
      return;
    }
    if (!localStorage.getItem('accessToken') && !(await guestEnabled()) && !requireLogin()) return;
    setAdding(true);
    try {
      const grouponData = buildGrouponData();
      const result = await addToCart({
        id: Number(item.productId),
        number: quantity,
        skuId: selectedSku?.skuId ? Number(selectedSku.skuId) : skuId,
        isQuick: next === 'buy' ? 1 : 0,
        // 带价附加属性（attr_type=2）：旧版 ProductAttr.vue 选中后以 id 串提交
        ...(extraAttrIds ? { extraAttrIds } : {}),
        // 旧版 Buy.vue：拼团商品加购时携带 grouponData（参团/开团上下文）
        ...(grouponData ? { grouponData } : {}),
      } as Parameters<typeof addToCart>[0]);
      if (next === 'buy') {
        const flowType = Number((result as any)?.flowType) || 1;
        const query = new URLSearchParams({ flowType: String(flowType) });
        const pickupSkuId = selectedSku?.skuId || skuId;
        if (pickupSkuId) query.set('skuId', String(pickupSkuId));
        window.location.href = `/order/check?${query.toString()}`;
        return;
      }
      Toast.success({ content: '已加入购物车' });
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('pc-cart-change'));
    } catch (error) {
      const message = error instanceof Error ? error.message : '加入购物车失败';
      if (message.includes('登录') || message.includes('401')) {
        window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      } else {
        Toast.error({ content: message });
      }
    } finally {
      setAdding(false);
    }
  };

  /**
   * 带价附加属性：选中/取消切换（再次点击同一项取消）。
   * 旧版 components/product/ProductAttr.vue handleAttrClick。
   */
  const toggleExtraAttr = (groupIndex: number, attributesId?: number | string) => {
    setSelectedExtraAttrs((current) => {
      const next = [...current];
      next[groupIndex] = current[groupIndex] === attributesId ? null : (attributesId ?? null);
      return next;
    });
  };

  /** 选中的附加属性 id 串（提交给后端，对齐旧版 checkedAttrs.filter(Boolean).join(",")） */
  const extraAttrIds = selectedExtraAttrs.filter(Boolean).join(',');

  /**
   * B2B 批量采购：修改某个 SKU 的采购数量。
   * 旧版 components/product/B2bSku.vue handleNumberChange（带 300ms 防抖）。
   */
  const changeB2bNum = (index: number, value: number) => {
    setB2bSkuList((current) =>
      current.map((row, i) => {
        if (i !== index) return row;
        const max = Math.max(0, Number(row.stock) || 0);
        const next = Math.max(0, Math.min(max, Math.floor(Number(value) || 0)));
        return { ...row, num: next };
      }),
    );
  };

  /**
   * B2B 批量采购：重算合计（件数 / 总额）。
   * 旧版 components/product/B2bSku.vue __getProductAmount → POST /product/product/getProductAmount
   * （参数 {id, skuItem}）；接口不可用时本地兜底累加。
   */
  useEffect(() => {
    if (!isB2BMode || b2bTabIndex !== 1 || !b2bSkuList.length) {
      setB2bAmount(null);
      return undefined;
    }
    const selected = b2bSkuList.filter((row) => Number(row.num) > 0);
    if (!selected.length) {
      setB2bAmount({ count: 0, total: 0 });
      return undefined;
    }
    let alive = true;
    const skuItem = selected.map((row) => ({
      skuId: Number(row.skuId) || 0,
      num: Number(row.num) || 0,
      price: Number(row.price) || 0,
    }));
    apiPost<Record<string, any>>('product/product/getProductAmount', { id: productId, skuItem })
      .then((result) => {
        if (!alive || !result) return;
        const count = Number(result.count ?? selected.reduce((sum, row) => sum + Number(row.num || 0), 0));
        const total = Number(result.total ?? selected.reduce((sum, row) => sum + Number(row.num || 0) * Number(row.price || 0), 0));
        setB2bAmount({ ...result, count, total });
      })
      .catch(() => {
        const count = selected.reduce((sum, row) => sum + Number(row.num || 0), 0);
        const total = selected.reduce((sum, row) => sum + Number(row.num || 0) * Number(row.price || 0), 0);
        setB2bAmount({ count, total });
      });
    return () => {
      alive = false;
    };
  }, [isB2BMode, b2bTabIndex, b2bSkuList, productId]);

  const collect = async () => {
    if (!requireLogin()) return;
    setCollecting(true);
    try {
      if (collected) {
        await apiPost('user/collectProduct/cancel', { productId });
        setCollected(false);
        Toast.success({ content: '已取消收藏' });
      } else {
        await apiPost('user/collectProduct/save', { productId });
        setCollected(true);
        Toast.success({ content: '已收藏商品' });
      }
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : '收藏失败' });
    } finally {
      setCollecting(false);
    }
  };

  const claimCoupon = async (coupon: CouponItem) => {
    if (!requireLogin()) return;
    try {
      await apiPost('user/coupon/claim', { couponId: coupon.couponId });
      Toast.success({ content: '领取成功' });
      setCoupons((list) => list.map((row) => (row.couponId === coupon.couponId ? { ...row, isReceive: 1 } : row)));
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : '领取失败' });
    }
  };

  const loadMoreComments = async () => {
    const next = commentPage + 1;
    setCommentLoading(true);
    try {
      const result = await apiGet<{ records?: CommentRow[]; total?: number }>('product/product/getCommentList', {
        id: productId,
        page: next,
        shopId,
      });
      setComments((list) => [...list, ...((result?.records || []) as CommentRow[])]);
      setCommentTotal((prev) => Math.max(prev, pickNumber(result, ['total'], 0)));
      setCommentPage(next);
    } catch {
      Toast.error({ content: '评价加载失败' });
    } finally {
      setCommentLoading(false);
    }
  };

  /** 商品咨询提交：此前咨询区只有列表没有入口，后端 POST user/feedback/submit
   * （type=2 商品、带 productId）一直无人调用（2026-11-22 体检补齐） */
  const submitConsult = async () => {
    const content = consultText.trim();
    if (!content) {
      Toast.warning({ content: '请输入咨询内容' });
      return;
    }
    if (!requireLogin()) return;
    setConsultSubmitting(true);
    try {
      await apiPost('user/feedback/submit', { type: 2, productId, content });
      setConsultText('');
      Toast.success({ content: '咨询已提交，商家回复后将公开展示' });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : '咨询提交失败' });
    } finally {
      setConsultSubmitting(false);
    }
  };

  const loadMoreConsults = async () => {
    const next = consultPage + 1;
    setConsultLoading(true);
    try {
      const result = await apiGet<{ records?: ConsultRow[]; total?: number }>('product/product/getFeedbackList', {
        productId,
        page: next,
        size: 5,
      });
      setConsults((list) => [...list, ...((result?.records || []) as ConsultRow[])]);
      setConsultTotal((prev) => Math.max(prev, pickNumber(result, ['total'], 0)));
      setConsultPage(next);
    } catch {
      Toast.error({ content: '咨询加载失败' });
    } finally {
      setConsultLoading(false);
    }
  };

  const openShare = async () => {
    if (typeof window === 'undefined') return;
    const url = window.location.href.split('#')[0];
    setShareUrl(url);
    setShareOpen(true);
    if (!qrData) {
      try {
        const QRCode = (await import('qrcode')).default;
        setQrData(await QRCode.toDataURL(url, { width: 160, margin: 1 }));
      } catch {
        setQrData('');
      }
    }
  };

  const copyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      Toast.success({ content: '商品链接已复制' });
    } catch {
      window.prompt('复制商品链接', shareUrl);
    }
  };

  const grouponJoined = grouponInfo ? pickNumber(grouponInfo, ['joinNumCount', 'join_num_count'], 0) : 0;
  // 旧版 Product.vue:821 / groupByInvited.vue:296：被邀请参团进详情时 URL 携带 grouponPromotionRecordId，
  // 加购时随 grouponData 下发，后端据此参到指定的团（开团时不带）。
  const [grouponRecordId, setGrouponRecordId] = useState(0);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setGrouponRecordId(Number(new URL(window.location.href).searchParams.get('grouponPromotionRecordId')) || 0);
  }, [productId]);

  // 参团锁定档位：带 grouponPromotionRecordId 时拉该团详情取其成团人数，
  // 阶梯档按人数锁定不可改（H5 specification 同口径：带记录 id 时不展示档位选择）。
  const [grouponRecordMinNum, setGrouponRecordMinNum] = useState(0);
  useEffect(() => {
    if (!grouponRecordId) {
      setGrouponRecordMinNum(0);
      return;
    }
    let alive = true;
    apiGet<Record<string, any>>('promotion/groupon/record/details', { grouponPromotionRecordId: grouponRecordId })
      .then((detail) => alive && setGrouponRecordMinNum(pickNumber(detail, ['minGroupNum', 'min_group_num'], 0)))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [grouponRecordId]);

  // 阶梯档位（groupType=2）：手动选档 state；未选/所选档在当前 SKU 不存在时回落最低价档
  //（H5 默认选中最低价阶梯同口径；后端未收到 key 时同样回落最低价，行为一致）。
  const [grouponTierKey, setGrouponTierKey] = useState(0);
  const grouponDetailRow = grouponInfo
    ? matchGrouponDetailRow(grouponInfo, selectedSku?.skuId ? Number(selectedSku.skuId) : skuId)
    : undefined;
  const grouponTiers = grouponInfo ? resolveGrouponTiers(grouponInfo, grouponDetailRow) : [];
  const grouponLockedTier = grouponRecordId > 0 ? grouponTierByNum(grouponTiers, grouponRecordMinNum) : undefined;
  const grouponActiveTier =
    grouponLockedTier || grouponTiers.find((tier) => tier.key === grouponTierKey) || defaultGrouponTier(grouponTiers);

  /** 旧版 Buy.vue:88-96：拼团上下文 grouponData（活动 + 活动商品 + 明细 + 参团记录）。 */
  const buildGrouponData = (): Record<string, number> | undefined => {
    if (!grouponInfo) return undefined;
    const promotionId = pickNumber(grouponInfo, ['grouponPromotionId', 'grouponId'], 0);
    const itemId = pickNumber(grouponInfo, ['grouponPromotionItemId'], 0);
    if (!promotionId || !itemId) return undefined;
    const data: Record<string, number> = {
      grouponPromotionId: promotionId,
      grouponPromotionItemId: itemId,
      grouponDetailId: grouponDetailRow ? pickNumber(grouponDetailRow, ['grouponDetailId'], 0) : 0,
      price: grouponActiveTier
        ? grouponActiveTier.price
        : Number(pick(grouponInfo, ['grouponPrice', 'minGroupPrice', 'minGrouponPrice'], 0)),
    };
    // 阶梯团：下发当前档位 key，后端按档位价/成团人数结算（普通团无档位表，不带此字段）
    if (grouponActiveTier) data.groupNumKey = grouponActiveTier.key;
    if (grouponRecordId > 0) data.grouponPromotionRecordId = grouponRecordId;
    return data;
  };

  // 面板展示价 / 成团人数：阶梯团随当前档位联动；普通团沿用活动口径。
  // 注：getGrouponInfo 实际下发字段为 minGrouponPrice，旧 pick 列表漏了该键导致面板价恒空，一并对齐。
  const grouponPrice = grouponActiveTier
    ? grouponActiveTier.price
    : grouponInfo
      ? pick(grouponInfo, ['grouponPrice', 'minGroupPrice', 'minGrouponPrice', 'groupon_price'])
      : null;
  const grouponNum = grouponActiveTier
    ? grouponActiveTier.num
    : grouponInfo
      ? pickNumber(grouponInfo, ['minGroupNum', 'min_group_num'], 0)
      : 0;
  const commentGoodPercent = pickString(commentStat, ['goodPercent'], '0.00');
  const commentAverage = pickNumber(commentStat, ['averageRank'], 0);

  /** 跨境版折扣角标：现价 / 市场价 → 「x.x折」，无市场价或现价不低于市场价时不展示 */
  const discountFold = useMemo(() => {
    const market = Number(item.marketPrice);
    const current = Number(price);
    if (!(market > 0) || !(current > 0) || current >= market) return '';
    return String(Math.round((current / market) * 100) / 10);
  }, [item.marketPrice, price]);

  // —— 跨境版锚点长滚动：点击定位 + 滚动高亮（源码 changeType / sectionRefs / tab-main）——
  const [activeAnchor, setActiveAnchor] = useState('detail');
  // 与下方 sections 顺序一致（评价/售后受开关控制；此处先于 sections 声明，避免引用未初始化变量）
  const anchorKeys = [
    'detail',
    ...(commentEnabled === 1 ? ['comment'] : []),
    'consult',
    ...(afterSalesFlag ? ['service'] : []),
    'article',
  ];
  useEffect(() => {
    if (uiStyle !== 'overseas') return;
    const onScroll = () => {
      let current = anchorKeys[0];
      for (const key of anchorKeys) {
        const el = document.getElementById(`pds-sec-${key}`);
        if (el && el.getBoundingClientRect().top <= 150) current = key;
      }
      setActiveAnchor(current);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
    // anchorKeys 为组件内常量，无需进入依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uiStyle]);

  const scrollToAnchor = (key: string) => {
    const el = document.getElementById(`pds-sec-${key}`);
    if (el && typeof window !== 'undefined') {
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 76, behavior: 'smooth' });
    }
    setActiveAnchor(key);
  };

  // ==================== 内容块（三套布局共用，共享全部状态与交互）====================

  /** 源码 CommonCategoryNavigation / OverseasCategoryNavigation */
  const crumb = (
    <nav className="pds-crumb">
      <Link href="/">{t('首页')}</Link>
      <span>/</span>
      <Link href="/search">{t('全部商品')}</Link>
      <span>/</span>
      <span className="pds-crumb__current" title={item.productName || ''}>{item.productName}</span>
    </nav>
  );

  /** 跨境版顶部 flex_csb 右侧：分享至 + 社交渠道（源码 shareWidth） */
  const shareSocial = (
    <div className="pds-share-social">
      <span className="pds-share-social__title">{t('分享至')}</span>
      <button type="button" onClick={() => void openShare()}>{t('复制链接')}</button>
      <a
        href={`https://service.weibo.com/share/share.php?url=${encodeURIComponent(shareUrl)}&title=${encodeURIComponent(item.productName || '')}`}
        target="_blank"
        rel="noreferrer"
      >{t('微博')}</a>
      <a
        href={`https://sns.qzone.qq.com/cgi-bin/qzshare/cgi_qzshare_onekey?url=${encodeURIComponent(shareUrl)}&title=${encodeURIComponent(item.productName || '')}`}
        target="_blank"
        rel="noreferrer"
      >{t('QQ 空间')}</a>
      <button type="button" onClick={() => void openShare()}>{t('二维码')}</button>
    </div>
  );

  /**
   * 源码 pages/item/src/Product.vue 377 `.shop-info` 里是 components/product/ShopInfo.vue。
   * 类名照抄该文件：`.shop-info-wrap > .shop-main > .shop-logo + .name-warp(.name-link >
   * .name > .name-arrow + .shop-badge / .shop-rate > .rate-score …) + .shop-actions(.button-wrap >
   * .tig-button-no-ripple.action-btn > .button-content)`。
   */
  const shopCard = shopInfo ? (
    <div className="shop-info mp-shop-info">
      <div className="shop-info-wrap">
        <div className="shop-main">
          <div className="shop-logo">
            {pickString(shopInfo, ['shopLogo']) ? <img className="img" src={pickString(shopInfo, ['shopLogo'])} alt="" /> : null}
          </div>
          <div className="name-warp">
            <div className="name-link">
              <div className="name">
                {shopId > 0 ? <Link href={`/shop/${shopId}`}>{pickString(shopInfo, ['shopTitle'], '店铺')}</Link> : pickString(shopInfo, ['shopTitle'], '店铺')}
                <i className="name-arrow" />
                {pickString(shopInfo, ['shopBadge']) ? <span className="shop-badge">{pickString(shopInfo, ['shopBadge'])}</span> : null}
                <ShopLabelChips labels={Array.isArray(shopInfo.labels) ? shopInfo.labels : undefined} />
              </div>
              <div className="shop-rate">
                <span className="rate-score">{pickString(shopInfo, ['shopDetailedAddress'], '')}</span>
              </div>
            </div>
          </div>
          <div className="shop-actions">
            {shopId > 0 ? (
              <div className="button-wrap">
                {/* 此前是无 onClick 的死按钮（同卡店名才是链接），补齐跳转（2026-11-22 体检修复） */}
                <Link href={`/shop/${shopId}`}>
                  <button type="button" className="tig-button-no-ripple action-btn">
                    <span className="button-content">{t('进入店铺')}</span>
                  </button>
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  ) : null;

  /** 源码 ProductThumb / ProductThumbNew / OverseasThumb（含视频缩略图 + 播放） */
  const gallery = (
    <div className="pds-gallery">
      <div className="pds-gallery__main">
        {playingVideo >= 0 && videoList[playingVideo]?.videoUrl ? (
          <video
            key={videoList[playingVideo].videoUrl}
            src={videoList[playingVideo].videoUrl}
            controls
            autoPlay
            style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000' }}
          />
        ) : (
          <img src={mainImage} alt={item.productName} />
        )}
      </div>
      <div className="pds-gallery__thumbs">
        {pictures.map((pic: any, index: number) => (
          <button
            key={pic.picId || index}
            type="button"
            className={index === activeImage && !skuPic && playingVideo < 0 ? 'is-active' : ''}
            onMouseEnter={() => {
              setSkuPic('');
              setActiveImage(index);
              setPlayingVideo(-1);
            }}
            onClick={() => {
              setSkuPic('');
              setActiveImage(index);
              setPlayingVideo(-1);
            }}
          >
            <img src={pic.picThumb || pic.picUrl} alt="" />
          </button>
        ))}
        {videoList.map((video, index) => (
          <button
            key={`video-${index}`}
            type="button"
            className={playingVideo === index ? 'is-active' : ''}
            onMouseEnter={() => setPlayingVideo(index)}
            onClick={() => setPlayingVideo(index)}
          >
            <img src={video.videoCover || pictures[0]?.picThumb || ''} alt={t('商品视频')} />
            <span className="pds-gallery__video-icon" aria-hidden />
          </button>
        ))}
      </div>
    </div>
  );

  /** 经典版画廊下方 share_wish：商品编号 / 收藏 / 分享 */
  /** 源码 385 `.share_wish.flex`：386 `.product-number` + 388 `.product-tools`（390 收藏图标） */
  const galleryMeta = (
    <div className="share_wish flex">
      <span className="product-number" title={item.productSn || ''}>
        商品编号：{item.productSn || '-'}
      </span>
      <div className="product-tools">
        <span
          className={`iconfont-pc collect ico-color ${collected ? 'icon-yishoucang' : 'icon-shoucang'}`}
          onClick={() => void collect()}
        >
          <i>{collected ? '已收藏' : '收藏'}</i>
        </span>
        <button type="button" className="hand-pointer" onClick={() => void openShare()}>{t('分享')}</button>
      </div>
    </div>
  );

  /** 源码 overseas/Thumb.vue:39-42：跨境版收藏心形浮在主图右上角（经典版才放画廊下方 share_wish） */
  const collectButton = (
    <button
      type="button"
      className={`pds-os__collect${collected ? ' is-collected' : ''}`}
      onClick={() => void collect()}
      aria-label={collected ? t('已收藏') : t('收藏')}
      title={collected ? t('已收藏') : t('收藏')}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill={collected ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21.2l7.8-7.7 1.1-1.1a5.5 5.5 0 0 0 0-7.8z" />
      </svg>
    </button>
  );

  /** 源码 416 `.product_name`：417 `.name` / 420 `.productName > .tagName`(预售) + 424 `p.desc` */
  const heading = (
    <div className="product_name">
      {/* 源码 overseas/ProductInfo.vue .product_name 只有预售才带 .tagName，
          跨境版普通商品不显示「新品 / 热销 / 普通商品」这类前缀标签 */}
      {uiStyle !== 'overseas' && item.isNew ? <span className="tagName">{t('新品')}</span> : null}
      {uiStyle !== 'overseas' && item.isHot ? <span className="tagName">{t('热销')}</span> : null}
      {uiStyle !== 'overseas' && detail.deliveryModeText ? <span className="tagName">{detail.deliveryModeText}</span> : null}
      {outOfStock ? <span className="tagName">{t('已售罄')}</span> : null}
      {/*
        旧版 417/420 两个分支按 isPresale 切换；新版详情接口没有预售字段，
        所以固定走非预售分支 `.name`（预售版是 `.productName > .tagName`）。
      */}
      <div className="name">{item.productName}</div>
      {item.productBrief ? <p className="desc">{item.productBrief}</p> : null}
    </div>
  );

  /** 营销面板：秒杀 / 拼团 / 预售 / 进行中拼单（优惠券已拆为独立块，放在主价格下方） */
  const promos = (
    <>
      {grouponInfo ? (
        <ProductJoiningClient productId={productId} groupon={grouponInfo} skuId={selectedSku?.skuId ? Number(selectedSku.skuId) : skuId} number={quantity} />
      ) : null}
      {seckillPrice !== null && !priceGated ? (
        <div className="pds-panel pds-panel--seckill">
          <div className="pds-panel__row">
            <Tag color="red">{t('限时秒杀')}</Tag>
            <b className="pds-panel__price">{formatDisplayPrice(seckillPrice)}</b>
            {Number(price) > seckillPrice ? <del>{formatDisplayPrice(price)}</del> : null}
          </div>
          <p className="pds-panel__note">{t('秒杀价随规格变化，实际以下单结算为准')}</p>
        </div>
      ) : null}

      {grouponInfo && grouponPrice && !priceGated ? (
        <div className="pds-panel pds-panel--groupon">
          <div className="pds-panel__row">
            <Tag color="orange">{grouponRecordId > 0 ? '好友邀请参团' : '拼团'}</Tag>
            <b className="pds-panel__price">{formatDisplayPrice(grouponPrice)}</b>
            {grouponNum > 0 ? <span className="pds-panel__note">{grouponNum} 人成团</span> : null}
            {grouponNum > 0 ? <span className="pds-panel__note">已拼 {grouponJoined} 件</span> : null}
          </div>
          {/* 阶梯团档位选择（与 H5 对齐）：开团可选档，选中价/成团人数随档联动，
              grouponData 下发 groupNumKey；参团（带记录 id）档位锁定为该团档位，不提供改档 */}
          {grouponTiers.length > 1 && !grouponLockedTier ? (
            <div className="pds-panel__tiers">
              <span className="pds-panel__tiers-label">成团人数</span>
              {grouponTiers.map((tier) => (
                <button
                  type="button"
                  key={tier.key}
                  className={`pds-tier${grouponActiveTier?.key === tier.key ? ' is-active' : ''}`}
                  onClick={() => setGrouponTierKey(tier.key)}
                >
                  {tier.num} 人 · {formatDisplayPrice(tier.price)}
                </button>
              ))}
            </div>
          ) : null}
          {grouponLockedTier ? (
            <p className="pds-panel__note">
              该团档位：{grouponLockedTier.num} 人成团 · {formatDisplayPrice(grouponLockedTier.price)}（参团不可改档）
            </p>
          ) : null}
          {/* 旧版无「去拼团」跳转：参团/开团由本页加购按钮承担（grouponData 随 addToCart 下发）；
              进行中拼单列表（旧 ProductJoining）在中优先级批次补齐 */}
          {grouponRecordId > 0 ? (
            <p className="pds-panel__note">你正在参加好友发起的拼团，选择规格后点击「立即购买 / 加入购物车」即参团</p>
          ) : null}
        </div>
      ) : null}

      {presaleInfo || Number((item as any).prepayPrice) > 0 ? (
        <div className="pds-panel pds-panel--presale">
          <div className="pds-panel__row">
            <Tag color="blue">{t('预售')}</Tag>
            {presaleDeposit > 0 ? <b>定金 {formatDisplayPrice(presaleDeposit)}</b> : null}
            {Number((item as any).prepayPrice) > 0 ? <span>预售价 {formatDisplayPrice((item as any).prepayPrice)}</span> : null}
          </div>
          {presaleInfo && typeof presaleInfo === 'object' ? (
            <p className="pds-panel__note">
              {pickString(presaleInfo, ['presaleStartTime', 'startTime', 'preSaleStartTime'], '')}
              {pickString(presaleInfo, ['presaleEndTime', 'endTime', 'preSaleEndTime'], '') ? ' 至 ' : ''}
              {pickString(presaleInfo, ['presaleEndTime', 'endTime', 'preSaleEndTime'], '')}
            </p>
          ) : null}
        </div>
      ) : null}

    </>
  );

  /** 优惠券面板：独立成块，由三套布局统一放在主价格下方 */
  const couponBlock = coupons.length ? (
        <div className="pds-panel pds-panel--coupon">
          <div className="pds-panel__head">
            <span>{t('优惠券')}</span>
            <Link href="/coupon/list">领券中心 &gt;</Link>
          </div>
          <div className="pds-coupons">
            {(couponExpanded ? coupons : coupons.slice(0, 3)).map((coupon) => {
              const received = Number(coupon.isReceive) === 1;
              const min = Number(coupon.minOrderAmount || 0);
              return (
                <div className={`pds-coupon${received ? ' is-received' : ''}`} key={coupon.couponId}>
                  <div className="pds-coupon__value">
                    {Number(coupon.couponType) === 2 ? (
                      <>
                        {Number(coupon.couponDiscount || 0)}
                        <small>{t('折')}</small>
                      </>
                    ) : (
                      `${formatPrice(coupon.couponMoney || 0)}`
                    )}
                  </div>
                  <div className="pds-coupon__main">
                    <div className="pds-coupon__name">{coupon.couponName || t('优惠券')}</div>
                    <div className="pds-coupon__desc">
                      {coupon.couponDesc || (min > 0 ? t('满{n}可用', { n: min.toLocaleString('zh-CN') }) : t('无门槛可用'))}
                    </div>
                  </div>
                  <Button size="small" theme={received ? 'borderless' : 'solid'} type="primary" disabled={received} onClick={() => void claimCoupon(coupon)}>
                    {received ? '已领取' : '领取'}
                  </Button>
                </div>
              );
            })}
          </div>
          {coupons.length > 3 ? (
            <button type="button" className="pds-coupon__more" onClick={() => setCouponExpanded((value) => !value)}>
              {couponExpanded ? t('收起') : `${t('查看全部优惠券')}（${coupons.length}）`}
            </button>
          ) : null}
        </div>
  ) : null;

  /**
   * 源码 components/product/ProductInfo.vue 123–157 `.basic.bg`：市场价 / 本站价 / 评价 / 优惠活动；
   * 237–263 `.basic-info`：销量 / 服务。旧版老 UI 分支（`uiVersion !== 'new'`）的标记结构。
   * 价格用旧版 FormatPrice 的产物结构 `<div class="price align-bottom"><div class="util">…`
   *
   * 跨境版分流：overseas/ProductInfo.vue 204–224 的 `.item.main-price-box` 是
   * 「主价（24/36px）+ 划线市场价」同一基线行，销量是「已售 N 件」小灰字行；
   * 与经典版「市场价：/本站价：」标签行式结构不同，故按 uiStyle 分别渲染。
   */
  const priceParts = splitDisplayPrice(price);
  const marketPriceParts = splitDisplayPrice(item.marketPrice);

  const priceBlock =
    priceGated && gateCopy ? (
      /* 价格门控（第 2 期）：价格位只渲染门控文案（点击去登录/认证），
         不露划线价/折扣（后端已置空，此处亦不渲染价格结构） */
      <div className="basic">
        <div className="item main-price-box">
          <div className="price1">
            <Link href={gateCopy.href}>
              <div className="price align-bottom">
                <div className="num pds-inquiry-word">{t(gateCopy.text)}</div>
              </div>
            </Link>
          </div>
        </div>
      </div>
    ) : uiStyle === 'overseas' ? (
      <div className="basic" aria-live="polite">
        <div className="item main-price-box">
          {selectedInquiry ? (
            /* 询价态：价格位同位显示「询价」，不露任何价格/划线价/折扣 */
            <div className="price1">
              <div className="price align-bottom">
                <div className="num pds-inquiry-word">{t('询价')}</div>
              </div>
            </div>
          ) : (
            <>
              <div className="price1">
                <div className="price align-bottom">
                  <div className="util">{priceParts.symbol || '¥'}</div>
                  <div className="num">{priceParts.integer}{priceParts.decimals}{priceParts.suffix}</div>
                </div>
              </div>
              {Number(item.marketPrice) > 0 ? (
                <div className="market_price">
                  <div className="price align-bottom">
                    <div className="util" style={{ textDecoration: 'line-through', fontSize: 'inherit' }}>{priceParts.symbol || '¥'}</div>
                    <div className="num" style={{ textDecoration: 'line-through' }}>{marketPriceParts.integer}{marketPriceParts.decimals}{marketPriceParts.suffix}</div>
                  </div>
                </div>
              ) : null}
              {discountFold ? <span className="pds-os__discount">{discountFold}{t('折')}</span> : null}
            </>
          )}
        </div>
        {commentTotal > 0 ? (
          <div className="item">
            <div className="rank-info">
              <div className="star">
                <span className={`icon-star icon-star-${commentAverage || 5}`} />
              </div>
              <div className="evaluate">
                {t('已有')} <span className="font-color"> {commentTotal}</span> {t('人评价')}，{commentGoodPercent}% {t('好评')}
              </div>
            </div>
          </div>
        ) : null}
        <div className="item pds-os__sold">
          <div className="num">
            {t('已售')} {item.virtualSales ?? item.sales ?? 0} {t('件')}
          </div>
        </div>
        {/* 优惠券只在上方领券面板展示（可领取），此处不再重复一排不可点的券名标签 */}
      </div>
    ) : (
    <>
      <div className="basic bg">
        {Number(item.marketPrice) > 0 && !selectedInquiry ? (
          <div className="item">
            <div className="tit">{t('市场价')}：</div>
            <div className="market_price">
              <div className="price align-bottom">
                <div className="util" style={{ textDecoration: 'line-through', fontSize: 'inherit' }}>{priceParts.symbol || '¥'}</div>
                <div className="num" style={{ textDecoration: 'line-through' }}>{marketPriceParts.integer}{marketPriceParts.decimals}{marketPriceParts.suffix}</div>
              </div>
            </div>
          </div>
        ) : null}
        <div className="item">
          <div className="tit">{t('本站价')}：</div>
          {selectedInquiry ? (
            /* 询价态：价格位同位显示「询价」 */
            <div className="price1">
              <div className="price align-bottom">
                <div className="num pds-inquiry-word">{t('询价')}</div>
              </div>
            </div>
          ) : (
            <div className="price1">
              <div className="price align-bottom">
                <div className="util">{priceParts.symbol || '¥'}</div>
                <div className="num">{priceParts.integer}{priceParts.decimals}{priceParts.suffix}</div>
              </div>
            </div>
          )}
          {commentTotal > 0 ? (
            <div className="rank-info">
              <div className="tit2">{t('评价')}：</div>
              <div className="star">
                <span className={`icon-star icon-star-${commentAverage || 5}`} />
              </div>
              <div className="evaluate">
                {t('已有')} <span className="font-color"> {commentTotal}</span> {t('人评价')}，{commentGoodPercent}% {t('好评')}
              </div>
            </div>
          ) : null}
        </div>
        {/* 优惠券只在营销面板展示（可领取），此处不再重复一排不可点的券名标签 */}
      </div>
      <div className="basic-info">
        <div className="item">
          <div className="tit">{t('销量')}：</div>
          <div className="num">{item.virtualSales ?? item.sales ?? 0} {t('件')}</div>
        </div>
      </div>
    </>
    );

  const attrs = detail.attrList?.normal?.length ? (
    <div className="pds-attrs">
      {detail.attrList.normal.map((attr: any) => (
        <div key={attr.attrName}>
          <span>{attr.attrName}</span>
          <b>{Array.isArray(attr.attrList) ? attr.attrList.map((v: any) => v.attrValue).filter(Boolean).join(' / ') : attr.attrList || '-'}</b>
        </div>
      ))}
    </div>
  ) : null;

  /**
   * 带价附加属性（attr_type=2，旧版 components/product/ProductAttr.vue）。
   *
   * 每项是一个可点击标签：文案 + 价格（attrPrice）。点击选中/取消，
   * 选中结果以 attributesId 逗号串提交（与旧版 checkedAttrs.join(",") 一致）。
   * 后端 group_attributes 已按 attr_type 分出 extra 并带 attr_price（见
   * crates/services/src/catalog/product_manage.rs:1484），此前仅前端未渲染。
   */
  const extraAttrs = (detail.attrList as any)?.extra as Array<Record<string, any>> | undefined;
  const extraAttrBlock = Array.isArray(extraAttrs) && extraAttrs.length ? (
    <div className="pds-extra-attrs">
      {extraAttrs.map((group, groupIndex) => (
        <div className="pds-extra-attrs__group" key={group.attrName ?? groupIndex}>
          <div className="pds-extra-attrs__title">{group.attrName}</div>
          <div className="pds-extra-attrs__list">
            {(Array.isArray(group.attrList) ? group.attrList : []).map((sub: any) => {
              const active = selectedExtraAttrs[groupIndex] === sub.attributesId;
              return (
                <button
                  type="button"
                  key={sub.attributesId ?? `${groupIndex}-${sub.attrValue}`}
                  className={`pds-extra-attrs__tag${active ? ' is-active' : ''}`}
                  onClick={() => toggleExtraAttr(groupIndex, sub.attributesId)}
                >
                  <span className="pds-extra-attrs__value">{sub.attrValue}</span>
                  {sub.attrPrice !== undefined && sub.attrPrice !== null && sub.attrPrice !== '' ? (
                    <span className="pds-extra-attrs__price">{formatDisplayPrice(sub.attrPrice)}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  ) : null;

  /**
   * B2B 批量采购 Tab（源码 components/product/B2bTab.vue：单品采购 / 批量采购）。
   * 仅 B2B 场景 + 多规格 + bulkPurchase=1 时出现。
   */
  const b2bTab = isB2BMode ? (
    <div className="pds-b2b-tab">
      <button
        type="button"
        className={`pds-b2b-tab__item${b2bTabIndex === 0 ? ' is-active' : ''}`}
        onClick={() => setB2bTabIndex(0)}
      >
        {t('单品采购')}
      </button>
      <button
        type="button"
        className={`pds-b2b-tab__item${b2bTabIndex === 1 ? ' is-active' : ''}`}
        onClick={() => setB2bTabIndex(1)}
      >
        {t('批量采购')}
      </button>
    </div>
  ) : null;

  /**
   * B2B 批量 SKU 列表 + 合计（源码 components/product/B2bSku.vue + ProductAmount.vue）。
   * 每个 SKU 一行：规格名 / 单价 / 库存 / 采购数量。
   */
  const b2bPanel = isB2BMode && b2bTabIndex === 1 ? (
    <div className="pds-b2b">
      <div className="pds-b2b__list">
        {b2bSkuList.map((row, index) => (
          <div className="pds-b2b__row" key={String(row.skuId ?? index)}>
            <div className="pds-b2b__title">{row.title || t('规格')}</div>
            <div className="pds-b2b__meta">
              {Number(row.isInquiry) === 1 ? (
                /* 询价行：价格列显示「询价」，点击打开该型号的留资表单；数量禁填、不进合计 */
                <button
                  type="button"
                  className="pds-b2b__inquiry"
                  onClick={() => {
                    setInquirySku({ skuId: Number(row.skuId) || undefined, skuValue: String(row.title || '') });
                    setInquiryOpen(true);
                  }}
                >
                  {t('询价')}
                </button>
              ) : (
                <span className="pds-b2b__price">{formatDisplayPrice(row.price)}</span>
              )}
              <span className="pds-b2b__stock">{t('库存')}：{Number(row.stock || 0)}</span>
            </div>
            <InputNumber
              className="pds-b2b__num"
              min={0}
              max={Number(row.stock || 0)}
              value={Number(row.num || 0)}
              disabled={Number(row.isInquiry) === 1}
              onChange={(value) => changeB2bNum(index, Number(value) || 0)}
            />
          </div>
        ))}
      </div>
      {b2bAmount && Number(b2bAmount.count || 0) > 0 ? (
        <div className="pds-b2b__total">
          <span>{t('合计')}{Number(b2bAmount.count || 0)}{t('件')}</span>
          <span>{t('商品金额')}：{formatPrice(b2bAmount.total)}</span>
        </div>
      ) : null}
    </div>
  ) : null;

  const overseas = uiStyle === 'overseas';
  const showUpstreamOptions = upstreamSpecs.length > 0 && (!skuList.length || skuList.every(row =>
    upstreamSpecs.some(spec => Number(spec.skuId) === Number(row.skuId))));
  const delivery = selectedUpstreamSpec?.fulfillmentType === 'buff'
    ? selectedUpstreamSpec.fulfillmentMode === 'link'
      ? parseFormSchema(selectedUpstreamSpec.formSchema)?.timing === 'after'
        ? t('付款后在订单中填写')
        : t('付款后凭履约链接填写')
      : t('下单时需填写履约表单')
    : t('付款后自动交付');

  const specGroups = showUpstreamOptions ? (
    <>
      <ProductSpecGroup
        overseas={overseas}
        name={t('规格')}
        delivery={selectedUpstreamSpec?.status === 1 && stock > 0 ? delivery : undefined}
        options={selectableSpecs.map(spec => {
          const selected = selectedUpstreamSpec?.bindingId === spec.bindingId;
          const row = skuList.find(sku => Number(sku.skuId) === Number(spec.skuId));
          const hidePrice = priceGated || selectedInquiry || skuIsInquiry(row, productIsInquiry);
          return {
            id: spec.bindingId,
            label: spec.displayName,
            selected,
            price: hidePrice ? undefined : formatPrice(spec.salePrice),
            stock: `${t('库存')} ${Number(spec.stock)}`,
            unavailable: spec.status === 3 ? t('已失效') : spec.status !== 1 || Number(spec.stock) <= 0 ? t('售罄') : undefined,
            onSelect: () => { if (!selected) selectUpstreamSpec(spec); },
          };
        })}
      />
      {!overseas && selectedUpstreamSpec ? (
        <div style={{ fontSize: 13, color: '#666', marginTop: 6 }}>
          {t('库存')} {Number(selectedUpstreamSpec.stock)} {t('件')} · {delivery}
        </div>
      ) : null}
    </>
  ) : skuGroups.length ? (
    skuGroups.map(group => (
      <ProductSpecGroup
        key={group.name}
        overseas={overseas}
        name={group.name}
        options={group.values.map(value => ({
          id: `${value.value}-${value.attributesId}`,
          label: value.value,
          image: value.picThumb || value.pic,
          selected: selected[group.name] === value.value,
          unavailable: value.stock === 0 ? t('缺货') : undefined,
          onSelect: () => toggleSpec(group, value),
        }))}
      />
    ))
  ) : skuList.length > 1 ? (
    <ProductSpecGroup
      overseas={overseas}
      name={t('规格')}
      options={skuList.map(row => ({
        id: Number(row.skuId),
        label: (row.skuData || []).map(entry => `${entry.name || ''}：${entry.value || ''}`).join(' / ')
          || row.skuValue?.replace(/\|/g, ' / ') || t('规格 {id}', { id: row.skuId }),
        selected: Number(row.skuId) === Number(skuId),
        unavailable: Number(row.skuStock ?? 0) <= 0 || row.isEnabled === 0 ? t('缺货') : undefined,
        onSelect: () => {
          const nextSkuId = Number(row.skuId);
          if (nextSkuId === skuId) return;
          setSkuId(nextSkuId);
          setQuantity(1);
          setSkuPic(row.picUrl || row.picThumb || '');
          const url = new URL(window.location.href);
          url.searchParams.set('skuId', String(nextSkuId));
          window.history.replaceState({ ...window.history.state }, '', url.href);
        },
      }))}
    />
  ) : null;

  const sku = specGroups && (
    <div className="mp-product-sku">
      {overseas ? specGroups : <div className="product-sku-info product-sku-info-overseas">{specGroups}</div>}
    </div>
  );

  /**
   * 源码 components/product/B2bSku.vue（第 2–23 行，老 UI 分支）：
   * `.b2b-sku > .b2b-sku-content > .sku-item(.title + .price-box(.stock) + .num)`。
   * 逐档价格用旧版 FormatPrice 的产物结构。
   */
  /* 商品级询价时阶梯价整块不渲染（价格位不露价）；部分型号询价时阶梯价为有价型号口径，保留 */
  const wholesale = wholesalePriceList.length && !productIsInquiry && !priceGated ? (
    <div className="mp-b2b-sku">
      <div className="b2b-sku">
      <div className="b2b-sku-content">
        {wholesalePriceList.map((tier, index) => {
          const tierNum = pickNumber(tier, ['minNum', 'min_num', 'startNum', 'start_num'], 0);
          const tierPrice = pick(tier, ['price', 'wholesalePrice', 'wholesale_price'], 0);
          const tierParts = splitDisplayPrice(tierPrice);
          return (
            <div className="sku-item" key={index}>
              <div className="title">{tierNum ? `${tierNum}${t('件起')}` : t('批量价')}</div>
              <div className="price-box">
                <div className="price align-bottom">
                  <div className="util">{priceParts.symbol || '¥'}</div>
                  <div className="num">{tierParts.integer}{tierParts.decimals}{tierParts.suffix}</div>
                </div>
                <div className="stock">{stock}{t('件可售')}</div>
              </div>
              <div className="num">
                <InputNumber min={0} max={stock} value={0} disabled />
              </div>
            </div>
          );
        })}
      </div>
      </div>
    </div>
  ) : null;

  const quantityInput = (
    <InputNumber
      aria-label={t('数量')}
      hideButtons={overseas}
      min={minQuantity}
      max={maxQuantity}
      value={quantity}
      disabled={outOfStock}
      onChange={(value) => changeQuantity(Math.max(minQuantity, Math.min(maxQuantity, Number(value) || minQuantity)))}
    />
  );
  const qty = (
    <div className="number-box">
      <div className="title">{t('数量')}{overseas ? '' : '：'}</div>
      <div className="con">
        {overseas ? (
          <div className="pds-os__stepper">
            <button
              type="button"
              aria-label={t('减少数量')}
              disabled={outOfStock || quantity <= minQuantity}
              onClick={() => changeQuantity(quantity - 1)}
            ><IconMinusStroked aria-hidden="true" /></button>
            {quantityInput}
            <button
              type="button"
              aria-label={t('增加数量')}
              disabled={outOfStock || quantity >= maxQuantity}
              onClick={() => changeQuantity(quantity + 1)}
            ><IconPlusStroked aria-hidden="true" /></button>
          </div>
        ) : quantityInput}
        {!overseas || limit > 0 || minBuy >= 2 ? (
          <span className="stock-text">
            {overseas ? '' : t('件')}
            {limit > 0 ? `（${t('限购')} ${limit} ${t('件')}）` : ''}
            {minBuy >= 2 ? `（${t('起售')} ${minBuy} ${t('件')}）` : ''}
          </span>
        ) : null}
      </div>
    </div>
  );

  /**
   * 数量区：批量采购模式下用批量面板替代单品数量选择器。
   * 旧版 ProductInfo.vue：<template v-if="tabIndex !== 1"> 才渲染 ProductSku 与数量步进器，
   * 批量模式（tabIndex===1）只渲染 ProductB2bSku。
   * 询价态（单品采购）隐藏数量步进器；批量面板保留（行内带询价入口）。
   */
  /* 询价态数量选择器与普通商品一致展示（用户口径 2026-11-17：除价格与立即购买外其他不变） */
  const qtyBlock = isB2BMode && b2bTabIndex === 1 ? b2bPanel : qty;

  // 旧版 ProductInfo 用 product.productType 判断预约商品（5/6）；新接口字段同名，缺失时按普通商品处理
  const isReservation = Number((item as any).productType) === 5 || Number((item as any).productType) === 6;

  /**
   * 绑卡组商品（原版有，giftmall 三端实查）：giftCardGroupsId>0 或卡类商品
   * productType 7/8（电子卡券/礼品卡商品）——详情页无「加入购物车」、只有「立即购买」。
   * 前台详情 VO 通常不下发 giftCardGroupsId，故以 productType 为主判据、字段存在时一并识别。
   */
  const isGiftCardProduct =
    Number((item as any).giftCardGroupsId || 0) > 0 ||
    Number((item as any).productType) === 7 ||
    Number((item as any).productType) === 8;

  /**
   * 源码 components/product/ProductInfo.vue 350–463：`.add_cart` 内是 ProductBuy（Buy.vue）
   * 包住的旧版按钮 —— `.buy(.disabled) > .buy-btn`（加购）/ `.buy > .buy-btn.buynow`（立即购买）；
   * 售罄且非预约商品时换成 `.buy-btn.buynow` 的「查看其他商品」跳 /search。
   */
  const actions = (
    <div className="add_cart">
      {priceGated && gateCopy ? (
        /* 价格门控（第 2 期）：未认证不给购买入口，只给登录/认证入口；
           后端在加购/改量/下单三处同样拦截，前台隐藏只是体验层。 */
        <div className="buy mp-buy">
          <Link href={gateCopy.href}>
            <button type="button" className="buy-btn buynow">{t(gateCopy.text)}</button>
          </Link>
        </div>
      ) : selectedInquiry ? (
        /* 询价态（用户口径 2026-11-17）：与普通商品完全一致，仅「立即购买」换成「立即询价」——
           加入购物车保留原样（走标准 add()，后端校验结果由 Toast 呈现），价格位另行显示「询价」 */
        <>
          <div
            className={`buy mp-buy${outOfStock || skuDisabled || requireSku ? ' disabled' : ''}`}
            onClick={() => { if (!outOfStock && !skuDisabled && !requireSku) void add(); }}
          >
            <button type="button" className="buy-btn" disabled={outOfStock || skuDisabled || requireSku}>
              {overseas ? <IconCartStroked aria-hidden="true" /> : null}
              {adding ? t('加入中…') : t('加入购物车')}
            </button>
          </div>
          <div className="buy mp-buy" onClick={openInquiryForSelected}>
            <button type="button" className="buy-btn buynow">{t('立即询价')}</button>
          </div>
        </>
      ) : outOfStock && !isReservation ? (
        <div className="buy">
          <Link href="/search">
            <button type="button" className="buy-btn buynow">{t('查看其他商品')}</button>
          </Link>
        </div>
      ) : (
        <>
          {/* 绑卡组商品只留「立即购买」（原版口径，见 isGiftCardProduct） */}
          {!isGiftCardProduct ? (
            <div
              className={`buy mp-buy${outOfStock || skuDisabled || requireSku ? ' disabled' : ''}`}
              onClick={() => { if (!outOfStock && !skuDisabled && !requireSku) void add(); }}
            >
              <button type="button" className="buy-btn" disabled={outOfStock || skuDisabled || requireSku}>
                {overseas ? <IconCartStroked aria-hidden="true" /> : null}
                {adding ? t('加入中…') : t('加入购物车')}
              </button>
            </div>
          ) : null}
          <div
            className={`buy mp-buy${outOfStock || skuDisabled || requireSku ? ' disabled' : ''}`}
            onClick={() => { if (!outOfStock && !skuDisabled && !requireSku) void add('buy'); }}
          >
            <button type="button" className="buy-btn buynow" disabled={outOfStock || skuDisabled || requireSku}>
              {overseas ? <IconShoppingBagStroked aria-hidden="true" /> : null}
              {isReservation ? t('立即预约') : t('立即购买')}
            </button>
          </div>
        </>
      )}
      <RawImageDownloadButton productId={productId} shopId={shopId || undefined} />
    </div>
  );

  const tips = (
    <>
      {requireSku ? <p className="pds-tips">{t('请选择完整规格后购买')}</p> : null}
      {outOfStock ? <p className="pds-tips">{t('该商品暂时缺货，敬请期待')}</p> : null}
    </>
  );

  /**
   * 服务说明（源码 ProductInfo.vue「服务：」行）：后台按商品配置 `serviceList`，
   * 每项带 `icoImg` 图标；老 UI 是「图标 + 名称」平铺，不做点击展开。
   * 商品未配置服务时整块不渲染（与 Java `getServiceList` 一致）。
   */
  const serviceItems = Array.isArray(detail.serviceList) ? detail.serviceList : [];
  const services = serviceItems.length ? (
    <div className="serviceAction">
      <div className="goods_desc shouhou advisory" id="shouhou">
        {serviceItems.map((row: any, index: number) => {
          const name = String(row.productServiceName || '');
          if (!name) return null;
          const icon = String(row.icoImg || '');
          const desc = String(row.productServiceDesc || '');
          return (
            <div className="item" key={row.productServiceId ?? index}>
              <div className="tit" title={desc || undefined}>
                {icon ? <img className="ico" src={icon} alt="" width={15} height={15} /> : null}
                {name}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  ) : null;

  /**
   * 付费内容（type=4，原版有·我方补齐）：后端按 isBuy 门控下发——已购才有
   * paidContent 全文，未购为 null。此处已购时按块渲染（pic 图片块 / text
   * 富文本块；文本内链接是真实 <a>，天然可点击，与原版 PC 一致），每个
   * 文本块下再附交付链接行（打开/复制），不依赖富文本锚点。未购维持
   * 现有渲染（不显示付费区）。
   */
  const paidBlocks: Array<Record<string, any>> = Array.isArray((item as any).paidContent)
    ? ((item as any).paidContent as Array<Record<string, any>>)
    : [];
  const paidProduct=Number((item as any).productType)===4;
  const paidSku=Number(selectedSku?.skuId||skuId);
  const permitted=paidBlocks.filter(b=>b.type!=='unit'||!paidSku||b.ownedSkuIds?.includes(paidSku));
  const showPaidContent =
    Number((item as any).productType) === 4 && Number((item as any).isBuy) === 1 && permitted.length > 0;
  const allPaidFiles: Array<Record<string, any>> = Array.isArray((item as any).deliveryFiles)
    ? (item as any).deliveryFiles : [];
  const inlineIds = new Set(paidBlocks.flatMap(b => (b.parts || [])
    .filter((p:any) => p.kind === 'file').map((p:any) => p.fileId)));
  const paidContentBlock = showPaidContent ? (
    <div className="paid-content">
      {permitted.map((unit, index) => {
        const block=unit.legacy||unit;
        return block.type==='unit'? (block.k===2?null:<details key={unit.id||index} style={{padding:"16px 0",borderBottom:"1px solid #eee"}}><summary style={{cursor:"pointer",fontWeight:600}}>{unit.title}</summary>{(unit.parts||[]).map((part:any,i:number)=>
          part.kind === 'link' ? (/^https?:\/\/[^\s]+$/i.test(part.url) ?
            <p key={i} style={{overflowWrap:'anywhere'}}><a href={part.url} target="_blank" rel="noopener noreferrer">{part.label?.trim() || part.url} ↗</a></p> : null) :
          part.kind === 'file' ? (allPaidFiles.some(f=>f.fileId===part.fileId) ?
            <DeliveryFileRows key={i} files={allPaidFiles.filter(f=>f.fileId===part.fileId) as any}/> :
            <p key={i}>附件暂不可用</p>) :
          part.pic?<figure key={i} style={{margin:"12px 0"}}><img src={part.src} alt={part.caption||""} style={{maxWidth:"100%"}}/><figcaption>{part.caption}</figcaption></figure>:<p key={i} style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{part.text}</p>)}</details>):block.videoUrl?<video key={index} controls src={block.videoUrl}/>:
        block.type === 'pic' || block.pic ? (
          <img className="el-img" key={index} src={String(block.pic || '')} alt={item.productName || ''} />
        ) : block.html ? (
          <div key={index}>
            <div className="desc-text-item" dangerouslySetInnerHTML={{ __html: String(block.html) }} />
            <DeliveryLinkRows html={String(block.html)} />
          </div>
        ) : null;
      })}
    </div>
  ) : null;

  /**
   * 交付附件（文件型交付，我方新增）：后端按 isBuy 门控下发
   * `item.deliveryFiles`（未购恒空、不下发文件名），已购时在付费
   * 内容下方呈现附件行，下载点击走令牌申领（接口层强校验）。
   */
  const deliveryFiles = allPaidFiles.filter(file => !inlineIds.has(file.fileId) &&
    (!paidBlocks.some(b => b.fileId === file.fileId) || permitted.some(b => b.fileId === file.fileId)));
  const deliveryFilesBlock = deliveryFiles.length ? (
    <div className="delivery-files">
      <DeliveryFileRows files={deliveryFiles as any} />
    </div>
  ) : null;

  // —— 可复用内容：详情描述 / 规格参数 / 评价列表 / 咨询列表 ——
  const descContent = (
    <div className="pds-desc">
      {paidContentBlock}
      {deliveryFilesBlock}
      {(detail.descArr || []).map((desc, index) =>
        desc.type === 'pic' || desc.pic ? (
          <img key={index} src={desc.pic} alt="" />
        ) : desc.html ? (
          <div key={index} dangerouslySetInnerHTML={{ __html: desc.html }} />
        ) : null,
      )}
      {!detail.descArr?.length && !showPaidContent && !deliveryFiles.length ? <p className="pds-empty">{t('暂无详情')}</p> : null}
    </div>
  );

  const paramsContent = (
    <div className="pds-params">
      <div><span>{t('商品名称')}</span><b>{item.productName}</b></div>
      <div><span>{t('商品编号')}</span><b>{item.productSn || '-'}</b></div>
      <div><span>{t('库存')}</span><b>{stock}</b></div>
      <div><span>{t('上架时间')}</span><b>{formatDateTime(item.addTime) || '-'}</b></div>
      {/* SKU 行没有顶层 name/value 字段（规格在 skuData/skuValue 里），此前恒渲染「： / ：」（2026-11-22 体检修复） */}
      {skuList.length ? <div><span>{t('规格')}</span><b>{skuList.map((row: any) => (Array.isArray(row.skuData) && row.skuData.length ? row.skuData.map((d: any) => `${d.name || ''}：${d.value || ''}`).join(' ') : String(row.skuValue || '').replace(/\|/g, ' '))).filter(Boolean).join(' / ')}</b></div> : null}
      {detail.attrList?.normal?.length ? detail.attrList.normal.map((attr: any) => (
        <div key={attr.attrName}><span>{attr.attrName}</span><b>{Array.isArray(attr.attrList) ? attr.attrList.map((v: any) => v.attrValue).filter(Boolean).join(' / ') : '-'}</b></div>
      )) : null}
    </div>
  );

  const commentContent = (
    <div className="pds-comments">
      <div className="pds-comments__stat">
        <div>
          <div className="pds-comments__score">{commentAverage || 0}<span>{t('分')}</span></div>
          <div className="pds-comments__total">共 {commentTotal} 条评价</div>
        </div>
        <div className="pds-comments__bars">
          <div>好评率：{commentGoodPercent}%</div>
          <div>好评 {pickNumber(commentStat, ['goodCount'], 0)} · 中评 {pickNumber(commentStat, ['moderateCount'], 0)} · 差评 {pickNumber(commentStat, ['badCount'], 0)}</div>
        </div>
      </div>
      {comments.length ? (
        <>
          {comments.map((comment, index) => {
            const pics = Array.isArray(comment.showPics) ? comment.showPics : [];
            return (
              <div className="pds-comment" key={comment.commentId || index}>
                <div className="pds-comment__head">
                  {comment.avatar ? <img src={comment.avatar} alt="" /> : null}
                  <b>{comment.username || comment.nickname || '匿名用户'}</b>
                  <span className="pds-comment__stars">{'★'.repeat(Number(comment.commentRank || 5))}</span>
                  <span className="pds-comment__time">{formatDateTime(comment.addTime)}</span>
                </div>
                <p className="pds-comment__text">{comment.content || ''}</p>
                {pics.length ? (
                  <div className="pds-comment__pics">
                    {pics.slice(0, 6).map((pic, picIndex) => (
                      <img
                        key={picIndex}
                        src={typeof pic === 'string' ? pic : pickString(pic as Record<string, any>, ['picUrl', 'url', 'pic'])}
                        alt=""
                      />
                    ))}
                  </div>
                ) : null}
                {(comment.replies || []).map((reply, replyIndex) => (
                  <div className="pds-reply" key={replyIndex}>
                    商家回复：{pickString(reply, ['content', 'replyContent', 'reply_content'])}
                  </div>
                ))}
              </div>
            );
          })}
          {comments.length < commentTotal ? (
            <div className="pds-more"><Button loading={commentLoading} onClick={() => void loadMoreComments()}>{t('加载更多评价')}</Button></div>
          ) : null}
        </>
      ) : (
        <p className="pds-empty">{commentLoading ? '评价加载中...' : '暂无评价'}</p>
      )}
    </div>
  );

  const consultContent = (
    <div className="pds-consults">
      <div className="pds-consults__note">共 {consultTotal} 条咨询，咨询内容由商家回复后展示。</div>
      <div className="pds-consult-form">
        <textarea
          rows={3}
          maxLength={500}
          value={consultText}
          placeholder={t('请输入您想咨询的问题')}
          onChange={(event) => setConsultText(event.target.value)}
        />
        <Button theme="solid" type="primary" loading={consultSubmitting} onClick={() => void submitConsult()}>{t('提交咨询')}</Button>
      </div>
      {consults.length ? (
        <>
          {consults.map((consult, index) => (
            <div className="pds-consult" key={consult.id || index}>
              <div className="pds-consult__head">
                <b>{consult.username || '会员'}</b>
                <span>{formatDateTime(consult.addTime || consult.createTime)}</span>
              </div>
              <p className="pds-consult__text">{consult.content || consult.title || ''}</p>
              {consult.replyContent ? <div className="pds-reply">商家回复：{consult.replyContent}</div> : null}
            </div>
          ))}
          {consults.length < consultTotal ? (
            <div className="pds-more"><Button loading={consultLoading} onClick={() => void loadMoreConsults()}>{t('加载更多咨询')}</Button></div>
          ) : null}
        </>
      ) : (
        <p className="pds-empty">{consultLoading ? '咨询加载中...' : '暂无咨询'}</p>
      )}
    </div>
  );

  /**
   * 经典版：源码 pages/item/src/ProductDetailTabs.vue（289 行）的 Tab 区。
   * `.lyecs_main > .goods_tab_wrap.sticky-element > .tabs > ul.flex > li > a.tab_a(.current) > span`
   * 内容区 `.goods_desc(.paidcontent/.shouhou/.goods_ask) > .tab_title > h2 > span.icon`，
   * 产品详情里先 `.goods_description`（付费内容）→ `.shuxin.flex`（属性）→ `.goods_description`（富文本）。
   * 旧版没有单独「规格参数」Tab，属性是 `.shuxin` 放在产品详情里，所以这里也不单列。
   */
  const tabs = (
    // 生成样式为 .mp-product-tabs { .lyecs_main { ... } }，必须父子嵌套（对齐旧版组件根结构）
    <div className="mp-product-tabs">
      <div className="lyecs_main">
      <div className="goods_tab_wrap sticky-element">
        <div className="tabs">
          <ul className="flex">
            <li onClick={() => setTab('detail')}>
              <a href="javascript:;" tab-data="info" className={`tab_a${tab === 'detail' ? ' current' : ''}`}>
                <span>{t(paidProduct?'商品介绍':'产品详情')}</span>
              </a>
            </li>
            {paidProduct&&<li onClick={()=>setTab('paid')}><a className={'tab_a'+(tab==='paid'?' current':'')}><span>{t('付费内容')}</span></a></li>}
            {commentEnabled === 1 ? (
              <li onClick={() => setTab('comment')}>
                <a href="javascript:;" tab-data="com" className={`tab_a${tab === 'comment' ? ' current' : ''}`}>
                  <span>{t('用户评价')}<em>({commentTotal})</em></span>
                </a>
              </li>
            ) : null}
            <li onClick={() => setTab('consult')}>
              <a href="javascript:;" tab-data="ask" className={`tab_a${tab === 'consult' ? ' current' : ''}`}>
                <span>{t('商品咨询')}<em>({consultTotal})</em></span>
              </a>
            </li>
            <li onClick={() => setTab('service')}>
              <a href="javascript:;" tab-data="ser" className={`tab_a${tab === 'service' ? ' current' : ''}`}>
                <span>{t('售后服务')}</span>
              </a>
            </li>
          </ul>
        </div>
      </div>

      {paidProduct&&tab==='paid'&&<div className="goods_desc paidcontent">{showPaidContent?paidContentBlock:<p className="pds-empty">{t('购买对应规格后可查看')}</p>}{deliveryFilesBlock}</div>}
      {tab === 'detail' ? (
        <div className="goods_desc paidcontent" id="xiangqing">
          {!paidProduct&&deliveryFilesBlock}
          {detail.attrList?.normal?.length ? (
            <ul className="shuxin flex">
              {detail.attrList.normal.map((attr: any, index: number) => (
                <li key={index}>
                  {attr.attrName}：{(attr.attrList || []).map((row: any) => row.attrValue).join(' ')}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="goods_description">
            {(detail.descArr || []).map((desc, index) =>
              desc.type === 'pic' || desc.pic ? (
                <img className="el-img" key={index} src={desc.pic} alt={item.productName || ''} />
              ) : desc.html ? (
                <div className="desc-text-item" key={index} dangerouslySetInnerHTML={{ __html: desc.html }} />
              ) : null,
            )}
            {!detail.descArr?.length && !showPaidContent && !deliveryFiles.length ? <p className="pds-empty">{t('暂无详情')}</p> : null}
          </div>
        </div>
      ) : null}

      {tab === 'comment' && commentEnabled === 1 ? (
        <div className="goods_desc" id="pingjia">
          <div className="tab_title">
            <h2><span className="icon" />{t('用户评价')}</h2>
          </div>
          {commentContent}
        </div>
      ) : null}

      {tab === 'consult' ? (
        <div className="goods_desc goods_ask" id="zixun">
          <div className="tab_title">
            <h2><span className="icon" />{t('商品咨询')}</h2>
          </div>
          {consultContent}
        </div>
      ) : null}

      {tab === 'service' ? (
        <div className="goods_desc shouhou" id="shouhou">
          <div className="tab_title">
            <h2><span className="icon" />{t('售后服务')}</h2>
          </div>
          {services}
        </div>
      ) : null}
      </div>
    </div>
  );

  /** 跨境版：5 个顺序铺开的锚点区块（源码 goods_desc × 5 + tab-main 吸顶） */
  // 旧版 menuList 联动：评价关闭隐藏「评价」，afterSalesFlag=false 隐藏「售后」（D1146）
  const sections: DetailSection[] = [
    { key: 'detail', label: '商品详情', content: <>{descContent}{paramsContent}</> },
    ...(commentEnabled === 1 ? [{ key: 'comment', label: '用户评价', content: commentContent }] : []),
    { key: 'consult', label: '商品咨询', content: consultContent },
    ...(afterSalesFlag ? [{ key: 'service', label: '售后服务', content: services }] : []),
    { key: 'article', label: '相关文章', content: (
      <div className="pds-articles">
        {relateArticles.length ? relateArticles.map((row, index) => (
          <Link key={pickNumber(row, ['articleId', 'id'], index)} href={`/article/issue/info?articleId=${pickNumber(row, ['articleId', 'id'], 0)}`}>
            {pickString(row, ['title', 'articleTitle'])}
          </Link>
        )) : <p className="pds-empty">{t('暂无相关文章')}</p>}
      </div>
    ) },
  ];

  /** 经典版左侧栏（源码 lyecs_side：ProductCompetitorsList / ProductRelevanceArticle） */
  const sideRail = (
    <div className="pds-rail">
      <div className="pds-rail__card">
        <h3>{t('同店推荐')}</h3>
        {recommend.length ? recommend.slice(0, 5).map((row, index) => (
          <Link className="pds-rail__item" key={index} href={productHref({ productId: pickNumber(row, ['productId', 'product_id'], 0), productSn: pickString(row, ['productSn', 'product_sn']), seoIdentification: pickString(row, ['seoIdentification', 'seo_identification']), seoLink: pickString(row, ['seoLink', 'seo_link']) })}>
            <img src={pickString(row, ['picThumb', 'pic_thumb', 'picUrl', 'pic_url'])} alt="" />
            <span>{pickString(row, ['productName', 'product_name'])}</span>
            <b>{formatDisplayPrice(pick(row, ['productPrice', 'product_price'], 0))}</b>
          </Link>
        )) : <p className="pds-empty">{t('暂无推荐')}</p>}
      </div>
      <div className="pds-rail__card">
        <h3>{t('服务保障')}</h3>
        <ul>
          <li>{t('正品保障 · 官方渠道')}</li>
          <li>{t('7 天无理由退换')}</li>
          <li>{t('24 小时极速发货')}</li>
          <li>{t('专属客服在线咨询')}</li>
        </ul>
      </div>
    </div>
  );

  /** 源码猜你喜欢 / ProdSwiper「精选好物」—— 商品卡统一走 ProductCard */
  const recommendBlock = recommend.length ? (
    <section className="pds-recommend">
      <h2 className="com-pc-title">{uiStyle === 'overseas' ? '精选好物' : '猜你喜欢'}</h2>
      <div
        className="product-card-grid"
        ref={recommendGridRef}
        style={{ '--you-like-columns': recommendColumns } as React.CSSProperties}
      >
        {recommend.slice(0, 8).map((row, index) => (
          <ProductCard
            key={`${pickNumber(row, ['productId', 'product_id'], 0)}-${index}`}
            product={row as ProductCardItem}
          />
        ))}
      </div>
    </section>
  ) : null;

  /** 国内标准版全局浮动购买栏（源码 FloatBuyBar）；询价态换「立即询价」 */
  const buybar = (
    <div className="pds-buybar">
      <div className="pds-buybar__inner">
        {selectedInquiry ? (
          <>
            <Button size="large" theme="solid" type="primary" onClick={openInquiryForSelected}>{t('立即询价')}</Button>
            <Button size="large" loading={collecting} onClick={() => void collect()}>
              {collected ? '已收藏' : '收藏'}
            </Button>
          </>
        ) : priceGated && gateCopy ? (
          <>
            {/* 价格门控：浮动栏与主购买区同口径，只给登录/认证入口（2026-11-22 体检修复） */}
            <Link href={gateCopy.href}>
              <Button size="large" theme="solid" type="primary">{t(gateCopy.text)}</Button>
            </Link>
            <Button size="large" loading={collecting} onClick={() => void collect()}>
              {collected ? '已收藏' : '收藏'}
            </Button>
          </>
        ) : (
          <>
            {/* 绑卡组商品浮动栏同样只留「立即购买」 */}
            {!isGiftCardProduct ? (
              <Button size="large" theme="solid" type="primary" loading={adding} disabled={outOfStock || skuDisabled || requireSku} onClick={() => void add()}>{t('加入购物车')}</Button>
            ) : null}
            <Button size="large" theme="light" type="primary" disabled={outOfStock || skuDisabled || requireSku} onClick={() => void add('buy')}>{t('立即购买')}</Button>
            <Button size="large" loading={collecting} onClick={() => void collect()}>
              {collected ? '已收藏' : '收藏'}
            </Button>
          </>
        )}
      </div>
    </div>
  );

  /** 源码 ShareModal.vue */
  const shareModal = (
    <Modal title={t('分享商品')} visible={shareOpen} onCancel={() => setShareOpen(false)} footer={null} width={420}>
      <div className="pds-share-modal">
        <textarea
          readOnly
          value={`${item.productName || ''}，${formatPrice(price)} ${shareUrl}`}
        />
        <div className="pds-share-modal__row">
          <input readOnly value={shareUrl} />
          <Button theme="solid" type="primary" onClick={() => void copyShare()}>{t('复制链接')}</Button>
        </div>
        {qrData ? <img className="pds-share-modal__qr" src={qrData} alt={t('商品二维码')} /> : null}
        <div className="pds-share-modal__links">
          <a
            href={`https://service.weibo.com/share/share.php?url=${encodeURIComponent(shareUrl)}&title=${encodeURIComponent(`${item.productName || ''} ${formatPrice(price)}`)}`}
            target="_blank"
            rel="noreferrer"
          >{t('分享到微博')}</a>
          <a
            href={`https://sns.qzone.qq.com/cgi-bin/qzshare/cgi_qzshare_onekey?url=${encodeURIComponent(shareUrl)}&title=${encodeURIComponent(item.productName || '')}`}
            target="_blank"
            rel="noreferrer"
          >{t('分享到 QQ 空间')}</a>
        </div>
      </div>
    </Modal>
  );

  const blocks: ProductBlocks = {
    crumb,
    shareSocial,
    shopCard,
    gallery,
    collectButton,
    galleryMeta,
    heading,
    promos,
    price: priceBlock,
    coupons: couponBlock,
    attrs,
    b2bTab,
    extraAttrBlock,
    sku,
    wholesale,
    qty: qtyBlock,
    actions,
    tips,
    services,
    tabs,
    sections,
    sideRail,
    recommend: recommendBlock,
    buybar,
    shareModal,
  };

  return (
    <>
      <ProductLayout
        uiStyle={uiStyle}
        blocks={blocks}
        activeAnchor={activeAnchor}
        onAnchorClick={scrollToAnchor}
      />
      {/* 询价留资表单：主购买区「立即询价」/ B2B 行内询价 / ?inquiry=1 自动打开共用 */}
      <InquiryFormModal
        open={inquiryOpen}
        onClose={() => setInquiryOpen(false)}
        productId={productId}
        productName={String(item.productName || '')}
        skuId={formSkuId}
        skuValue={formSkuValue || undefined}
      />
    </>
  );
}
