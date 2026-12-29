'use client';

import { shopFetch } from '@/lib/guest';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import ShoppingCart from '@icon-park/react/es/icons/ShoppingCart';
import { formatPrice } from '@/lib/currency';
import { imageFormat } from '@/lib/image';
import { buildProductPath } from '@/lib/link';
import { ensureHeaderData, refreshHeaderCart, useHeaderStore } from '@/lib/header-store';

import { useTranslation } from 'react-i18next';
/**
 * 头部购物车入口 + hover 下拉面板。
 * 对齐旧版 view/pc components/shoppingCart/ShoppingCart.vue + ShoppingCartList.vue：
 * hover 展开已加购商品列表（图/名/价×数/删除），底部合计 + 去购物车结算。
 */

interface CartProduct {
  cartId?: number;
  productId?: number;
  productSn?: string | number;
  seoLink?: string | null;
  seoIdentification?: string | null;
  productName?: string;
  price?: number | string;
  quantity?: number | string;
  picUrl?: string;
  picThumb?: string;
}

function pickPic(product: CartProduct): string {
  return imageFormat(product.picUrl || product.picThumb || '');
}

function productHref(product: CartProduct): string {
  return buildProductPath({ seoLink: product.seoLink, seoIdentification: product.seoIdentification, sn: product.productSn ?? product.productId });
}

export default function PcCartEntry({
  cartStyle = 1,
  cartPic = '',
  variant = 'main',
}: {
  cartStyle?: number;
  cartPic?: string;
  /** strip=顶栏形态（16px 图标+红角标+12px 文本，无下拉）；main=主行形态（20px+hover 清单） */
  variant?: 'strip' | 'main';
}) {
    const { t } = useTranslation();
  // 购物车数/清单走头部共享层：与顶栏、简约主行、悬浮栏同一份数据，
  // 加购（pc-cart-change）后全部入口同步，不再各拉一份互相陈旧。
  const headerStore = useHeaderStore();
  const count = headerStore.cartCount;
  const items = headerStore.cartItems as CartProduct[];
  const loaded = headerStore.cartLoaded || !headerStore.authHint;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    ensureHeaderData({ cart: true });
  }, []);

  const loadCartList = () => {
    refreshHeaderCart();
  };

  const removeItem = async (cartId?: number) => {
    if (!cartId) return;
    const token = localStorage.getItem('accessToken');
    try {
      await shopFetch('/api/cart/cart/removeItem', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ cartIds: [cartId] }),
      });
    } catch {
      /* 删除失败静默，下次展开会重新拉取 */
    }
    loadCartList();
    window.dispatchEvent(new Event('pc-cart-change'));
  };

  if (variant === 'strip') {
    return (
      <Link href="/cart/" className="top-link top-link--cart">
        <span className="top-link__cart-ico">
          <ShoppingCart size={16} className="top-link__ico" />
          {count > 0 ? <span className="top-link__badge">{count > 99 ? '99+' : count}</span> : null}
        </span>
        <span className="top-link__txt">{t('购物车')}</span>
      </Link>
    );
  }

  return (
    <div
      className="pc-cart-entry"
      onMouseEnter={() => {
        setOpen(true);
        if (!loaded) loadCartList();
      }}
      onMouseLeave={() => setOpen(false)}
    >
      <Link href="/cart">
        <div className={`content${cartStyle === 2 ? ' content--pic' : ''}`}>
          {cartStyle === 2 ? (
            cartPic ? <img className="cart-img" src={cartPic} alt="" /> : <div className="cart-img-empty">{t('购物车')}</div>
          ) : (
            <>
              <div className="icon"><ShoppingCart size={20} /></div>
              {count > 0 ? <div className="count">{count}</div> : null}
              <div className="txt">{t('购物车')}</div>
            </>
          )}
        </div>
      </Link>

      {open ? (
        <div className="pc-cart-dropdown">
          {items.length > 0 ? (
            <>
              <div className="pc-cart-dropdown__list">
                {items.map((product, index) => (
                  <div key={product.cartId ?? index} className="pc-cart-dropdown__item">
                    <Link href={productHref(product)} className="pc-cart-dropdown__photo">
                      {pickPic(product) ? (
                        <img src={pickPic(product)} alt={product.productName || ''} />
                      ) : null}
                    </Link>
                    <div className="pc-cart-dropdown__info">
                      <Link href={productHref(product)} className="pc-cart-dropdown__name">
                        {product.productName}
                      </Link>
                      <span className="pc-cart-dropdown__price">
                        <span className="pc-cart-dropdown__price-con">
                          <b className="pc-cart-dropdown__price-num">{formatPrice(product.price)}</b>
                          × {product.quantity ?? 1}
                        </span>
                        <span
                          className="pc-cart-dropdown__del"
                          title={t('删除该商品')}
                          onClick={(event) => {
                            event.preventDefault();
                            void removeItem(product.cartId);
                          }}
                        >{t('删除')}</span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="pc-cart-dropdown__footer">
                <span className="pc-cart-dropdown__total">{t('购物车共')}<span className="pc-cart-dropdown__total-num">{count}</span>{t('件商品')}</span>
                <Link href="/cart" className="pc-cart-dropdown__checkout">{t('去购物车结算')}</Link>
              </div>
            </>
          ) : (
            <div className="pc-cart-dropdown__empty">
              {loaded ? (
                <>{t('购物车中还没有商品')}<br />{t('赶紧选购吧')}</>
              ) : (
                '加载中…'
              )}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
