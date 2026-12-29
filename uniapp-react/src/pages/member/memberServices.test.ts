import { expect, it } from "vitest";
import { memberServices, serviceVisible } from "../../../../shared/memberServices";

const catalog = [
    { picTitle: "账号管理", picLink: { link: "/pages/user/profile/index" } },
    { picTitle: "帮助中心", picLink: "/pages/article/issue/list" }
];

it("补齐默认服务和移动端自动入口，保留原顺序、定制内容及隐藏状态", () => {
    const saved = [
        { picTitle: "礼物", picLink: { link: "/pages/user/giftReceived" }, isShow: "0" },
        { picTitle: "自定义", picLink: "/custom", extra: 7 },
        { picTitle: "个人资料", picLink: "/pages/user/profile/index" }
    ];
    const items = memberServices(saved, catalog);
    expect(items.slice(0, 3)).toEqual(saved);
    expect(items.map(i => i.picTitle)).toEqual(["礼物", "自定义", "个人资料", "帮助中心", "我的买家秀", "游客查单"]);
    expect(items.filter(serviceVisible).map(i => i.picTitle)).toEqual(["自定义", "个人资料", "我的买家秀", "游客查单"]);
    expect(memberServices(items, catalog)).toEqual(items);
});

it("全部隐藏并保存后不重新补入，恢复时保留排序", () => {
    const items = memberServices([], catalog).reverse().map(i => ({ ...i, isShow: false }));
    const restored = memberServices(JSON.parse(JSON.stringify(items)));
    expect(restored.filter(serviceVisible)).toEqual([]);
    expect(restored).toEqual(items);
    expect(restored).toHaveLength(5);
});

it("旧版菜单保留已有目录的隐藏状态，只补上游客查单", () => {
    const items = memberServices([], catalog, { legacy: true });
    expect(items).toHaveLength(3);
    expect(items.filter(serviceVisible)).toEqual([{ picTitle: "游客查单", picLink: "/pages/order/guestOrders" }]);
});

it.each([false, true])("游客查单改名、排序或隐藏后不重复补入（legacy=%s）", legacy => {
    const entry = { picTitle: "找订单", picLink: { appLink: "/pages/order/guestOrders?from=member" },
        picUrl: "custom.png", isShow: 0 };
    const saved = [entry, ...catalog];
    const restored = memberServices(saved, [...catalog, { picTitle: "游客查单", picLink: "/pages/order/guestOrders" }], { legacy });
    expect(restored.slice(0, saved.length)).toEqual(saved);
    expect(restored.some(item => item.picTitle === "游客查单")).toBe(false);
    expect(restored.filter(serviceVisible)).not.toContain(entry);
    expect(memberServices(restored, [], { legacy })).toEqual(restored);
});
