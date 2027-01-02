import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CardDelivery, CardProgress, cardState } from "./CardDelivery";
import { useDigitalDecision, type DigitalAccess } from "@/pages/order/src/DigitalGift";
import type { OrderInfoResponseItem } from "@/types/user/order";
import request from "@/utils/request";

vi.mock("@tarojs/components", () => ({
    View: "div", Text: ({ children }: any) => <span>{children}</span>, Image: "img",
    Input: ({ maxlength, placeholder }: any) => <input maxLength={maxlength} placeholder={placeholder} />
}));
vi.mock("@nutui/icons-react-taro", () => ({ Checked: "i", Eye: "i", Gift: "i", Refresh: "i", ShieldCheck: "i" }));
vi.mock("@tarojs/taro", () => ({ useDidHide: () => {}, default: {
    showModal: async () => ({ confirm: true }), showToast: vi.fn(), getStorageSync: () => ""
} }));
vi.mock("@/utils/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/utils/request", () => ({ default: vi.fn(), baseUrl: "https://shop.example" }));
vi.mock("@/components/tig/tig-qrcode/TigQrcode", () => ({ default: ({value}: any) => <output>{value}</output> }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const access: DigitalAccess = { rootId: 140, mode: "sealed", ready: true, paid: true };
const refresh = vi.fn();
const order = {
    orderId: 140, orderStatus: 2, addTime: "2027-01-02 15:03:23", payTime: "2027-01-02 15:03:23",
    shippingTime: "2027-01-02 15:17:20", items: [{ itemId: 151, quantity: 1, eCard: [{ cardNumber: "DEMO-NUMBER", cardPwd: "DEMO-SECRET" }] }]
} as unknown as OrderInfoResponseItem;

function Example({ value }: { value: DigitalAccess }) {
    const data = { ...order, digitalAccess: value };
    const decision = useDigitalDecision({ access: value, orderId: 140, refresh });
    return <CardDelivery order={data} state={cardState(data, decision.link)} decision={decision} refresh={refresh} />;
}

it("未拆封时不展示内容，确认查看后刷新订单", async () => {
    vi.mocked(request).mockResolvedValue({ opened: true });
    render(<Example value={access} />);
    expect(screen.queryByText("DEMO-SECRET")).toBeNull();
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("查看卡密"));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({orderId: 140, share: false}) }));
});

it("赠送先填写祝福，确认后仅显示赠礼链接", async () => {
    vi.mocked(request).mockResolvedValue({ token: "mockgift" });
    render(<Example value={access} />);
    fireEvent.click(screen.getByText("赠送好友"));
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("生成赠礼链接"));
    await screen.findByText("复制赠礼链接");
    expect(screen.queryByText("查看卡密")).toBeNull();
    expect(screen.queryByText("DEMO-SECRET")).toBeNull();
});

it("已领取的券码默认遮挡，显示和隐藏独立于拆封操作", () => {
    render(<Example value={{ ...access, mode: "opened" }} />);
    expect(screen.queryByText("DEMO-SECRET")).toBeNull();
    fireEvent.click(screen.getByText("查看券码"));
    expect(screen.getByText("DEMO-SECRET")).toBeTruthy();
    fireEvent.click(screen.getByText("隐藏券码"));
    expect(screen.queryByText("DEMO-SECRET")).toBeNull();
    expect(request).not.toHaveBeenCalled();
});

it("进度使用真实发放时间，不推断领取时间", () => {
    render(<CardProgress order={order} state="sealed" />);
    expect(screen.getByText("01-02 15:17:20")).toBeTruthy();
    expect(screen.queryByText("卡密已领取")).toBeNull();
    expect(cardState({ ...order, digitalAccess: { ...access, ready: false } }, "")).toBe("waiting");
    expect(cardState({ ...order, digitalAccess: { ...access, mode: "gift", giftStatus: 2 } }, "stale")).toBe("claimed");
});
