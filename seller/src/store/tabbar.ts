import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { useConfigStore } from "@/store/config";
import { formatLink } from "@/utils/index";

export interface TabbarItem {
    link: string;
    image: string;
    activeImage: string;
    text: string;
}

// 自绘 tabBar 五项（图标照抄原产物：10 个 PNG 全在 static/tabbar；商品/营销未激活图原产物为外链 ico_3/ico_5，已下载原图本地化为 product.png/marketing.png）
export const tabbarDefaultList: TabbarItem[] = [
    { link: "/pages/index/index", image: "/seller/static/tabbar/workbench.png", activeImage: "/seller/static/tabbar/workbench-active.png", text: "工作台" },
    { link: "/pages/order/index", image: "/seller/static/tabbar/order.png", activeImage: "/seller/static/tabbar/order-active.png", text: "订单" },
    { link: "/pages/product/index", image: "/seller/static/tabbar/product.png", activeImage: "/seller/static/tabbar/product-active.png", text: "商品" },
    { link: "/pages/message/index", image: "/seller/static/tabbar/message.png", activeImage: "/seller/static/tabbar/message-active.png", text: "消息" },
    { link: "/pages/marketing/index", image: "/seller/static/tabbar/marketing.png", activeImage: "/seller/static/tabbar/marketing-active.png", text: "营销" }
];

export const useTabbarStore = defineStore("tabbar", () => {
    const tabbarListDefault = ref<TabbarItem[]>([...tabbarDefaultList]);
    const tabbarEnableAnimation = ref(false);
    const tabbarHeightNum = ref(60);
    const currRoute = ref("");
    const tabbarBackgroundColorType = ref(1);
    const tabbarBackgroundColor = ref("");
    const tabbarCornerStyle = ref(1);
    const tabbarIconColorType = ref(1);
    const tabbarSelectedTextColor = ref("");
    const tabbarUnselectedTextColor = ref("");

    const tabbarList = computed(() => tabbarListDefault.value);
    const tabbarHeight = computed(() => tabbarHeightNum.value + useConfigStore().safeBottom + "px");
    const tabbarBackground = computed(() => (tabbarBackgroundColorType.value === 2 && tabbarBackgroundColor.value ? tabbarBackgroundColor.value : ""));
    const tabbarRadius = computed(() => {
        switch (tabbarCornerStyle.value) {
            case 2:
                return "16rpx 16rpx 0 0";
            case 3:
                return "32rpx 32rpx 0 0";
            default:
                return "0";
        }
    });
    const formatTabarList = computed(() => tabbarList.value.map((item) => formatLink(item.link).split("?")[0]));
    const currentActiveValue = computed(() => formatTabarList.value.findIndex((link) => `/${currRoute.value}` === link));

    function getTabbarList() {
        tabbarListDefault.value = [...tabbarDefaultList];
    }

    return {
        tabbarListDefault,
        tabbarEnableAnimation,
        tabbarList,
        tabbarHeightNum,
        tabbarHeight,
        tabbarBackgroundColorType,
        tabbarBackgroundColor,
        tabbarCornerStyle,
        tabbarIconColorType,
        tabbarSelectedTextColor,
        tabbarUnselectedTextColor,
        tabbarBackground,
        tabbarRadius,
        formatTabarList,
        currentActiveValue,
        currRoute,
        getTabbarList
    };
});
