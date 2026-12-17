'use client';

/**
 * pc-recommend-manual（原版独有指定推荐流）：{titleName, products:{productNumber,
 * productIds,productSelectType,productCategoryId,productTag}}，selectType
 * 1→ids、2→分类、3→标签；滚动分页每页 20，上限 maxNum（按 id 选=id 个数）。
 * 与算法推荐 pc-recommend-product 是两个模块。
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { apiGet } from '@/lib/api';
import { recommendManualConfig } from '../contract';
import { FormatPrice, buyProduct, productDetailHref, productSkuList, px, type ModuleProps, type ProductItem } from '../shared';

export function RecommendManual({ module, initialData }: ModuleProps) {
  const config = recommendManualConfig(module);
  const titleName =
    typeof module.titleName === 'string' ? module.titleName : typeof module.title === 'string' ? module.title : module.title?.titleText || module.title?.title || '';
  const selectType = Number(config.productSelectType) || 0;
  const ids: unknown[] = Array.isArray(config.productIds) ? config.productIds : [];
  const maxNum = selectType === 1 ? ids.length : Math.max(0, px(config.productNumber, 0));

  const [products, setProducts] = useState<ProductItem[]>(() => (Array.isArray(initialData) ? initialData : []));
  const [loading, setLoading] = useState(() => initialData === undefined);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const pageRef = useRef(1);
  const loadingRef = useRef(false);
  const noMoreRef = useRef(false);
  const countRef = useRef(0);

  const sizeOf = (pageNo: number): number => (20 * pageNo < maxNum ? 20 : Math.max(0, maxNum - 20 * (pageNo - 1)));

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
      const data: any = await apiGet('product/product/list', buildParams(pageNo));
      const records = Array.isArray(data?.records) ? data.records : [];
      pageRef.current = pageNo;
      countRef.current = pageNo === 1 ? records.length : countRef.current + records.length;
      setProducts((previous) => (pageNo === 1 ? records : [...previous, ...records]));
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

  const buyTextOf = (type: unknown): string => {
    const n = Number(type ?? 1);
    if (n === 1) return '加入购物车';
    if (n === 5 || n === 6) return '立即预约';
    return '立即购买';
  };

  return (
    <div>
      {titleName ? <h3 className="pc2dec-manual__title">{titleName}</h3> : null}
      <ul className="pc2dec-manual__list">
        {products.map((product, index) => {
          const href = productDetailHref(product);
          const name = product.productName || '';
          const cycleBuy = Number(product.deliveryMode) === 2 ? Number(product.deliveryType) : 0;
          const hasSku = productSkuList(product).length > 0;
          return (
            <li key={product.productSn || product.productId || index}>
              <div className="pc2dec-recommend__card">
                <div className="pc2dec-recommend__pic">
                  <Link href={href} target="_blank">
                    <img src={product.picUrl || product.picThumb || ''} alt={name} loading="lazy" />
                  </Link>
                </div>
                <div className="pc2dec-recommend__name">
                  <Link href={href} target="_blank">
                    {cycleBuy === 1 ? <span className="pc2dec-recommend__tag">周期购</span> : null}
                    {cycleBuy === 2 ? <span className="pc2dec-recommend__tag">次卡兑换</span> : null}
                    {name}
                  </Link>
                </div>
                <div className="pc2dec-recommend__price">
                  <FormatPrice value={product.productPrice} />
                </div>
                <div className="pc2dec-recommend__operate">
                  <Link className="pc2dec-recommend__detail" href={href} target="_blank">
                    查看详情
                  </Link>
                  {hasSku ? (
                    <Link className="pc2dec-recommend__buy" href={href} target="_blank">
                      {buyTextOf(product.productType)}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className="pc2dec-recommend__buy"
                      disabled={Number(product.productStock) === 0}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        void buyProduct(product, { isQuick: Number(product.productType ?? 1) !== 1 ? 1 : 0 });
                      }}
                    >
                      {buyTextOf(product.productType)}
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <div ref={anchorRef}>{loading ? <div className="pc2dec-recommend__loading">加载中…</div> : null}</div>
    </div>
  );
}
