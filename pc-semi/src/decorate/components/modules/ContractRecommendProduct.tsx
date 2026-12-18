'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { apiGet } from '@/lib/client-api';
import { useTranslation } from 'react-i18next';
import { ShopProductCard, useProductStyleMap } from '@/components/product/ShopProductCard';
import { CardPriceText, buyProduct, productDetailHref, productSkuList, px } from './shared';
import type { ModuleProps, ProductItem } from './shared';
import { recommendManualConfig } from '../../prefetch-shared';

/**
 * pc-recommend-manual（原版独有指定推荐流，旧 pcRecommendProduct 迁新链）：
 * {titleName, products:{productNumber, productIds, productSelectType,
 * productCategoryId, productTag}}，selectType 1→ids、2→分类、3→标签；
 * 与算法推荐 pc-recommend-product 是两个模块。取数配置经
 * recommendManualConfig 归一（与预取同口径）。
 */
export function ContractRecommendProduct({ module, initialData }: ModuleProps) {
  const { t } = useTranslation();
  const config = recommendManualConfig(module);
  const titleName =
    typeof module.titleName === 'string'
      ? module.titleName
      : typeof module.title === 'string'
        ? module.title
        : module.title?.titleText || module.title?.title || '';
  const selectType = Number(config.productSelectType) || 0;
  const ids: unknown[] = Array.isArray(config.productIds) ? config.productIds : [];
  // 旧版 maxNum：按 id 选时等于 id 个数，否则取后台配的 productNumber
  const maxNum = selectType === 1 ? ids.length : Math.max(0, px(config.productNumber, 0));

  const [products, setProducts] = useState<ProductItem[]>(() => (Array.isArray(initialData) ? initialData : []));
  // 旧版 isLoading 初值就是 true：首屏先显示 .gif-loading；注水首屏已有商品则不再转圈
  const [loading, setLoading] = useState(() => initialData === undefined);
  // 旧版 isloadEnd 只声明、从未置 true ⇒ `.load-end-con` 实际永不出现；保留同名字段与判断以保持结构一致
  const [loadEnd] = useState(false);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const pageRef = useRef(1);
  const loadingRef = useRef(false);
  const noMoreRef = useRef(false);
  const countRef = useRef(0);
  const styleMap = useProductStyleMap(products as any) as Record<string, { borderImage?: string }>;

  /** 旧版 size：page*20 < maxNum ? 20 : maxNum - 20*(page-1) */
  const sizeOf = (pageNo: number): number => (20 * pageNo < maxNum ? 20 : Math.max(0, maxNum - 20 * (pageNo - 1)));

  /** 旧版 params：1→ids，2→categoryId，3→introType；page/size 每次覆盖 */
  const buildParams = (pageNo: number): Record<string, unknown> => {
    const params: Record<string, unknown> = { page: pageNo, size: sizeOf(pageNo) };
    if (selectType === 1) params.ids = ids.join(',');
    else if (selectType === 2) params.categoryId = config.productCategoryId;
    else if (selectType === 3) params.introType = config.productTag;
    return params;
  };

  const requestPage = async (pageNo: number): Promise<void> => {
    if (loadingRef.current || noMoreRef.current) return;
    const size = sizeOf(pageNo);
    if (size <= 0) {
      noMoreRef.current = true;
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    try {
      const data = await apiGet<{ records?: ProductItem[] }>('product/product/list', buildParams(pageNo));
      const records = Array.isArray(data?.records) ? data.records : [];
      pageRef.current = pageNo;
      countRef.current = pageNo === 1 ? records.length : countRef.current + records.length;
      setProducts((previous) => (pageNo === 1 ? records : [...previous, ...records]));
      // 旧版：一次不到一页就认为没有更多
      if (records.length < size) noMoreRef.current = true;
    } catch {
      noMoreRef.current = true;
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  useEffect(() => {
    noMoreRef.current = false;
    loadingRef.current = false;
    pageRef.current = 1;
    countRef.current = 0;
    // 服务端注水首屏 = 第 1 页结果：同步游标跳过首请求，滚动从第 2 页继续
    if (Array.isArray(initialData)) {
      countRef.current = initialData.length;
      setLoading(false);
      if (initialData.length < sizeOf(1)) noMoreRef.current = true;
      return;
    }
    setProducts([]);
    void requestPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(config)]);

  const requestRef = useRef(requestPage);
  requestRef.current = requestPage;

  /** 旧版 handleScroll：滚过锚点 且 条数 < maxNum 且 不在加载 且 没有更多 时翻页 */
  useEffect(() => {
    const onScroll = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      if (noMoreRef.current || loadingRef.current) return;
      if (countRef.current >= maxNum) return;
      if (window.scrollY + window.innerHeight > anchor.offsetTop + anchor.offsetHeight) {
        void requestRef.current(pageRef.current + 1);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [maxNum]);

  // 旧版 utils/getBuyText：1=加入购物车，5/6=立即预约，其余=立即购买
  const buyTextOf = (type: unknown): string => {
    const n = Number(type ?? 1);
    if (n === 1) return t('加入购物车');
    if (n === 5 || n === 6) return t('立即预约');
    return t('立即购买');
  };

  return (
    <div className="mod_you_like">
      {titleName ? <h3 className="com-pc-title">{titleName}</h3> : null}
      <div className="you_like_list">
        <ul>
          {products.map((product, index) => {
            const href = productDetailHref(product);
            const productId = (product as any).productId;
            const name = product.productName || '';
            const cycleBuy =
              Number((product as any).deliveryMode) === 2 ? Number((product as any).deliveryType) : 0;
            const hasSku = productSkuList(product).length > 0;
            return (
              <li key={product.productSn || productId || index}>
                <div className="item">
                  <div className="flip_wrap">
                    <div className="pro_pic">
                      <Link className="pro_pic_link" href={href} target="_blank">
                        <img
                          src={product.picUrl || product.picThumb || ''}
                          alt={name}
                          loading="lazy"
                        />
                        {styleMap[productId]?.borderImage ? (
                          <img className="product-style-border" src={styleMap[productId].borderImage} alt={name} />
                        ) : null}
                      </Link>
                    </div>
                    <div className="pro_name">
                      <Link href={href} target="_blank">
                        {cycleBuy === 1 ? <span className="cycleBuyTag">{t('周期购')}</span> : null}
                        {cycleBuy === 2 ? <span className="cycleBuyTag">{t('次卡兑换')}</span> : null}
                        {name}
                      </Link>
                    </div>
                    {/* 价格对齐商品分组：￥/整数沿用 util/num（20px），小数/万等后缀固定 14px/400 */}
                    <span className="pro_price">
                      <CardPriceText value={(product as any).productPrice} symbolClassName="util" integerClassName="num" decClassName="decimals" />
                    </span>
                  </div>
                  <div className="operate_area">
                    {/* 旧版这里是 NuxtLink 套 NuxtLink（a 套 a）；HTML 不允许 a 套 a，浏览器会拆开导致
                        React 水合失败，所以外层改成 span，类名 not_interest left-span 与旧版一致
                        （CSS 里 `.not_interest > a` 仍然命中里面那个链接）。 */}
                    <span className="not_interest left-span">
                      <Link href={href} target="_blank">
                        {t('查看详情')}
                      </Link>
                    </span>
                    {hasSku ? (
                      <Link href={href} target="_blank">
                        <div className="view_detail">{buyTextOf((product as any).productType)}</div>
                      </Link>
                    ) : (
                      <button
                        type="button"
                        className="view_detail"
                        disabled={Number((product as any).productStock) === 0}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          void buyProduct(product, { isQuick: Number((product as any).productType ?? 1) !== 1 ? 1 : 0 });
                        }}
                      >
                        <span>{buyTextOf((product as any).productType)}</span>
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <div ref={anchorRef}>
        {loading ? (
          <div className="loading-con">
            <div className="gif-loading" />
          </div>
        ) : null}
        {loadEnd ? <div className="load-end-con">{t('没有更多喽')}~</div> : null}
      </div>
    </div>
  );
}

