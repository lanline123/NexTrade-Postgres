'use client';

/**
 * 会员中心持久化框架的客户端决策层（性能专项阶段 2）。
 *
 * (shell)/layout（服务端）把 PcHeader / PcFooter 作为 props 注入，本组件按
 * pathname 决定逐页形态，路由切换时框架不重挂载、只换 children：
 * - 标题：路由 → 标题文案映射（改造前逐页 MemberShell title prop 原样搬入，
 *   含别名路由指向目标页标题）；客户端 t() 翻译，与 MemberShell 既有「我的」
 *   同口径，语言切换即时跟随。两个动态标题例外：
 *   · /member/points（及别名 point、point/list）：t('我的{name}')，name 取
 *     navSeed 的 integralName（与改造前服务端 getIntegralName 同源 base 配置）；
 *   · /member/orderinvoice/detail：默认「发票详情」为改造前未翻译字面量原样保留，
 *     ?type=reapply 时页面以 MemberTitleOverride 注册「重新申请发票」。
 * - 无左导航（noNav）：/member/pin/group、/member/usermessage/list（原版即无
 *   MemberNav，改造前 MemberShell noNav 两页原样保留）。
 * - 会员首页 /member：无 TopJumpBar 与左导航（自带仪表盘导航），只套头部/容器/页脚。
 * - 页脚逐页显隐（对照原版 java-b2b2c-overseas v5.8.61 pc/pages/member 逐页核实）：
 *   原版 CommonPageFooter 被注释的 profile/Info、security/Info、security/dialogInfo
 *   与原版无页脚的 orderInvoice/Info，我方改造前却全带页脚——本批按原版摘除这
 *   6 条路由（含别名 profile/info、security/info）的页脚；其余原版有页脚或我方
 *   新增页（礼物/拍卖/礼品卡等原版无对应页）保持页脚。页脚为服务端组件 props
 *   注入，隐藏路由不渲染进 DOM（其 RSC 载荷仍随 layout 下发，数据走 300s 缓存）。
 */

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import MemberShell from './MemberShell';
import { useMemberNavSeedContext } from './MemberNavSeedProvider';
import { getMemberNavSeed } from '@/lib/member-nav-seed';

const MEMBER_TITLES: Record<string, string> = {
  '/member/account/cardmanagement': '卡管理',
  '/member/account/deposit': '余额充值',
  '/member/account/detail': '账户明细',
  '/member/account/log': '充值记录',
  '/member/account/raplytocard': '余额提现',
  '/member/address': '收货地址',
  '/member/address/editregion': '收货地址',
  '/member/address/list': '收货地址',
  '/member/aftersales': '售后服务',
  '/member/aftersales/apply': '申请售后',
  '/member/aftersales/detail': '售后详情',
  '/member/auction': '我的拍卖',
  '/member/balance': '账户余额',
  '/member/browsinghistory': '浏览历史',
  '/member/browsinghistory/list': '浏览历史',
  '/member/collectproduct': '心愿单',
  '/member/collectproduct/list': '心愿单',
  '/member/collectshop': '收藏的店铺',
  '/member/collectshop/list': '收藏的店铺',
  '/member/comment': '评价晒单',
  '/member/comment/info': '评价晒单',
  '/member/comment/list': '评价晒单',
  '/member/coupon': '我的优惠券',
  '/member/coupon/list': '我的优惠券',
  '/member/favorite': '心愿单',
  '/member/feedback/asklist': '我的留言',
  '/member/feedback/info': '我的留言',
  '/member/feedback/list': '我的留言',
  '/member/gift': '我收到的礼物',
  '/member/giftcard/detail': '礼品卡详情',
  '/member/giftcard/exchange': '礼品卡兑换',
  '/member/giftcard/list': '我的礼品卡',
  '/member/group': '我的拼团',
  '/member/group/info': '拼团详情',
  '/member/group/list': '我的拼团',
  '/member/inquiry': '商品咨询',
  '/member/inquiry/info': '咨询详情',
  '/member/inquiry/list': '商品咨询',
  '/member/invoicetitle': '发票抬头',
  '/member/joining/list': '我的拼团',
  '/member/order/claiminfo': '认款信息',
  '/member/order/detail': '订单详情',
  '/member/order/info': '订单详情',
  '/member/order/list': '我的订单',
  '/member/orderinvoice': '发票申请',
  '/member/orderinvoice/detail': '发票详情',
  '/member/orderinvoice/info': '申请发票',
  '/member/orderinvoice/list': '发票申请',
  '/member/pin/group': '拼团详情',
  '/member/pin/list': '我的团购',
  '/member/profile': '账户资料',
  '/member/profile/info': '账户资料',
  '/member/rechargegift': '我的赠品',
  '/member/return/info': '售后申请',
  '/member/return/list': '售后申请',
  '/member/return/log': '退款申请记录',
  '/member/return/loginfo': '申请详情',
  '/member/security': '账户安全',
  '/member/security/dialoginfo': '账户安全',
  '/member/security/info': '账户安全',
  '/member/termpay': '账期支付',
  '/member/termpay/list': '账期支付',
  '/member/usercertification': '会员实名认证',
  '/member/usercertification/info': '会员实名认证',
  '/member/userinvoice/confirminfo': '增票资质确认书',
  '/member/userinvoice/info': '增票资质',
  '/member/usermessage/list': '站内信',
};

const NO_NAV_ROUTES = new Set(['/member/pin/group', '/member/usermessage/list']);
const NO_FOOTER_ROUTES = new Set([
  '/member/profile',
  '/member/profile/info',
  '/member/security',
  '/member/security/info',
  '/member/security/dialoginfo',
  '/member/orderinvoice/info',
]);
const POINTS_ROUTES = new Set(['/member/points', '/member/point', '/member/point/list']);

const MemberTitleOverrideContext = createContext<(title: string | null) => void>(() => undefined);

/** 页面注册动态标题（如发票详情 reapply 模式）；卸载时自动清除、回落路由映射。 */
export function MemberTitleOverride({ title }: { title: string }) {
  const setOverride = useContext(MemberTitleOverrideContext);
  useEffect(() => {
    setOverride(title);
    return () => setOverride(null);
  }, [setOverride, title]);
  return null;
}

export default function MemberFrame({
  header,
  footer,
  children,
}: {
  header: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const pathname = (usePathname() || '/member').replace(/\/$/, '') || '/member';
  const [titleOverride, setTitleOverride] = useState<string | null>(null);
  const navSeed = useMemberNavSeedContext();

  const isHome = pathname === '/member';
  let title = MEMBER_TITLES[pathname] ? t(MEMBER_TITLES[pathname]) : '';
  if (POINTS_ROUTES.has(pathname)) {
    const integralName = navSeed?.config.integralName || getMemberNavSeed().config.integralName || '积分';
    title = t('我的{name}', { name: integralName });
  }
  if (titleOverride) title = titleOverride;

  return (
    <MemberTitleOverrideContext.Provider value={setTitleOverride}>
      {header}
      <main className="pc-member-page">
        {isHome ? (
          children
        ) : (
          <MemberShell title={title} noNav={NO_NAV_ROUTES.has(pathname)}>
            {children}
          </MemberShell>
        )}
      </main>
      {NO_FOOTER_ROUTES.has(pathname) ? null : footer}
    </MemberTitleOverrideContext.Provider>
  );
}
