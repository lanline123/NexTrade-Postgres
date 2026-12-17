import { useEffect, useState, type RefObject } from "react";
import Taro from "@tarojs/taro";
import { getElementRect } from "@/utils";

export function useCategoryWidth(root: RefObject<any>) {
    const [width, setWidth] = useState(0);
    useEffect(() => {
        let active = true;
        const measure = async () => {
            const rect = await getElementRect(".category-nav", root.current);
            if (active && rect?.width) setWidth(rect.width);
        };
        const node = root.current?.querySelector?.(".category-nav");
        const observer = node && typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
        observer?.observe(node);
        void measure();
        Taro.onWindowResize(measure);
        return () => {
            active = false;
            observer?.disconnect();
            Taro.offWindowResize(measure);
        };
    }, [root]);
    return width;
}

export function indicatorPosition(left: number, content: number, viewport: number, thumb: number) {
    const range = content - viewport;
    if (range <= 0 || !Number.isFinite(left)) return 0;
    return Math.max(0, Math.min(1, left / range)) * Math.max(0, 100 - thumb);
}
