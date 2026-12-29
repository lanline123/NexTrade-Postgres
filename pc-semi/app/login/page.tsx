import type { Metadata } from 'next';
import PcFooter from '@/components/PcFooter';
import LoginClient from '@/components/LoginClient';
import { getHeaderBootstrap, getPcLoginDecorate } from '@/lib/api';
import { serverDecorateLocaleCode } from '@/i18n/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '登录' };

/**
 * 登录页：按登录页装修 home/home/pcLogin 的 loginMode 渲染三套版式。
 * - 1 经典版 / 2 简约版：消费头部、背景、登录区高度等装修项
 * - 3 当前双栏扫码版：保持现行线上固定浅灰背景与扫码 + 表单布局
 *
 * 店铺 logo / 名称 / 注册开关来自 getHeaderBootstrap（common/config/base），
 * PcFooter 保留在主体之下（滚动可见）。
 */
export default async function LoginPage() {
  const [decorate, bootstrap] = await Promise.all([
    getPcLoginDecorate(serverDecorateLocaleCode()).catch(() => null),
    getHeaderBootstrap().catch(() => null),
  ]);
  const base = bootstrap?.base || null;
  return (
    <>
      <LoginClient
        shopName={String(base?.shopName || base?.shopTitle || '万物新生')}
        shopLogo={String(base?.shopLogo || '')}
        channelConfig={base}
        shopRegClosed={Number(base?.shopRegClosed ?? 0)}
        decorate={decorate}
      />
      <PcFooter />
    </>
  );
}
