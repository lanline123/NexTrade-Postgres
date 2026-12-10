'use client';

/**
 * 会员中心左栏配置种子的 context 通道：RootLayout（服务端）预取归一化后
 * 以 prop 传入，MemberNav 在 SSR 首帧与 hydration 首帧读到同一份值。
 * 模块状态注入跨不过 RSC / client 组件 SSR 两张模块图（冒烟实证），
 * 故走 context prop（见 @/lib/member-nav-seed 头注）。
 */

import { createContext, useContext, type ReactNode } from 'react';
import type { MemberNavSeed } from '@/lib/member-nav-seed';

const MemberNavSeedContext = createContext<MemberNavSeed | null>(null);

export default function MemberNavSeedProvider({
  seed,
  children,
}: {
  seed: MemberNavSeed;
  children: ReactNode;
}) {
  return <MemberNavSeedContext.Provider value={seed}>{children}</MemberNavSeedContext.Provider>;
}

export function useMemberNavSeedContext(): MemberNavSeed | null {
  return useContext(MemberNavSeedContext);
}
