'use client';

/**
 * 购物车页头部主体（源码：PcHeaderCartContent.vue）
 *
 * 仅 logo + 「购物车」标题 + 搜索框（无分类/导航），span 底部用 bottomDividerType 控制。
 * - bottomDividerType：0=不展示 / 1=阴影 / 其它=边框（购物车页默认边框）
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import PcSearchBox from '@/components/PcSearchBox';
import PcShopSearchInput from '@/components/PcShopSearchInput';
import type { PcHeaderConfig } from '@/decorate/types';
import { imageUrl } from '@/decorate/components/common';
import { ensureHeaderData, useHeaderStore } from '@/lib/header-store';

export default function PcHeaderCartContent({
  config,
  isWhite = true,
  page = '',
  shopSearch = false,
}: {
  config?: PcHeaderConfig | Record<string, any> | null;
  isWhite?: boolean;
  page?: string;
  shopSearch?: boolean;
}) {
  const { t } = useTranslation();
  const header = (config || {}) as Record<string, any>;
  const [siteLogo, setSiteLogo] = useState('');
  const headerStore = useHeaderStore();
  const cartCount = headerStore.cartCount;

  const logoSrc = imageUrl(header.logoPic) || siteLogo;
  const logoWidth = Number(header.logoWidth) || 110;
  const logoHeight = Number(header.logoHeight) || 40;
  const logoAlign = Number(header.logoAlign) || 1;
  const logoAlignClass = logoAlign === 2 ? 'logo--center' : logoAlign === 3 ? 'logo--right' : 'logo--left';

  useEffect(() => {
    // logo 兜底与购物车数走头部共享层单源（pc-cart-change 由 store 统一监听）
    ensureHeaderData({ cart: true, base: !imageUrl(header.logoPic) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const url = headerStore.base?.shopLogo;
    if (!siteLogo && typeof url === 'string' && url) setSiteLogo(url);
  }, [headerStore.base, siteLogo]);

  const rawDivider = header.bottomDividerType;
  const dividerClass = rawDivider === 0 ? 'pc-header-divider--none' : rawDivider === 1 ? 'pc-header-divider--shadow' : 'pc-header-divider--border';

  return (
    <div className={`pc-header-cart-content ${dividerClass}`}>
      <div className="container">
        <div className="pc-header-cart__wrapper">
          <div className="pc-header-cart__left">
            <div className={`pc-header__logo ${logoAlignClass}`}>
              <Link href="/" className="alv1 pc-header__logo-link" aria-label={t('万物新生')}>
                {logoSrc ? (
                  <img src={logoSrc} style={{ width: logoWidth, height: logoHeight, objectFit: 'contain' }} alt={t('万物新生')} />
                ) : null}
              </Link>
            </div>
            <div className="cart-title">
              <span className="text">{t('购物车')}</span>
              {cartCount > 0 ? <span className="count">({cartCount})</span> : null}
            </div>
          </div>

          <div className="pc-header-cart__right">
            <div className="pc-header__search">
              {shopSearch ? <PcShopSearchInput page={page} /> : <PcSearchBox isWhite={isWhite} enableGuess={false} />}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
