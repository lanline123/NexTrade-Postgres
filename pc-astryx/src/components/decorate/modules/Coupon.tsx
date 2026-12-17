'use client';

/**
 * pc-home-coupon：itemPadding、frame{边距/背景/圆角默认 8}、title（平铺归一，
 * showTitle 缺省 0）、accentColor/itemBackgroundColor/boxRadius（券面色）。
 * 数据 home/home/getCoupon 上限 4 张；领取 user/coupon/claim，三态文案
 * 按 limitNum/receiveNum/isReceive 口径，只有「已领取」不可点。
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiGet, apiPost } from '@/lib/api';
import { Container, DecModuleTitle, errorText, goLogin, isLoggedIn, px, showToast, type ModuleProps } from '../shared';

export function Coupon({ module, initialData }: ModuleProps) {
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

  const load = (silent = false) => {
    if (!silent) setLoading(true);
    apiGet<any>('home/home/getCoupon')
      .then((data) => {
        const list = Array.isArray(data) ? data : data?.records ?? [];
        setCoupons(Array.isArray(list) ? list.slice(0, 4) : []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!silent) setLoading(false);
      });
  };

  useEffect(() => {
    // 注水首屏是匿名口径：挂载后静默刷新一次对齐领取状态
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
  const claimable = (coupon: any): boolean => statusText(coupon) !== '已领取';

  if (loading || !coupons.length) return null;
  const cols = Math.max(1, Math.min(coupons.length, 4));

  return (
    <div style={{ padding: px(module.itemPadding) }}>
      <Container module={containerModule}>
        <div
          className="pc2dec-coupon"
          style={
            {
              '--dec-coupon-cols': cols,
              '--dec-coupon-accent': module.accentColor || undefined,
              '--dec-coupon-surface': module.itemBackgroundColor || undefined,
              '--dec-coupon-radius': module.boxRadius != null ? `${px(module.boxRadius)}px` : undefined,
            } as Record<string, any>
          }
        >
          <DecModuleTitle title={module.title || {}} fallbackText="每日领券" />
          <div className="pc2dec-coupon__main">
            <Link className="pc2dec-coupon__stub" href="/coupon/list" target="_blank">
              <p className="pc2dec-coupon__stub-zh">领券中心</p>
              <p className="pc2dec-coupon__stub-en">COUPON</p>
              <p className="pc2dec-coupon__stub-action">
                GO <em>&gt;&gt;</em>
              </p>
            </Link>
            <div className="pc2dec-coupon__list">
              {coupons.map((coupon, index) => {
                const isDiscount = Number(coupon.couponType) === 2;
                const busy = claimingId === Number(coupon.couponId);
                const enabled = claimable(coupon) && claimingId === null;
                return (
                  <div className="pc2dec-coupon__item" key={coupon.couponId ?? index}>
                    <div className="pc2dec-coupon__amount">
                      {isDiscount ? (
                        <span>
                          {coupon.couponDiscount}
                          <span className="pc2dec-coupon__discount-unit">折</span>
                        </span>
                      ) : (
                        <span>
                          <span className="pc2dec-coupon__amount-currency">¥</span>
                          {Number(coupon.couponMoney || 0).toFixed(0)}
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="pc2dec-coupon__name">{coupon.couponName}</p>
                      {coupon.couponDesc ? <p className="pc2dec-coupon__desc">{coupon.couponDesc}</p> : null}
                    </div>
                    <button
                      type="button"
                      className={`pc2dec-coupon__action${enabled ? '' : ' is-disabled'}`}
                      aria-disabled={!enabled}
                      onClick={() => {
                        if (!enabled) return;
                        void claim(coupon);
                      }}
                    >
                      {busy ? '领取中' : statusText(coupon)} <em>&gt;</em>
                    </button>
                  </div>
                );
              })}
            </div>
            <Link className="pc2dec-coupon__more" href="/coupon/list" target="_blank">
              查看更多
            </Link>
          </div>
        </div>
      </Container>
    </div>
  );
}
