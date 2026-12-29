export interface MemberService {
    picTitle?: string;
    picUrl?: string;
    picThumb?: string;
    picLink?: string | { link?: string; appLink?: string; [key: string]: unknown };
    isShow?: boolean | string | number;
    serviceKey?: string;
}

// 查单保留在新旧版服务列表中，关闭新购后仍可查询历史订单。
export const guestOrderService = { picTitle: "游客查单", picLink: "/pages/order/guestOrders" };
const legacyExtras = [guestOrderService];
const extras = [
    { picTitle: "我的买家秀", picLink: "/pages/buyerShow/myList" },
    { picTitle: "我收到的礼物", picLink: "/pages/user/giftReceived" },
    guestOrderService
];

export function servicePath(item: MemberService) {
    const link = item.picLink;
    const path = typeof link === "string" ? link : link?.appLink || link?.link;
    return typeof path === "string" ? path.trim().replace(/^pages\//, "/pages/").split(/[?#]/)[0] : "";
}

export function serviceVisible(item: MemberService) {
    return !["0", "false", "off", "no"].includes(String(item.isShow).trim().toLowerCase());
}

export function serviceMatches(item: MemberService, title: string, path: string) {
    return item.serviceKey === path || item.picTitle === title || servicePath(item) === path;
}

export function memberServices(saved: unknown, catalog: MemberService[] = [], { legacy = false } = {}): MemberService[] {
    const result: MemberService[] = Array.isArray(saved)
        ? saved.filter(item => item && typeof item === "object" && !Array.isArray(item)) : [];
    const configured = legacy || result.length > 0;
    const defaults = legacy ? legacyExtras : extras;
    function append(item: MemberService, hidden: boolean) {
        if (!item?.picTitle) return;
        const path = servicePath(item);
        if (result.some(entry => entry.picTitle === item.picTitle || (path && serviceMatches(entry, item.picTitle!, path)))) return;
        result.push(hidden ? { ...item, isShow: 0 } : { ...item });
    }
    // Missing catalog entries on a previously curated page stay off until enabled.
    for (const item of catalog) {
        const automatic = defaults.some(extra => serviceMatches(item, extra.picTitle, extra.picLink));
        append(item, configured && !automatic);
    }
    for (const item of defaults) append(item, false);
    return result;
}
