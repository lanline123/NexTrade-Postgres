'use client';

/**
 * PC 头部（单形态，用户 2026-12-11 裁定：全部收敛为一种，不区分简约/跨境风格）
 *
 * 原双主体（PcHeaderSimple 简约 / 本文件跨境）已合并为一套：顶栏
 * PcHeaderTopBar（入口齐备、开关控制显隐）+ 主体 PcHeaderSimple
 * （logo / 分类 / 搜索 / 主导航 / 我的 / 购物车）。装修配置中的
 * styleType 不再决定形态，颜色/背景/显示开关照常生效。
 * 本文件保留全站既有引用面（114 页），只做分发。
 */
import PcHeaderSimple from '@/components/PcHeaderSimple';
import type { PcHeaderConfig } from '@/decorate/types';
import type { PcHeaderBootstrap } from '@/lib/header-bootstrap';

export default function PcHeader({
  config,
  isWhite = true,
  page = '',
  shopSearch,
  bootstrap = null,
}: {
  config?: PcHeaderConfig | null;
  isWhite?: boolean;
  page?: string;
  shopSearch?: boolean;
  /** 服务端预取的头部公共数据（Logo / 语言 / 货币），由 PcHeaderWithData 注入 */
  bootstrap?: PcHeaderBootstrap | null;
}) {
  return (
    <PcHeaderSimple
      config={config}
      isWhite={isWhite}
      page={page}
      shopSearch={shopSearch}
      bootstrap={bootstrap}
    />
  );
}
