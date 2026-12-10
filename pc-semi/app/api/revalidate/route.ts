import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { HOME_DECORATE_TAG } from '@/lib/api';

/**
 * 首页装修按需失效入口（HP-09）。
 *
 * 背景：getHomeDecorate / getPcHeader 的正式模式 fetch 挂了 HOME_DECORATE_TAG，
 * 此前装修发布后只能等 60s TTL 自然过期。本入口供装修发布侧（后台发布动作 /
 * 后端发布回调）在发布成功后调用，使新装修秒级生效：
 *
 *   POST /api/revalidate
 *   Header: x-revalidate-secret: <PC_REVALIDATE_SECRET>
 *   （也接受 ?secret= 查询参数，便于只支持 GET 的发布回调通道用 GET 调用）
 *
 * 安全口径：密钥只从环境变量 PC_REVALIDATE_SECRET 读；未配置环境变量时
 * 恒 401（fail-closed），不给任何无密钥失效全站首页缓存的通道。
 * 注意 next.config 的 /api/:path* rewrite 是 afterFiles 形态，文件系统路由
 * 优先，本路由不会被转发到后端（middleware 的 matcher 同样排除 /api）。
 */
export const dynamic = 'force-dynamic';

function handle(request: NextRequest): NextResponse {
  const secret = process.env.PC_REVALIDATE_SECRET || '';
  const provided =
    request.headers.get('x-revalidate-secret') || new URL(request.url).searchParams.get('secret') || '';
  if (!secret || provided !== secret) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }
  revalidateTag(HOME_DECORATE_TAG);
  return NextResponse.json({ ok: true, tag: HOME_DECORATE_TAG, now: Date.now() });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  return handle(request);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return handle(request);
}
