import { afterEach, expect, it, vi } from "vitest";
import { useThemeStore } from "@/store/theme";
import { installPullRefresh } from "./pullRefresh.h5";

vi.mock("@/store/theme", async () => {
    const { create } = await import("zustand");
    return { useThemeStore: create(() => ({ themeStyle: {} })) };
});

afterEach(() => {
    document.body.replaceChildren();
    useThemeStore.setState({ themeStyle: {} });
    vi.unstubAllGlobals();
});

it("刷新图标跟随商城主题，卸载后停止同步", () => {
    const remove = installPullRefresh();
    const color = () => document.documentElement.style.getPropertyValue("--pull-refresh-color");
    try {
        expect(color()).toBe("#ff4444");
        useThemeStore.setState({ themeStyle: { "--general": "#238668" } });
        expect(color()).toBe("#238668");
    } finally {
        remove();
    }
    useThemeStore.setState({ themeStyle: { "--general": "#123456" } });
    expect(color()).toBe("");
});

it("只跟随正在下拉的内容层，不拦截页面手势，超过阈值后不再放大", () => {
    vi.stubGlobal("DOMMatrixReadOnly", class {
        m42: number;
        constructor(value: string) { this.m42 = parseFloat(value.split(",")[1]); }
    });
    const content = document.createElement("div");
    content.className = "rmc-pull-to-refresh-content";
    const child = content.appendChild(document.createElement("div"));
    document.body.appendChild(content);
    const move = () => child.dispatchEvent(new Event("touchmove", { bubbles: true, cancelable: true }));
    const position = () => content.style.getPropertyValue("--refresh-position");
    const remove = installPullRefresh();
    try {
        move();
        expect(position()).toBe("");
        content.style.transform = "translate3d(0px, 23px, 0px)";
        expect(move()).toBe(true);
        expect(position()).toBe("translateY(13.5px) scale(0.5)");
        content.style.transform = "translate3d(0px, 80px, 0px)";
        move();
        expect(position()).toBe("translateY(-15px) scale(1)");
    } finally {
        remove();
    }
    content.style.removeProperty("--refresh-position");
    move();
    expect(position()).toBe("");
});
