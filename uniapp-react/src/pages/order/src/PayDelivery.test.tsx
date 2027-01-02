import React from "react";
import { cleanup, fireEvent, render, screen, act } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PayDelivery from "./PayDelivery";
import request from "@/utils/request";
import Taro from "@tarojs/taro";

vi.mock("@tarojs/components", () => ({ View: "div", Text: ({ children }: any) => <span>{children}</span> }));
vi.mock("@tarojs/taro", () => ({ useDidHide: () => {}, default: { showModal: async () => ({ confirm: true }), setClipboardData: vi.fn(), getStorageSync: () => "", showToast: vi.fn() } }));
vi.mock("@/utils", () => ({ copy: vi.fn() }));
vi.mock("@/utils/request", () => ({ default: vi.fn() }));
vi.mock("@/utils/guest", () => ({ guestGrant: () => "guest-token" }));
vi.mock("@/utils/i18n", () => ({ t: (key: string, args?: string[]) => key.replace("{0}", String(args?.[0])) }));
vi.mock("@/components/upstream/UpstreamDelivery", () => ({ default: () => null }));
vi.mock("@nutui/icons-react-taro", () => ({ Checked: "i", Eye: "i", Gift: "i", Refresh: "i", ShieldCheck: "i" }));
vi.mock("@/components/tig/tig-qrcode/TigQrcode", () => ({ default: () => null }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const detail = { orderStatus: 1, payStatus: 2, items: [{ itemId: 1, quantity: 2, productType: 3, productName: "测试卡",
    eCard: [{ cardNumber: "NO1", cardPwd: "PASS1" }, { linkUrl: "https://example.test/card" }] }] };

it("游客确认自用后刷新并展示整单卡密和链接，可单独复制", async () => {
    vi.mocked(request).mockResolvedValueOnce({ ...detail, digitalAccess: { paid: true, mode: "sealed", ready: true } })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({ ...detail, digitalAccess: { paid: true, mode: "opened" } });
    render(<PayDelivery orderId={140} />);
    const button = await screen.findByText("查看卡密");
    expect(screen.queryByText("PASS1")).toBeNull();
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ url: "guest/user/order/detail", header: { Authorization: "Guest guest-token" } }));
    fireEvent.click(button);
    await screen.findByText("第2张");
    expect(request).toHaveBeenCalledWith(expect.objectContaining({
        url: "order/gift/decision", header: { Authorization: "Guest guest-token" }
    }));
    expect(screen.queryByText("PASS1")).toBeNull();
    fireEvent.click(screen.getByText("查看券码"));
    screen.getByText("NO1");
    screen.getByText("PASS1");
    fireEvent.click(screen.getAllByText("复制")[1]);
    expect(Taro.setClipboardData).toHaveBeenCalledWith({ data: "PASS1" });
    fireEvent.click(screen.getByText("第2张"));
    expect(screen.queryByText("PASS1")).toBeNull();
    expect(screen.queryByText("https://example.test/card")).toBeNull();
    fireEvent.click(screen.getByText("查看券码"));
    screen.getByText("https://example.test/card");
    fireEvent.click(screen.getByText("复制本张"));
    expect(Taro.setClipboardData).toHaveBeenLastCalledWith({ data: "https://example.test/card" });
    fireEvent.click(screen.getByText("第1张"));
    expect(screen.queryByText("PASS1")).toBeNull();
});

it("未发放时仅允许刷新，不显示卡密或赠送入口", async () => {
    vi.mocked(request).mockResolvedValueOnce({ ...detail, digitalAccess: { paid: true, mode: "sealed", ready: false } });
    render(<PayDelivery orderId={140} />);
    await screen.findByText("刷新发放状态");
    expect(screen.queryByText("赠送好友")).toBeNull();
    expect(screen.queryByText("查看卡密")).toBeNull();
    expect(screen.queryByText("PASS1")).toBeNull();
});

it.each([{ payStatus: 0 }, { orderStatus: 3 }, { items: [{ productType: 1 }] }, { digitalAccess: { mode: "gift", paid: true } }])(
    "未支付、已取消、实物和赠礼不展示卡密 %j", async override => {
        vi.mocked(request).mockResolvedValueOnce({ ...detail, ...override });
        await act(async () => { render(<PayDelivery orderId={140} />); });
        expect(screen.queryByText("PASS1")).toBeNull();
        expect(screen.queryByText("复制")).toBeNull();
    }
);
