'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import User from '@icon-park/react/es/icons/User';
import MemberNav from './MemberNav';
import type { MemberNavSeed } from '@/lib/member-nav-seed';

import { useTranslation } from 'react-i18next';
/**
 * 会员中心页面壳（服务端）
 * 源码对照：原版 pages/member 各页面（如 order/List.vue）的
 *   TopJumpBar（我的 / 当前页标题）+ CommonPageContainer flex（左 MemberNav + 右内容）
 *
 * 用法：<MemberShell title={t('我的订单')}><页面内容/></MemberShell>
 */

export default function MemberShell({
  title,
  children,
  noNav = false,
  navSeed,
}: {
  title: string;
  children: ReactNode;
  noNav?: boolean;
  /** 左栏配置种子（服务端注水初始值）；缺省由 MemberNav 读 layout bootstrap 种子 */
  navSeed?: MemberNavSeed;
}) {
  const { t } = useTranslation();
  const pathname = usePathname()?.replace(/\/$/, '');
  const isOrderDetail = pathname === '/member/order/detail' || pathname === '/member/order/info';
  return (
    <>
      {/* TopJumpBar：我的 / 当前页标题 */}
      <div className="pc-container pc-member-topbar">
        <Link href="/member" className="pc-member-topbar__mine"><User size={20} />{t('我的')}</Link>
        <span className="pc-member-topbar__sep">/</span>
        {isOrderDetail && (
          <>
            <Link href="/member/order/list" className="pc-member-topbar__mine">{t('我的订单')}</Link>
            <span className="pc-member-topbar__sep">/</span>
          </>
        )}
        <b className="pc-member-topbar__title">{title}</b>
      </div>
      {/* CommonPageContainer flex：左导航 + 右内容。
          noNav 用于旧版本来就没有 MemberNav 的页（如 userMessage/List.vue 自带 .mc_side_bar 侧栏）。 */}
      {noNav ? (
        <div className="pc-container">{children}</div>
      ) : (
        <div className="pc-container pc-member-shell">
          <MemberNav seed={navSeed} />
          <div className="pc-member-shell__main">{children}</div>
        </div>
      )}
    </>
  );
}
