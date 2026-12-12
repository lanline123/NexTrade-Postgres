/**
 * 装修预览轮播（A-S 双库清理：替代 @nutui/nutui-react Swiper，admin 只留 Semi 一套库）。
 * API 与原 NutUI 用法同形（autoplay 毫秒 / loop / onChange / indicator 节点或 false /
 * direction vertical / className / style），7 个 H5 装修 Preview 零改调用点只换 import。
 * 行为口径：自动播放、循环无缝（首尾克隆+过渡后吸附）、指针拖拽切换、指示点由调用方自绘
 * （.image-ad-dots 数值不变，本组件只提供绝对定位座位）。
 * 定高口径不变：容器高度由外层定高类锁定（.preview-swiper height:100%），
 * 未定高时按最高幻灯撑高（flex 拉伸），与 NutUI 时期一致。
 */
import { Children, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

export function SwiperItem({ children }: { children?: ReactNode }) {
    return <div className="preview-swiper-item" style={{ flex: "0 0 100%", height: "100%", minWidth: 0 }}>{children}</div>;
}

interface PreviewSwiperProps {
    autoplay?: number | false;
    loop?: boolean;
    onChange?: (index: number) => void;
    indicator?: ReactNode | false;
    direction?: "horizontal" | "vertical";
    className?: string;
    style?: CSSProperties;
    children?: ReactNode;
}

export function Swiper({ autoplay, loop, onChange, indicator, direction = "horizontal", className, style, children }: PreviewSwiperProps) {
    const items = Children.toArray(children);
    const count = items.length;
    const vertical = direction === "vertical";
    const looping = Boolean(loop) && count > 1;
    // pos 为轨道位置：looping 时 1..count 为真实页，0 与 count+1 为克隆页
    const [pos, setPos] = useState(looping ? 1 : 0);
    const [animate, setAnimate] = useState(true);
    const [dragDelta, setDragDelta] = useState(0);
    const dragStart = useRef<number | null>(null);
    const rootRef = useRef<HTMLDivElement>(null);

    const realIndex = count === 0 ? 0 : looping ? ((pos - 1) % count + count) % count : Math.min(pos, count - 1);

    const go = useCallback((next: number) => {
        setAnimate(true);
        setPos(next);
    }, []);

    useEffect(() => {
        onChange?.(realIndex);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [realIndex]);

    useEffect(() => {
        if (!autoplay || count <= 1) return;
        const timer = window.setInterval(() => {
            setAnimate(true);
            setPos((p) => {
                if (looping) return p + 1;
                return p >= count - 1 ? p : p + 1;
            });
        }, autoplay);
        return () => window.clearInterval(timer);
    }, [autoplay, count, looping, pos]);

    // 幻灯数变化（编辑增删图）时钳回合法位置
    useEffect(() => {
        setPos((p) => {
            const max = looping ? count : count - 1;
            const min = looping ? 1 : 0;
            return Math.min(Math.max(p, min), Math.max(min, max));
        });
    }, [count, looping]);

    const onTransitionEnd = () => {
        if (!looping) return;
        if (pos === count + 1) {
            setAnimate(false);
            setPos(1);
        } else if (pos === 0) {
            setAnimate(false);
            setPos(count);
        }
    };

    const axisPos = (e: React.PointerEvent) => (vertical ? e.clientY : e.clientX);
    const onPointerDown = (e: React.PointerEvent) => {
        if (count <= 1) return;
        dragStart.current = axisPos(e);
        setDragDelta(0);
    };
    const onPointerMove = (e: React.PointerEvent) => {
        if (dragStart.current === null) return;
        setDragDelta(axisPos(e) - dragStart.current);
    };
    const onPointerUp = () => {
        if (dragStart.current === null) return;
        const delta = dragDelta;
        dragStart.current = null;
        setDragDelta(0);
        if (Math.abs(delta) < 40) return;
        const step = delta < 0 ? 1 : -1;
        const next = pos + step;
        if (!looping && (next < 0 || next > count - 1)) return;
        go(next);
    };

    const slides = looping ? [items[count - 1], ...items, items[0]] : items;
    const size = vertical ? rootRef.current?.clientHeight || 1 : rootRef.current?.clientWidth || 1;
    const dragPct = dragStart.current !== null ? (dragDelta / size) * 100 : 0;
    const offset = -(pos * 100) + dragPct;

    return (
        <div
            ref={rootRef}
            className={`preview-swiper${className ? ` ${className}` : ""}`}
            style={{ position: "relative", overflow: "hidden", touchAction: vertical ? "pan-x" : "pan-y", ...style }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
        >
            <div
                className="preview-swiper-track"
                onTransitionEnd={onTransitionEnd}
                style={{
                    display: "flex",
                    flexDirection: vertical ? "column" : "row",
                    height: "100%",
                    transform: vertical ? `translateY(${offset}%)` : `translateX(${offset}%)`,
                    transition: animate && dragStart.current === null ? "transform 0.4s ease" : "none",
                }}
            >
                {slides.map((slide, i) => (
                    <div key={i} style={{ flex: "0 0 100%", height: "100%", minWidth: 0, minHeight: 0 }}>{slide}</div>
                ))}
            </div>
            {indicator ? (
                <div className="preview-swiper-indicator" style={{ position: "absolute", left: 0, right: 0, bottom: 10, zIndex: 2, pointerEvents: "none" }}>
                    {indicator}
                </div>
            ) : null}
        </div>
    );
}

export default Swiper;
