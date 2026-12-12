// 工作台功能菜单（照抄原产物主包 GS/YS/KS；icon 为 staticResource 相对路径）
export interface MenuItem {
    key: string;
    name: string;
    icon: string;
    badge?: string;
    path?: string;
    adminPath?: string;
    authSn: string | string[];
}
export interface MenuGroup {
    title: string;
    items: MenuItem[];
}

export const menuGroups: MenuGroup[] = [
    {
        title: "商品",
        items: [
            { key: "releaseProductNew", name: "发布商品", icon: "panel/releaseproduct.png", badge: "panel/NEW.png", authSn: "productManage" },
            { key: "releaseProductOld", name: "发布商品", icon: "panel/releaseproduct_old.png", adminPath: "/product/publish", authSn: "productManage" },
            { key: "productManage", name: "商品管理", icon: "panel/productmanage.png", path: "/pages/product/index", authSn: "productManage" }
        ]
    },
    {
        title: "交易",
        items: [
            { key: "orderManage", name: "订单管理", icon: "panel/ordermanage.png", path: "/pages/order/index", authSn: "orderManage" },
            { key: "afterSaleOrder", name: "售后订单", icon: "panel/aftersaleorder.png", path: "/pages/order/index", authSn: "aftersalesManage" }
        ]
    },
    {
        title: "营销",
        items: [
            { key: "coupon", name: "优惠券", icon: "panel/coupon.png", path: "/pages/coupon/list", authSn: "couponManage" },
            { key: "seckill", name: "限时秒杀", icon: "panel/seckill.png", adminPath: "/promotion/seckill/list", authSn: "seckillManage" },
            { key: "fullReduce", name: "满减活动", icon: "panel/fullreduce.png", adminPath: "/promotion/full-reduction/list", authSn: "fullReductionManage" },
            { key: "buyGift", name: "满赠活动", icon: "panel/buygift.png", adminPath: "/promotion/reward-gift/list", authSn: "rewardGiftManage" },
            { key: "timeLimitDiscount", name: "限时折扣", icon: "panel/timelimitdiscount.png", adminPath: "/promotion/limitdiscount-gift/list", authSn: "limitdiscountManage" },
            { key: "groupBuy", name: "拼团活动", icon: "panel/groupbuy.png", adminPath: "/promotion/groupon/list", authSn: "grouponPromotionManage" },
            { key: "freeGift", name: "活动赠品", icon: "panel/freegift.png", adminPath: "/promotion/product-gift/list", authSn: "productGiftManage" },
            { key: "ecoupon", name: "电子卡券", icon: "panel/ecoupon.png", adminPath: "/promotion/e-card/list", authSn: "eCardManage" },
            { key: "giftCard", name: "礼品卡", icon: "panel/giftcard.png", adminPath: "/promotion/giftCard/list", authSn: "giftCardManage" }
        ]
    },
    {
        title: "发货",
        items: [
            { key: "writeOff", name: "去核销", icon: "panel/write-off.png", path: "/pages/order/verify/index", authSn: "orderManage" },
            { key: "shippingTemplate", name: "运费模版", icon: "panel/shipping-template.png", path: "/pages/shippingTemplate/list", authSn: ["shippingTplManage", "shopShippingTplManage"] },
            { key: "address", name: "地址管理", icon: "panel/address.png", path: "/pages/address/list", authSn: ["logisticsManage", "shopShipReceiveInfoManage"] }
        ]
    },
    {
        title: "其它",
        items: [{ key: "dataCenter", name: "数据中心", icon: "panel/datacenter.png", path: "/pages/dataCenter/index", authSn: "consoleManage" }]
    }
];

export const menuItemMap: Record<string, MenuItem> = menuGroups.reduce((map: Record<string, MenuItem>, group) => {
    group.items.forEach((item) => {
        map[item.key] = item;
    });
    return map;
}, {});

export const defaultPinnedKeys = ["releaseProductNew", "productManage", "orderManage", "dataCenter", "coupon", "seckill"];

// 发布商品新/旧入口与核销入口的特殊 key 集合（原产物 VS/$S）
export const releaseProductKeys = ["releaseProductNew", "releaseProductOld"];
export const writeOffKeys = ["writeOff"];

// 跨页初始 tab/状态传递键（原产物 qS/US/QS）
export const ORDER_INITIAL_TAB_KEY = "seller:order-initial-tab";
export const ORDER_INITIAL_STATUS_KEY = "seller:order-initial-status";
export const MESSAGE_INITIAL_MSGTYPE_KEY = "seller:message-initial-msgtype";

export function sanitizePinnedKeys(keys: any): string[] {
    if (!Array.isArray(keys)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const key of keys) {
        if (typeof key === "string" && menuItemMap[key] && !seen.has(key)) {
            seen.add(key);
            result.push(key);
        }
    }
    return result;
}
