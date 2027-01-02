import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GiftLanding } from "./GiftLanding";
import type { GiftClaimPreviewVO } from "@/api/order/gift";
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
vi.mock("@/components/tig/tig-image/TigImage", () => ({ default: () => null }));
vi.mock("@/components/tig/tig-popup/TigPopup", () => ({ default: ({ visible, children }: any) => visible ? children : null }));
vi.mock("@/utils/i18n", () => ({ t: (key: string) => key }));
vi.mock("@nutui/icons-react-taro", () => ({ Ask: "i", Clock: "i", Eye: "i", Gift: "i", ShieldCheck: "i", ArrowRight: "i" }));

const preview: GiftClaimPreviewVO = { digital: true, giftStatus: 1, giftStatusName: "待领取", giftMessage: "祝你开心",
    buyerNameMasked: "1**", expired: false, canClaim: true, items: [], units: [] };
const props = { preview, token: "fake", loggedIn: false, onLogin: vi.fn(), onReceived: vi.fn() };
const receipt = [{ productName: "测试卡", files: [], eCard: [{ cardNumber: "DEMO-1234", cardPwd: "DEMO-PASS" }] }];

it("首屏不领取，登录入口不提交，游客主动填表领取后才可查看", async () => {
    vi.mocked(request).mockResolvedValueOnce(receipt);
    render(<GiftLanding {...props} />);
    screen.getByText("祝你开心");
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByText("登录后领取"));
    expect(props.onLogin).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText("以游客身份领取"));
    fireEvent.click(screen.getByText("确认领取"));
    expect(request).not.toHaveBeenCalled();
    fireEvent.change(screen.getByPlaceholderText("请输入你的手机号或邮箱"), { target: { value: "gift@example.test" } });
    fireEvent.change(screen.getByPlaceholderText("请设置 6 至 64 位密码"), { target: { value: "sample" } });
    fireEvent.click(screen.getByText("确认领取"));
    await screen.findByText("礼物已收到");
    expect(screen.queryByText("DEMO-PASS")).toBeNull();
    fireEvent.click(screen.getByText("查看"));
    screen.getByText("DEMO-PASS");
    fireEvent.click(screen.getByText("隐藏"));
    expect(screen.queryByText("DEMO-PASS")).toBeNull();
    expect(props.onReceived).toHaveBeenCalledOnce();
});
it("会员确认后领取，不提交游客凭据", async () => {
    vi.mocked(request).mockResolvedValueOnce(receipt);
    render(<GiftLanding {...props} loggedIn />);
    fireEvent.click(screen.getByText("领取礼物"));
    await waitFor(() => expect(request).toHaveBeenCalledWith(expect.objectContaining({
        url: "order/gift/receipt", data: expect.objectContaining({ guest: undefined, token: "fake" })
    })));
});
it("已领取的游客使用原密码提取", () => {
    render(<GiftLanding {...props} preview={{...preview, canClaim: false, giftStatus: 2}} />);
    fireEvent.click(screen.getByText("使用游客信息提取"));
    screen.getByPlaceholderText("请输入领取时设置的密码");
    expect(request).not.toHaveBeenCalled();
});
it.each([{expired:true}, {giftStatus:0}, {canClaim:false}])("不可领取时不显示操作 %j", override => {
    render(<GiftLanding {...props} preview={{...preview,...override}} />);
    expect(screen.queryByText("登录后领取")).toBeNull();
    expect(screen.queryByText("以游客身份领取")).toBeNull();
    expect(request).not.toHaveBeenCalled();
});
