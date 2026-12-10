'use client';

/**
 * 头部「我的」入口（源码：view/pc/components/common/components/Mine.vue）
 *
 * - 未登录：.category-wrap > .bar-wrap > .content（登录）
 * - 已登录：hover 弹层 .popover-mine-content（会员信息 + 菜单）
 * - 评价入口受后台 productCommentEnabled 控制（D1146）
 * - 头像空时回退 defaultAvatar（config/base）
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import User from '@icon-park/react/es/icons/User';
import Down from '@icon-park/react/es/icons/Down';
import { formatPrice } from '@/lib/currency';
import {
  ensureHeaderData,
  notifyHeaderAuthChanged,
  seedHeaderBase,
  useHeaderStore,
} from '@/lib/header-store';

import { useTranslation } from 'react-i18next';
interface MineUser {
  nickname?: string;
  dimUsername?: string;
  avatar?: string;
  [key: string]: unknown;
}

/** hover 关闭延迟（对齐源码 el-popover :hide-after="300"；弹层与触发区之间由 CSS ::before 桥接） */
const MINE_HIDE_DELAY_MS = 300;

export default function PcMine({
  isWhite = false,
  baseConfig = null,
  variant = 'main',
  shopRegClosed = 0,
  textStyle,
}: {
  isWhite?: boolean;
  /** 服务端预取的站点配置（默认头像 / 评价开关），保证首屏与其他头部模块同时就绪 */
  baseConfig?: Record<string, any> | null;
  /** strip=顶栏会员入口（用户名/请登录+资料卡下拉）；main=主行「我的」入口 */
  variant?: 'strip' | 'main';
  /** strip 形态：注册关闭时不显注册入口 */
  shopRegClosed?: number;
  textStyle?: React.CSSProperties;
}) {
    const { t } = useTranslation();
  const headerStore = useHeaderStore();
  const user = headerStore.user as MineUser | null;
  const [open, setOpen] = useState(false);
  const effectiveBase = baseConfig ?? headerStore.base;
  const defaultAvatar = String(effectiveBase?.defaultAvatar || '');
  const commentEnabled = Number(effectiveBase?.productCommentEnabled ?? 1);
  const hoverTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    };
  }, []);

  useEffect(() => {
    // 用户信息/base 走头部共享层单源（与顶栏同一份，不再重复请求）
    seedHeaderBase(baseConfig);
    ensureHeaderData({ user: true, base: !baseConfig });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const logout = () => {
    localStorage.removeItem('accessToken');
    document.cookie = 'accessToken=; path=/; max-age=0';
    notifyHeaderAuthChanged();
    window.location.href = '/';
  };

  const scheduleClose = () => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setOpen(false), MINE_HIDE_DELAY_MS);
  };
  const cancelClose = () => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
  };

  const avatarSrc = String(user?.avatar || defaultAvatar || '');
  const name = String(user?.nickname || user?.dimUsername || t('我的'));

  if (variant === 'strip') {
    if (!user && !(headerStore.authHint && !headerStore.userLoaded)) {
      return (
        <div className="top-link-item top-link-item--auth">
          <Link className="top-link" href="/member/login">
            {t('你好,请登录')}
          </Link>
          {shopRegClosed === 0 ? (
            <>
              <span className="top-link-sep" />
              <Link className="top-link" href="/member/register">
                {t('注册')}
              </Link>
            </>
          ) : null}
        </div>
      );
    }
    const stripName = String(user?.nickname || user?.dimUsername || t('会员'));
    return (
      <div
        className="top-link-item top-link-item--menu"
        onMouseEnter={() => {
          cancelClose();
          setOpen(true);
        }}
        onMouseLeave={scheduleClose}
      >
        <div className="top-link top-link--nav" style={textStyle}>
          <Link className="top-link__name" href="/member/">
            {stripName}
          </Link>
          <Down size={12} className="top-bar-nav__arrow" />
        </div>
        {open ? (
          <div className="pc-header-popover pc-header-popover--member">
            <div className="top-member-dropdown">
              <div className="top-member-dropdown__profile">
                <div className="top-member-dropdown__avatar-wrap">
                  {avatarSrc ? (
                    <img className="top-member-dropdown__avatar" src={avatarSrc} alt="" />
                  ) : (
                    <span className="top-member-dropdown__avatar top-member-dropdown__avatar--placeholder">
                      {stripName.slice(0, 1)}
                    </span>
                  )}
                </div>
                <div className="top-member-dropdown__main">
                  <div className="top-member-dropdown__name" title={stripName}>
                    {stripName}
                  </div>
                  {/* 顶栏与主行「我的」菜单并集（入口收敛后一份菜单） */}
                  <div className="top-member-dropdown__links">
                    <Link href="/member/account/detail">
                      {t('我的余额')}：{formatPrice(user?.balance as number | undefined)}
                    </Link>
                    <Link href="/member/order/list">{t('我的订单')}</Link>
                    <Link href="/member/coupon/list">{t('我的优惠券')}</Link>
                    {commentEnabled === 1 ? <Link href="/member/comment/list">{t('我的评价')}</Link> : null}
                    <Link href="/member/collectproduct/list">{t('心愿单')}</Link>
                    <Link href="/member/address/list">{t('收货地址')}</Link>
                    <Link href="/member/browsinghistory/list">{t('浏览记录')}</Link>
                    <Link href="/member/profile/info">{t('修改个人资料')}</Link>
                  </div>
                  <div className="top-member-dropdown__actions">
                    <Link href="/member">{t('账号管理')}</Link>
                    <span className="top-member-dropdown__divider" />
                    <a onClick={logout}>{t('退出')}</a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  if (!user && !(headerStore.authHint && !headerStore.userLoaded)) {
    return (
      <div className={`category-wrap${isWhite ? ' white' : ''}`}>
        <div className="bar-wrap">
          <div className="content">
            <Link href="/member/login" className="content">
              <div className="icon">
                <User size={18} />
              </div>
              <div className="txt">{t('登录')}</div>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`category-wrap${isWhite ? ' white' : ''}`}
      onMouseEnter={() => {
        cancelClose();
        setOpen(true);
      }}
      onMouseLeave={scheduleClose}
    >
      <div className="bar-wrap">
        <div className="content">
          <Link href="/member" className="content">
            <div className="icon">
              <User size={18} />
            </div>
            <div className="txt">{t('我的')}</div>
            <div className="icon ml">
              <Down className={`arrow${open ? ' rotate' : ''}`} size={14} />
            </div>
          </Link>
        </div>
      </div>

      {open ? (
        <div className="popover-mine-content">
          <div>
            <Link href="/member" className="member-info">
              <div className="avatar">
                {avatarSrc ? <img src={avatarSrc} alt="" referrerPolicy="no-referrer" /> : null}
              </div>
              <div className="name">{name}</div>
            </Link>
          </div>
          <div className="menu-wrap">
            <Link href="/member/order/list" className="item-wrap">{t('我的订单')}</Link>
            {commentEnabled === 1 ? (
              <Link href="/member/comment/list" className="item-wrap">{t('我的评价')}</Link>
            ) : null}
            <Link href="/member/collectproduct/list" className="item-wrap">{t('心愿单')}</Link>
            <Link href="/member/address/list" className="item-wrap">{t('收货地址')}</Link>
            <Link href="/member/browsinghistory/list" className="item-wrap">{t('浏览记录')}</Link>
            <a className="item-wrap logout" onClick={logout}>{t('退出登录')}</a>
          </div>
        </div>
      ) : null}
    </div>
  );
}
