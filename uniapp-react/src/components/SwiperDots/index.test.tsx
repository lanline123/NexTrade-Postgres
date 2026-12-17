import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SwiperDots from "./index";
// @ts-expect-error Vitest 的 ?inline 资源在测试环境由 Vite 提供类型处理
import dotsCss from "./index.scss?inline";

vi.mock("@tarojs/components", async () => {
    const { forwardRef } = await import("react");
    return {
        View: forwardRef<HTMLDivElement, any>(({ children, className, style, onClick }, ref) => (
            <div ref={ref} className={className} style={style} onClick={onClick}>
                {children}
            </div>
        ))
    };
});

afterEach(() => {
    cleanup();
    document.getElementById("swiper-dots-test-style")?.remove();
    document.body.replaceChildren();
});

describe("SwiperDots", () => {
    it("样式一使用 default 横条并拉长当前项", () => {
        const ui = render(<SwiperDots count={3} current={1} picPageType={1} selectColor="#f00" />);
        const root = ui.container.firstElementChild!;
        expect(root.classList.contains("swiper-dots--default")).toBe(true);
        const dots = root.querySelectorAll(".swiper-dots__dot");
        expect(dots).toHaveLength(3);
        expect(dots[0].classList.contains("active")).toBe(false);
        expect(dots[1].classList.contains("active")).toBe(true);
        expect((dots[1] as HTMLElement).style.backgroundColor).toBe("rgb(255, 0, 0)");
        expect((dots[0] as HTMLElement).style.backgroundColor).toBe("rgba(0, 0, 0, 0.3)");
    });

    it("样式二使用 dot 圆点，样式三使用白色圆点和胶囊底盒", () => {
        const dot = render(<SwiperDots count={2} current={0} picPageType={2} selectColor="#123456" />);
        expect(dot.container.firstElementChild!.classList.contains("swiper-dots--dot")).toBe(true);
        expect(dot.container.querySelector(".swiper-dots__box")).toBeNull();
        cleanup();

        const capsule = render(
            <SwiperDots count={2} current={1} picPageType={"3" as any} color="#fff" selectColor="#123456" />
        );
        const root = capsule.container.firstElementChild!;
        expect(root.classList.contains("swiper-dots--capsule")).toBe(true);
        expect(root.classList.contains("swiper-dots--dot")).toBe(true);
        const dots = root.querySelectorAll(".swiper-dots__dot");
        expect((dots[0] as HTMLElement).style.backgroundColor).toBe("rgb(255, 255, 255)");
        expect((dots[1] as HTMLElement).style.backgroundColor).toBe("rgb(18, 52, 86)");
        expect((dots[0] as HTMLElement).style.border).toBe("1px solid rgba(0, 0, 0, 0.3)");
        expect((dots[1] as HTMLElement).style.border).toBe("");
    });

    it("可显式覆盖 mode，并允许点击指示点切页", () => {
        const onSelect = vi.fn();
        const ui = render(
            <SwiperDots count={2} current={0} picPageType={2} mode="default" onSelect={onSelect} />
        );
        const root = ui.container.firstElementChild!;
        expect(root.classList.contains("swiper-dots--default")).toBe(true);
        fireEvent.click(root.querySelectorAll(".swiper-dots__dot")[1]);
        expect(onSelect).toHaveBeenCalledWith(1);
    });

    it("隐藏 Taro Swiper 内部残留分页，避免自绘指示器之外多出一组", () => {
        const style = document.createElement("style");
        style.id = "swiper-dots-test-style";
        style.textContent = dotsCss;
        document.head.appendChild(style);
        document.body.innerHTML = `
            <div class="swiper-dots-anchor">
                <div class="swiper-pagination swiper-pagination-bullets"></div>
            </div>`;
        expect(getComputedStyle(document.querySelector(".swiper-pagination")!).display).toBe("none");
    });
});
