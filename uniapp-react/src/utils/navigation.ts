import Taro from "@tarojs/taro";

/**
 * 执行页面返回，行为与 TigNavbar 保持一致。
 * H5 有站内页面栈时使用浏览器历史；直达/刷新进入（页面栈只剩本页）时
 * history.back() 无反应或退出本站，改回首页（与非 H5 空栈口径一致）。
 * （Phase 1 未声明原生 tabBar，页面栈为空时用 reLaunch 回首页）
 */
export const navigateBack = () => {
    if (process.env.TARO_ENV === "h5") {
        const pageList = Taro.getCurrentPages();
        if (pageList.length > 1) {
            history.back();
        } else {
            Taro.reLaunch({ url: "/pages/index/index" }).catch(() => {});
        }
        return;
    }
    const pageList = Taro.getCurrentPages();
    if (pageList.length > 1) {
        Taro.navigateBack().catch(() => {});
    } else {
        Taro.reLaunch({ url: "/pages/index/index" }).catch(() => {});
    }
};
