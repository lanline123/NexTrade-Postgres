import { useCallback, useEffect } from "react";
import Taro, { useDidShow, useRouter } from "@tarojs/taro";

import { useTabbarStore } from "@/store/tabbar";
import { clearSeoOnNavigate, guardPage } from "@/utils/permission";
import { buildQueryString } from "@/utils";

/**
 * 页面级 mixin 替代（旧方案为全局 Vue mixin）：
 * 在页面挂载/展示时把当前路由同步进 tabbar store，供自定义 tabBar 高亮与
 * 「是否 tabbar 页」判断使用。
 */
export function useSyncCurrRoute() {
    const router = useRouter();
    const setCurrRoute = useTabbarStore((s) => s.setCurrRoute);

    const syncRoute = useCallback(() => {
        // setCurrRoute 统一处理 H5 的部署前缀和 stamp 参数。
        const path = Taro.getCurrentPages().slice(-1)[0]?.path || router.path;
        if (path) setCurrRoute(path);
    }, [router.path, setCurrRoute]);

    // 对齐原版 mixin 的 onLoad 和 onShow。返回缓存页面时挂载逻辑不会再次执行。
    useEffect(syncRoute, [syncRoute]);
    useDidShow(syncRoute);
}

/**
 * 页面级登录守卫（替代旧 uni.addInterceptor 路由拦截器，见 utils/permission.ts 说明）。
 */
export function useAuthGuard() {
    const router = useRouter();

    useEffect(() => {
        clearSeoOnNavigate();
        // Taro can add an internal ?stamp to router.path, hiding the H5 page query.
        if (process.env.TARO_ENV === "h5") {
            guardPage(window.location.pathname + window.location.search);
            return;
        }
        const url = router.path.startsWith("/") ? router.path : `/${router.path}`;
        const query = buildQueryString(router.params || {});
        guardPage(url.includes("?") ? url : url + query);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [router.path]);
}

/**
 * 所有页面的统一入口守卫：路由同步 + 权限校验。
 * 页面组件（或统一 PageShell）只需调用 usePageGuards()。
 */
export function usePageGuards() {
    useSyncCurrRoute();
    useAuthGuard();
}
