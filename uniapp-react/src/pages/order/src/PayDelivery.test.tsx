import React from "react";
import { cleanup, fireEvent, render, screen, act } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PayDelivery from "./PayDelivery";
import request from "@/utils/request";
import { copy } from "@/utils";

vi.mock("@tarojs/components", () => ({ View: "div", Text: ({ children }: any) => <span>{children}</span> }));
vi.mock("@tarojs/taro", () => ({ default: { getStorageSync: () => "", showToast: vi.fn() } }));
vi.mock("@/utils", () => ({ copy: vi.fn() }));
vi.mock("@/utils/request", () => ({ default: vi.fn() }));
vi.mock("@/utils/guest", () => ({ guestGrant: () => "guest-token" }));
vi.mock("@/utils/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/components/upstream/UpstreamDelivery", () => ({ default: () => null }));
vi.mock("./DigitalGift", () => ({ DigitalPanel: ({ access, refresh }: any) => <button onClick={refresh}>{access.mode}</button> }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const detail = { orderStatus: 1, payStatus: 2, items: [{ itemId: 1, productType: 3, productName: "测试卡",
    eCard: [{ cardNumber: "NO1", cardPwd: "PASS1" }, { linkUrl: "https://example.test/card" }] }] };

it("游客确认自用后刷新并展示整单卡密和链接，可单独复制", async () => {
    vi.mocked(request).mockResolvedValueOnce({ ...detail, digitalAccess: { paid: true, mode: "sealed" } })
        .mockResolvedValueOnce({ ...detail, digitalAccess: { paid: true, mode: "opened" } });
    render(<PayDelivery orderId={140} />);
    const button = await screen.findByText("sealed");
    expect(screen.queryByText("PASS1")).toBeNull();
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ url: "guest/user/order/detail", header: { Authorization: "Guest guest-token" } }));
    fireEvent.click(button);
    await screen.findByText("NO1");
    screen.getByText("PASS1");
    screen.getByText("https://example.test/card");
    fireEvent.click(screen.getAllByText("复制")[1]);
    expect(copy).toHaveBeenCalledWith("PASS1", expect.any(Function));
});

it.each([{ payStatus: 0 }, { orderStatus: 3 }, { items: [{ productType: 1 }] }, { digitalAccess: { mode: "gift", paid: true } }])(
    "未支付、已取消、实物和赠礼不展示卡密 %j", async override => {
        vi.mocked(request).mockResolvedValueOnce({ ...detail, ...override });
        await act(async () => { render(<PayDelivery orderId={140} />); });
        expect(screen.queryByText("PASS1")).toBeNull();
        expect(screen.queryByText("复制")).toBeNull();
    }
);
