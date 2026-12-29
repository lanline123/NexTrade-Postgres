import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DigitalPanel, DigitalReceipt, type DigitalAccess } from "./DigitalGift";
import request from "@/utils/request";

vi.mock("@tarojs/components", () => ({
    View: "div", Text: ({ children }: any) => <span>{children}</span>, Image: "img", RichText: "article",
    Input: ({ onInput, placeholder, value }: any) => <input placeholder={placeholder} value={value}
        onChange={e => onInput({ detail: { value: e.target.value } })} />
}));
vi.mock("@tarojs/taro", () => ({ useDidHide: () => {}, default: {
    showModal: async () => ({ confirm: true }), showToast: vi.fn(), getStorageSync: () => ""
} }));
vi.mock("@/utils/request", () => ({ default: vi.fn(), baseUrl: "https://shop.example" }));
vi.mock("@/components/tig/tig-qrcode/TigQrcode", () => ({ default: ({value}: any) => <output>{value}</output> }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const sealed: DigitalAccess = { rootId: 1, paid: true, ready: true, mode: "sealed" };

it("看订单不自动拆封，点确认后才提交查看", async () => {
    const refresh = vi.fn();
    vi.mocked(request).mockResolvedValue({ opened: true });
    render(<DigitalPanel orderId={1} access={sealed} refresh={refresh} grant="grant" />);
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("自己查看"));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(request).toHaveBeenCalledWith(expect.objectContaining({
        header: { Authorization: "Guest grant" }, data: expect.objectContaining({ share: false, orderId: 1 })
    }));
});

it("转赠后关闭查看入口，复制和二维码使用同一个链接", async () => {
    vi.mocked(request).mockResolvedValue({ token: "once" });
    render(<DigitalPanel orderId={1} access={sealed} refresh={vi.fn()} />);
    fireEvent.click(screen.getByText("送给好友"));
    await screen.findByText("复制专属链接");
    expect(screen.queryByText("自己查看")).toBeNull();
    expect(screen.getAllByText(/giftClaim\?token=once/)).toHaveLength(2);
});

it("已查看、已领取和未付款订单均不能再生成链接", () => {
    for (const access of [{ ...sealed, mode: "opened" }, { ...sealed, mode: "gift", giftStatus: 2 }, { ...sealed, paid: false }]) {
        render(<DigitalPanel access={access as DigitalAccess} orderId={1} refresh={vi.fn()} />);
        expect(screen.queryByText(/生成链接|送给好友|自己查看/)).toBeNull();
        cleanup();
    }
});

it("游客主动填写后提取，登录用户无需填密码", async () => {
    vi.mocked(request).mockResolvedValue([{ productName: "会员卡", files: [], eCard: [{ cardNumber: "TEST", cardPwd: "demo" }] }]);
    render(<DigitalReceipt token="gift" claimed={false} loggedIn={false} />);
    fireEvent.click(screen.getByText("游客确认领取"));
    expect(request).not.toHaveBeenCalled();
    fireEvent.change(screen.getByPlaceholderText("请输入你的手机号或邮箱"), { target: { value: "gift@example.com" } });
    fireEvent.change(screen.getByPlaceholderText("请设置 6 至 64 位密码"), { target: { value: "secret" } });
    fireEvent.click(screen.getByText("游客确认领取"));
    await screen.findByText(/TEST/);
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
        token: "gift", guest: { contact: "gift@example.com", password: "secret" }
    }) }));
    cleanup();
    render(<DigitalReceipt orderId={1} claimed loggedIn />);
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByText("提取礼物"));
    await screen.findByText(/TEST/);
});
