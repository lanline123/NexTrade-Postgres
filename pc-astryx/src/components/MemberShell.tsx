'use client';

/**
 * 会员中心壳 + 左侧菜单（原版有 · 口径对齐 pc-semi MemberNav + MemberShell）。
 * 5 分组（订单/关注/资产/客户服务/账户设置）可折叠；角标：评价晒单
 * =orderNum.awaitComment、优惠券=memberCenter.awaitCoupon、售后红点
 * =awaitAftersalesCollect。门控：发票 canInvoice/invoiceAdded、评价
 * productCommentEnabled、实名 authGate.closeAuth（common/config/base +
 * common/config/authGate，失败兜底隐藏发票/实名、显示评价，与 pc-semi 同）。
 * 账期/询价 pc-semi 跨境口径默认隐藏，本壳保留入口（页面已补齐，直达与菜单
 * 均可达；与 pc-semi 差异在此声明）。未登录跳登录并带回跳地址。
 */

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { apiGet, getToken } from '@/lib/api';

interface Item { name: string; url: string; show: boolean; badge?: number; dot?: boolean }

export default function MemberShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || '';
  const [ok, setOk] = useState(false);
  const [expanded, setExpanded] = useState<boolean[]>([true, true, true, true, true]);
  const [orderNum, setOrderNum] = useState<any>({});
  const [awaitCoupon, setAwaitCoupon] = useState(0);
  const [config, setConfig] = useState<any>({});
  const [closeAuth, setCloseAuth] = useState(0);

  useEffect(() => {
    if (!getToken()) {
      router.replace(`/login?redirect=${encodeURIComponent(pathname || '/member')}`);
      return;
    }
    setOk(true);
    apiGet('user/order/orderNum').then((d: any) => setOrderNum(d || {})).catch(() => undefined);
    apiGet('user/user/memberCenter')
      .then((d: any) => setAwaitCoupon(Number(d?.awaitCoupon ?? d?.item?.awaitCoupon ?? 0)))
      .catch(() => undefined);
    apiGet('common/config/base').then((d: any) => setConfig(d || {})).catch(() => undefined);
    apiGet('common/config/authGate')
      .then((d: any) => setCloseAuth(Number(d?.closeAuth ?? 0) === 1 ? 1 : 0))
      .catch(() => undefined);
  }, [router, pathname]);

  const groups = useMemo<Array<{ tit: string; list: Item[] }>>(() => {
    const canInvoice = Number(config.canInvoice ?? 0) === 1;
    const commentEnabled = Number(config.productCommentEnabled ?? 1) === 1;
    return [
      {
        tit: '订单中心',
        list: [
          { name: '会员首页', url: '/member', show: true },
          { name: '我的订单', url: '/member/order/list', show: true },
          { name: '我收到的礼物', url: '/member/gift', show: true },
          { name: '我的拼团', url: '/member/group/list', show: true },
          { name: '我的拍卖', url: '/member/auction', show: true },
          { name: '评价晒单', url: '/member/comment/list', show: commentEnabled, badge: Number(orderNum.awaitComment ?? 0) },
          { name: '我的购物车', url: '/cart', show: true },
          { name: '发票申请', url: '/member/orderinvoice/list', show: canInvoice },
          { name: '发票抬头', url: '/member/invoicetitle', show: canInvoice },
          { name: '增票资质', url: '/member/userinvoice/info', show: canInvoice && Number(config.invoiceAdded ?? 0) === 1 },
        ],
      },
      {
        tit: '关注中心',
        list: [
          { name: '心愿单', url: '/member/collectproduct/list', show: true },
          { name: '收藏的店铺', url: '/member/collectshop/list', show: true },
          { name: '浏览历史', url: '/member/browsinghistory/list', show: true },
        ],
      },
      {
        tit: '资产中心',
        list: [
          { name: '我的优惠券', url: '/member/coupon/list', show: true, badge: awaitCoupon },
          { name: '账期支付', url: '/member/termpay/list', show: true },
          { name: '账户信息', url: '/member/account/detail', show: true },
          { name: `${config.integralName || '积分'}明细`, url: '/member/point/list', show: true },
          { name: '礼品卡兑换', url: '/member/giftcard/exchange', show: true },
          { name: '我的礼品卡', url: '/member/giftcard/list', show: true },
          { name: '我的赠品', url: '/member/rechargegift', show: true },
        ],
      },
      {
        tit: '客户服务',
        list: [
          { name: '售后管理', url: '/member/return/list', show: true, dot: Number(orderNum.awaitAftersalesCollect ?? 0) > 0 },
          { name: '留言/咨询', url: '/member/feedback/list', show: true },
          { name: '站内信', url: '/member/usermessage/list', show: true },
          { name: '我的询价单', url: '/member/inquiry/list', show: true },
        ],
      },
      {
        tit: '账户设置',
        list: [
          { name: '个人资料', url: '/member/profile/info', show: true },
          { name: '账户安全', url: '/member/security/info', show: true },
          { name: '会员实名认证', url: '/member/usercertification/info', show: closeAuth === 1 },
          { name: '地址', url: '/member/address/list', show: true },
        ],
      },
    ];
  }, [config, closeAuth, orderNum, awaitCoupon]);

  if (!ok) return <div className="pc2-empty">加载中…</div>;
  const isActive = (url: string) => {
    if (url === '/member') return pathname === '/member';
    // 同模块子页（detail/info/apply 等）高亮其列表入口：按 /member/<段> 归属
    const seg = (p: string) => p.split('/').slice(0, 3).join('/');
    return seg(pathname) === seg(url) && url !== '/cart';
  };
  return (
    <div className="pc2-side pc2-mem-side">
      <aside className="pc2-side-nav pc2-mem-nav">
        {groups.map((g, gi) => {
          const visible = g.list.filter((i) => i.show);
          if (!visible.length) return null;
          return (
            <div key={g.tit} className="pc2-mem-nav-group">
              <button className="pc2-mem-nav-tit" onClick={() => setExpanded((s) => s.map((v, i) => (i === gi ? !v : v)))}>
                <span>{g.tit}</span><i>{expanded[gi] ? '▾' : '▸'}</i>
              </button>
              {expanded[gi] && visible.map((item) => (
                <Link key={item.url} href={item.url} className={isActive(item.url) ? 'on' : ''}>
                  <span>{item.name}</span>
                  {item.badge ? <i className="pc2-mem-badge">{item.badge}</i> : null}
                  {!item.badge && item.dot ? <i className="pc2-mem-dot" /> : null}
                </Link>
              ))}
            </div>
          );
        })}
      </aside>
      <div className="pc2-mem-main">{children}</div>
    </div>
  );
}
