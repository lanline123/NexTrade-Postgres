<script setup lang="ts">
import { onLaunch, onPageNotFound, onShow, onHide } from "@dcloudio/uni-app";
import { useThemeStore } from "@/store/theme";
import { useConfigStore } from "@/store/config";
import { useAuthorityStore } from "@/store/authority";
import { checkIdentity } from "@/utils/permission";
import { isDesktopBrowser } from "@/utils/index";

// 非移动端跳转 pcMobile（iframe / pages/im 除外，照抄原产物 App）
const redirectDesktop = () => {
    const isInIframe = (() => {
        try {
            return window.self !== window.top;
        } catch {
            return true;
        }
    })();
    if (isInIframe) return;
    if (window.location.href.includes("pages/im")) return;
    if (isDesktopBrowser()) {
        const pcDomain = useConfigStore().baseInfo.pcDomain ? useConfigStore().baseInfo.pcDomain : window.location.origin;
        const target = `${pcDomain}/pcMobile`;
        const current = `${window.location.origin}${location.pathname}${location.search}`;
        window.location.replace(`${target}?src=${encodeURIComponent(current)}`);
    }
};

const handleWindowResize = () => {
    useConfigStore().getWindowInfo();
};

onLaunch(async () => {
    uni.hideTabBar({ fail: () => {} });
    useConfigStore().getNavHeight();
    useConfigStore().getWindowInfo();
    useConfigStore().setXClientType();
    const identity = checkIdentity();
    try {
        useConfigStore().initLoading = false;
        await Promise.all([]);
        useConfigStore().initLoading = true;
    } catch {}
    useThemeStore().applyPrimaryColor();
    if (identity === "ready") {
        await useConfigStore().getAdminBaseData();
        useAuthorityStore().fetchAuthority();
    }
    redirectDesktop();
    uni.onWindowResize(handleWindowResize);
});

onShow(() => {});
onHide(() => {
    uni.offWindowResize(handleWindowResize);
});
onPageNotFound(() => {
    uni.redirectTo({ url: "/pages/404" });
});
</script>

<style lang="scss">
/* #ifndef APP-NVUE */
@import "uview-plus/index.scss";
@import "./static/font/iconfont.css";
@import "./static/css/style.css";
/* #endif */
</style>
