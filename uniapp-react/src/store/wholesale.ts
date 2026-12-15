import { create } from "zustand";

import { getWholesaleIdentity } from "@/api/wholesale/me";
import type { WholesaleIdentity } from "@/types/wholesale/identity";

/**
 * 批发商身份 store（自 Java store/wholesale.ts 等价移植，Pinia → zustand）
 * - 持有 GET /api/wholesale/me 返回的 identity
 * - 提供 loadIdentity（带缓存 + 防并发）/ showWholesale（总开关 + 身份）/ reset
 * - 与 useUserStore 独立，避免污染零售用户态
 */
const defaultIdentity = (): WholesaleIdentity => ({
    isWholesaler: false,
    gradeId: 0,
    gradeName: "",
    globalEnabled: false
});

/** 并发请求复用，避免短时间多处触发重复调用 */
let pending: Promise<WholesaleIdentity> | null = null;

export interface WholesaleState {
    identity: WholesaleIdentity;
    identityLoaded: boolean;
    /** 渲染批发能力的充要条件：总开关 + 身份 */
    showWholesale: boolean;
    /** 拉取批发身份；未登录态后端回 isWholesaler=false 不报错 */
    loadIdentity: (force?: boolean) => Promise<WholesaleIdentity>;
    /** 登出 / 切号清空状态 */
    reset: () => void;
}

export const useWholesaleStore = create<WholesaleState>((set, get) => ({
    identity: defaultIdentity(),
    identityLoaded: false,
    showWholesale: false,
    loadIdentity: async (force = false): Promise<WholesaleIdentity> => {
        if (!force && get().identityLoaded) return get().identity;
        if (pending) return pending;
        pending = getWholesaleIdentity()
            .then((res) => {
                const identity = { ...defaultIdentity(), ...(res || {}) };
                set({ identity, identityLoaded: true, showWholesale: !!(identity.globalEnabled && identity.isWholesaler) });
                return identity;
            })
            .catch((err) => {
                console.error("[wholesale] loadIdentity failed:", err);
                const identity = defaultIdentity();
                set({ identity, identityLoaded: true, showWholesale: false });
                return identity;
            })
            .finally(() => {
                pending = null;
            });
        return pending;
    },
    reset: () => {
        pending = null;
        set({ identity: defaultIdentity(), identityLoaded: false, showWholesale: false });
    }
}));
