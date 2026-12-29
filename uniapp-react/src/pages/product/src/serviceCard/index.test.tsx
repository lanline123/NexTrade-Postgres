import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ServiceCard from "./index";

vi.mock("@/utils/i18n", () => ({ t: String }));
vi.mock("@tarojs/components", () => ({
    View: "div",
    Text: "span",
    ScrollView: ({ children }: { children: ReactNode }) => <section>{children}</section>
}));
vi.mock("@nutui/nutui-react-taro", () => ({
    Popup: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
        visible ? <div role="dialog">{children}</div> : null
}));
afterEach(cleanup);

it.each([true, false])("服务入口打开商品服务说明，保留无简介的条目并支持关闭（compact=%s）", (compact) => {
    render(<ServiceCard compact={compact} serviceList={[
        { productServiceId: 1, productServiceName: "售全球", productServiceDesc: "支持海外收货", icoImg: "" },
        { productServiceId: 2, productServiceName: "售后支持", icoImg: "" },
        { productServiceId: 3, productServiceName: "资料下载", productServiceDesc: "  ", icoImg: "" }
    ]} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByText("售全球"));
    const sheet = within(screen.getByRole("dialog"));
    expect(sheet.getByText("服务说明")).toBeTruthy();
    expect(sheet.getByText("支持海外收货")).toBeTruthy();
    expect(sheet.getByText("售后支持")).toBeTruthy();
    expect(sheet.getByText("资料下载")).toBeTruthy();
    fireEvent.click(sheet.getByLabelText("关闭"));
    expect(screen.queryByRole("dialog")).toBeNull();
});
