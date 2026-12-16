import { cleanup, fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Taro from "@tarojs/taro";

import AttrFilter from "./attrFilter";
import BrandFilter from "./brandFilter";
import FilterDomestic from "./search-result/filter-domestic";
import HeaderOverseas from "./search-result/header-overseas";
import SortFilter, { type SortRadioOption } from "./sortFilter";

vi.mock("@tarojs/components", () => {
    const View = ({ children, className, onClick, style }: any) => (
        <div className={className} onClick={onClick} style={style}>
            {children}
        </div>
    );
    const Text = ({ children, className, style }: any) => (
        <span className={className} style={style}>
            {children}
        </span>
    );
    const ScrollView = ({ children, className, onClick }: any) => (
        <div className={className} onClick={onClick}>
            {children}
        </div>
    );
    const Button = ({ children, className, onClick, style, disabled }: any) => (
        <button type="button" className={className} onClick={onClick} style={style} disabled={disabled}>
            {children}
        </button>
    );
    return { View, Text, ScrollView, Button };
});

vi.mock("@tarojs/taro", () => ({
    default: {
        getCurrentPages: vi.fn(() => [{}, {}]),
        navigateBack: vi.fn(),
        switchTab: vi.fn()
    }
}));

vi.mock("@/utils/i18n", () => ({ t: (value: string) => value }));
vi.mock("@/components/imageSearchEntry", () => ({
    default: ({ color, flushRight }: { color?: string; flushRight?: boolean }) => (
        <span className={`image-search-entry-stub${flushRight ? " is-flush-right" : ""}`} data-color={color} />
    )
}));

afterEach(cleanup);
beforeEach(() => {
    vi.clearAllMocks();
});

describe("海外版排序面板 SortFilter", () => {
    it("渲染推荐/价格降序/价格升序三项并回传 Java 口径选项", () => {
        const onSortChange = vi.fn();
        const { container, getByText } = render(<SortFilter onSortChange={onSortChange} />);

        expect(container.querySelector(".sort-filter-title")?.textContent).toBe("排序");
        expect(container.querySelectorAll(".sort-item")).toHaveLength(3);

        fireEvent.click(getByText("价格从低到高"));
        expect(onSortChange).toHaveBeenCalledWith({ label: "价格从低到高", value: "asc", sort: "price" });
        expect(container.querySelector(".sort-item.active")?.textContent).toContain("价格从低到高");
    });

    it("点击面板内部不冒泡到遮罩", () => {
        const onMask = vi.fn();
        const { getByText } = render(
            <div onClick={onMask}>
                <SortFilter />
            </div>
        );
        fireEvent.click(getByText("排序"));
        expect(onMask).not.toHaveBeenCalled();
    });
});

describe("海外版品牌面板 BrandFilter", () => {
    const brandList = [
        { brandId: 1, brandName: "品牌甲" },
        { brandId: 2, brandName: "品牌乙" }
    ];

    it("按受控 brandIds 显示选中态，点击只回传切换后的新数组", () => {
        const onBrandIdsChange = vi.fn();
        const onChange = vi.fn();
        const Harness = () => {
            const [brandIds, setBrandIds] = useState([1]);
            return (
                <BrandFilter
                    brandList={brandList}
                    brandIds={brandIds}
                    total={12}
                    onBrandIdsChange={(next) => {
                        onBrandIdsChange(next);
                        setBrandIds(next);
                    }}
                    onChange={onChange}
                />
            );
        };
        const { container, getByText } = render(
            <Harness />
        );

        expect(container.querySelectorAll(".brand-item.active")).toHaveLength(1);
        expect(container.querySelector(".brand-item.active")?.textContent).toBe("品牌甲");

        fireEvent.click(getByText("品牌乙"));
        expect(onBrandIdsChange).toHaveBeenLastCalledWith([1, 2]);
        expect(onChange).toHaveBeenCalledTimes(1);

        fireEvent.click(getByText("品牌甲"));
        expect(onBrandIdsChange).toHaveBeenLastCalledWith([2]);
        expect(brandList[0].brandId).toBe(1);
    });

    it("显示结果数并提供重置/关闭按钮", () => {
        const onBrandReset = vi.fn();
        const onClose = vi.fn();
        const { getByText } = render(<BrandFilter brandList={brandList} total={12} onBrandReset={onBrandReset} onClose={onClose} />);

        expect(getByText("显示 12 个结果")).toBeTruthy();
        fireEvent.click(getByText("重置"));
        fireEvent.click(getByText("显示 12 个结果"));
        expect(onBrandReset).toHaveBeenCalledOnce();
        expect(onClose).toHaveBeenCalledOnce();
    });
});

describe("海外版属性面板 AttrFilter", () => {
    const attrItem = {
        name: "颜色",
        values: [
            { value: "红", count: 2 },
            { value: "蓝", count: 1 }
        ]
    };

    it("标题/选项取原值，选中值可多选回传", () => {
        const onChange = vi.fn();
        const { container, getByText } = render(
            <AttrFilter attrItem={attrItem} selectedValues={["红"]} total={3} onChange={onChange} />
        );

        expect(container.querySelector(".brand-title")?.textContent).toBe("颜色");
        expect(container.querySelectorAll(".brand-item.active")).toHaveLength(1);
        fireEvent.click(getByText("蓝"));
        expect(onChange).toHaveBeenCalledWith("蓝");
    });

    it("重置/关闭走各自回调", () => {
        const onAttrReset = vi.fn();
        const onClose = vi.fn();
        const { getByText } = render(<AttrFilter attrItem={attrItem} total={3} onAttrReset={onAttrReset} onClose={onClose} />);

        expect(getByText("显示 3 个结果")).toBeTruthy();
        fireEvent.click(getByText("重置"));
        fireEvent.click(getByText("显示 3 个结果"));
        expect(onAttrReset).toHaveBeenCalledOnce();
        expect(onClose).toHaveBeenCalledOnce();
    });
});

describe("国内版排序筛选栏 FilterDomestic", () => {
    const tabList = [
        { label: "默认", value: "default" },
        { label: "销量", value: "sale" },
        { label: "价格", value: "price", order: "desc" }
    ];

    it("渲染排序项与筛选入口，价格降序高亮向下箭头", () => {
        const { container, getByText } = render(
            <FilterDomestic tabList={tabList} tabIndex="price" onChangeTab={vi.fn()} onShowDrawer={vi.fn()} />
        );

        expect(container.querySelectorAll(".item")).toHaveLength(4);
        expect(container.querySelector(".item.active")?.textContent).toContain("价格");
        expect(container.querySelector(".icon-arrowdown.search-components-search-result-filter-domestic-order")).not.toBeNull();
        expect(container.querySelector(".icon-up.search-components-search-result-filter-domestic-order")).toBeNull();
        expect(getByText("筛选")).toBeTruthy();
    });

    it("点击排序项回传原始项，点击筛选打开抽屉", () => {
        const onChangeTab = vi.fn();
        const onShowDrawer = vi.fn();
        const { getByText } = render(<FilterDomestic tabList={tabList} tabIndex="default" onChangeTab={onChangeTab} onShowDrawer={onShowDrawer} />);

        fireEvent.click(getByText("销量"));
        expect(onChangeTab).toHaveBeenCalledWith(tabList[1]);
        fireEvent.click(getByText("筛选"));
        expect(onShowDrawer).toHaveBeenCalledOnce();
    });
});

describe("海外版搜索头 HeaderOverseas", () => {
    const taroMock = Taro as unknown as {
        getCurrentPages: ReturnType<typeof vi.fn>;
        navigateBack: ReturnType<typeof vi.fn>;
        switchTab: ReturnType<typeof vi.fn>;
    };

    it("渲染关键词与以图搜图入口，点击输入框进入搜索页且不回退", () => {
        const onToSearch = vi.fn();
        const { container } = render(<HeaderOverseas keyword="手机" scrollLeft={0} shopId={7} onToSearch={onToSearch} />);

        expect(container.querySelector(".keyword-text")?.textContent).toBe("手机");
        const imageEntry = container.querySelector(".image-search-entry-stub");
        expect(imageEntry).not.toBeNull();
        expect(imageEntry?.getAttribute("data-color")).toBe("#1a1a1a");
        expect(imageEntry?.classList.contains("is-flush-right")).toBe(true);

        fireEvent.click(container.querySelector(".input")!);
        expect(onToSearch).toHaveBeenCalledOnce();
        expect(taroMock.navigateBack).not.toHaveBeenCalled();
    });

    it("无关键词展示占位文案；返回优先 navigateBack，无历史页时 switchTab 首页", () => {
        const onToSearch = vi.fn();
        const { container, rerender } = render(<HeaderOverseas keyword="" scrollLeft={0} onToSearch={onToSearch} />);

        expect(container.querySelector(".txt")?.textContent).toBe("请输入搜索内容");
        expect(container.querySelector(".keyword-text")).toBeNull();
        fireEvent.click(container.querySelector(".back-icon")!);
        expect(taroMock.navigateBack).toHaveBeenCalledOnce();
        expect(onToSearch).not.toHaveBeenCalled();

        taroMock.getCurrentPages.mockReturnValueOnce([{}]);
        rerender(<HeaderOverseas keyword="" scrollLeft={0} onToSearch={onToSearch} />);
        fireEvent.click(container.querySelector(".back-icon")!);
        expect(taroMock.switchTab).toHaveBeenCalledWith({ url: "/pages/index/index" });
    });
});
