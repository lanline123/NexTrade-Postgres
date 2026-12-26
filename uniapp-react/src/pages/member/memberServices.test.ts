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
    expect(items.map(i => i.picTitle)).toEqual(["礼物", "自定义", "个人资料", "帮助中心", "我的买家秀"]);
    expect(items.filter(serviceVisible).map(i => i.picTitle)).toEqual(["自定义", "个人资料", "我的买家秀"]);
    expect(memberServices(items, catalog)).toEqual(items);
});

it("全部隐藏并保存后不重新补入，恢复时保留排序", () => {
    const items = memberServices([], catalog).reverse().map(i => ({ ...i, isShow: false }));
    const restored = memberServices(JSON.parse(JSON.stringify(items)));
    expect(restored.filter(serviceVisible)).toEqual([]);
    expect(restored).toEqual(items);
    expect(restored).toHaveLength(4);
});

it("旧版空菜单提供可恢复的默认入口，不擅自开启服务", () => {
    const items = memberServices([], catalog, { legacy: true });
    expect(items).toHaveLength(2);
    expect(items.filter(serviceVisible)).toEqual([]);
});
