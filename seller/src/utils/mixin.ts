import { useTabbarStore } from "@/store/tabbar";
import { currentRoute } from "@/utils/index";

// 全局 mixin：onLoad/onShow 同步当前路由并隐藏原生 tabBar（照抄原产物 bH）
export default {
    install(app: any) {
        app.mixin({
            onLoad() {
                const route = currentRoute() || "";
                useTabbarStore().$patch((state) => {
                    state.currRoute = route;
                });
                uni.hideTabBar({ animation: false, fail: () => {} });
            },
            onShow() {
                const route = currentRoute() || "";
                useTabbarStore().$patch((state) => {
                    state.currRoute = route;
                });
                uni.hideTabBar({ animation: false, fail: () => {} });
            },
            onPageScroll() {}
        });
    }
};
