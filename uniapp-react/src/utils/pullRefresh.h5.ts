import { useThemeStore } from "@/store/theme";
import "../styles/pullRefresh.h5.scss";

// Taro 的刷新容器位于 TigLayout 外，不能直接继承页面主题。
export function installPullRefresh() {
    const root = document.documentElement;
    const syncColor = () => root.style.setProperty("--pull-refresh-color", useThemeStore.getState().themeStyle["--general"] || "#ff4444");
    syncColor();
    const unsubscribe = useThemeStore.subscribe(syncColor);

    // 复用 Taro 已算好的阻尼位移。只读内联样式，不测量布局，也不接管触摸事件。
    const followPull = (event: TouchEvent) => {
        if (!(event.target instanceof Element)) return;
        const content = event.target.closest<HTMLElement>(".rmc-pull-to-refresh-content");
        if (!content?.style.transform || typeof DOMMatrixReadOnly === "undefined") return;
        const distance = new DOMMatrixReadOnly(content.style.transform).m42;
        const scale = Math.min(1, Math.max(0, distance / 46));
        content.style.setProperty("--refresh-position", `translateY(${25 - distance / 2}px) scale(${scale})`);
    };
    document.addEventListener("touchmove", followPull, { passive: true });
    return () => {
        document.removeEventListener("touchmove", followPull);
        unsubscribe();
        root.style.removeProperty("--pull-refresh-color");
    };
}
