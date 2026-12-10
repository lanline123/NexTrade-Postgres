'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { apiGet, apiPost } from '@/lib/client-api';
import { useTranslation } from 'react-i18next';
import { Container, DecModuleTitle, errorText, goLogin, isLoggedIn, px, showToast } from './shared';
import type { ModuleProps } from './shared';

export function Coupon({ module, initialData }: ModuleProps) {
    const { t } = useTranslation();
  const [coupons, setCoupons] = useState<any[]>(() => (Array.isArray(initialData) ? initialData : []));
  const [loading, setLoading] = useState(() => initialData === undefined);
  const [claimingId, setClaimingId] = useState<number | null>(null);
  const frame = module.frame || {};
  const containerModule = {
    boxPaddingTop: frame.boxPaddingTop ?? 0,
    boxPaddingBottom: frame.boxPaddingBottom ?? 0,
    boxPadding: frame.boxPadding ?? 0,
    backgroundColor: frame.backgroundColor ?? 'transparent',
    boxRadius: frame.boxRadius ?? 8,
  };
  // silent=true：已有注水首屏时静默刷新（对齐登录用户的领取状态等个人口径），
  // 不进 loading 态，避免模块在刷新期间整块消失
  const load = (silent = false) => {
    if (!silent) setLoading(true);
    apiGet<any>('home/home/getCoupon')
      .then((data) => {
        const list = Array.isArray(data) ? data : (data as any)?.records ?? [];
        // 上限 4 张；实际条数可能更少（当前生产只有 1 张），布局按真实条数自适应
        setCoupons(Array.isArray(list) ? list.slice(0, 4) : []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!silent) setLoading(false);
      });
  };

  useEffect(() => {
    // 注水首屏是匿名口径：挂载后静默刷新一次，领取状态与未注水时保持一致
    load(initialData !== undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const claim = async (coupon: any) => {
    if (!isLoggedIn()) {
      goLogin();
      return;
    }
    const couponId = Number(coupon?.couponId ?? 0);
    setClaimingId(couponId);
    try {
      await apiPost('user/coupon/claim', { couponId });
      showToast('success', '领取成功');
      load();
    } catch (error) {
      showToast('error', errorText(error));
    } finally {
      setClaimingId(null);
    }
  };

  // 旧 components/home/Coupon.vue couponStatus 三态口径：
  // limitNum=0：已领取 / 再次领取(已领过未限量) / 马上领；limitNum>0：马上领 / 已领取(抢光) / 再次领取
  const statusText = (coupon: any): string => {
    const limit = Number(coupon?.limitNum ?? 0);
    const received = Number(coupon?.receiveNum ?? 0);
    if (limit === 0) {
      if (Number(coupon?.isReceive) === 1) return '已领取';
      if (received > 0) return '再次领取';
      return '马上领';
    }
    if (Number(coupon?.isReceive) === 0) return '马上领';
    if (received >= limit) return '已领取';
    return '再次领取';
  };
  // 旧 onSubmit 只拦「已领取」，其余状态（含再次领取）均可领取
  const claimable = (coupon: any): boolean => statusText(coupon) !== '已领取';

  if (loading || !coupons.length) return null;

  const cols = Math.max(1, Math.min(coupons.length, 4));

  return (
    <div style={{ padding: px(module.itemPadding) }}>
      <Container module={containerModule} className="module-ad-con module-pc-coupon">
        <div
          className="dec-coupon"
          style={{
            ['--dec-coupon-cols' as any]: cols,
            // 颜色 / 圆角由后台装修模块注入；空值回退到主题色与默认直角
            ['--dec-coupon-accent' as any]: module.accentColor || undefined,
            ['--dec-coupon-surface' as any]: module.itemBackgroundColor || undefined,
            ['--dec-coupon-radius' as any]: module.boxRadius != null ? `${px(module.boxRadius)}px` : undefined,
          }}
        >
          <DecModuleTitle title={module.title || {}} fallbackText={t('每日领券')} />

          <div className="dec-coupon__main">
            <Link className="dec-coupon__stub" href="/coupon/list" target="_blank">
              <p className="dec-coupon__stub-zh">{t('领券中心')}</p>
              <p className="dec-coupon__stub-en">COUPON</p>
              <p className="dec-coupon__stub-action">
                GO <em className="dec-coupon__action-arrow">&gt;&gt;</em>
              </p>
            </Link>

            <div className="dec-coupon__list">
              {coupons.map((coupon, index) => {
                const isDiscount = Number(coupon.couponType) === 2;
                const busy = claimingId === Number(coupon.couponId);
                const enabled = claimable(coupon) && claimingId === null;
                return (
                  <div className="dec-coupon__item" key={coupon.couponId ?? index}>
                    <div className="dec-coupon__amount">
                      {isDiscount ? (
                        <span className="dec-coupon__discount">
                          <span className="dec-coupon__discount-value">{coupon.couponDiscount}</span>
                          <span className="dec-coupon__discount-unit">{t('折')}</span>
                        </span>
                      ) : (
                        <>
                          <span className="dec-coupon__amount-currency">¥</span>
                          <span className="dec-coupon__amount-value">
                            {Number(coupon.couponMoney || 0).toFixed(0)}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="dec-coupon__info">
                      <p className="dec-coupon__name">{coupon.couponName}</p>
                      {coupon.couponDesc ? <p className="dec-coupon__desc">{coupon.couponDesc}</p> : null}
                    </div>
                    <button
                      type="button"
                      className={`dec-coupon__action${enabled ? '' : ' is-disabled'}${busy ? ' is-loading' : ''}`}
                      aria-disabled={!enabled}
                      onClick={() => {
                        if (!enabled) return;
                        void claim(coupon);
                      }}
                    >
                      {busy ? t('领取中') : statusText(coupon)}
                      <em className="dec-coupon__action-arrow">&gt;</em>
                    </button>
                  </div>
                );
              })}
            </div>

            <Link className="dec-coupon__more" href="/coupon/list" target="_blank">
              {t('查看更多')}
            </Link>
          </div>
        </div>
      </Container>
    </div>
  );
}

/* ======================= 7. pc-home-seckill ======================= */

/** PcSeckillLegacy.vue 字段：frame{boxPadding,boxPaddingTop,boxPaddingBottom,leftAndRightPadding,
 * backgroundColor,boxRadius}、style(1→4列/2→5列/6→横向6列，默认6)、showName/showPrice、goodsGap/goodsPadding、
 * buyBtnStyle、textAlign/textWeight/goodsNamePadding、title{showTitle,titleStyle,titleText,descText,descColor,
 * titleColor,titleRadius,titlePaddingTop,titlePaddingBottom,titleBackground,titleBackground2,titleBackgroundPic,
 * showMore,moreLink,moreColor,countdownLabel}、backgroundColor/boxRadius、seckillTitle（旧字段兼容）。 */

/** Java PcSeckillLegacy/PcGrouponLegacy.getItemWidth：flex 列宽需扣掉列间距。 */
