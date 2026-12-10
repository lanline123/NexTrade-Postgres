'use client';

/** 头部导航种子 context：RootLayout 服务端预取后以 prop 注入（同 MemberNavSeed 通道）。 */

import { createContext, useContext, type ReactNode } from 'react';
import type { PcNavSeed } from '@/lib/nav-seed';

const PcNavSeedContext = createContext<PcNavSeed | null>(null);

export default function PcNavSeedProvider({ seed, children }: { seed: PcNavSeed | null; children: ReactNode }) {
  return <PcNavSeedContext.Provider value={seed}>{children}</PcNavSeedContext.Provider>;
}

export function usePcNavSeed(): PcNavSeed | null {
  return useContext(PcNavSeedContext);
}
