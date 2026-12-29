import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ProductConsultPage from "./consult";

const mocks = vi.hoisted(() => ({ token: "", login: vi.fn(), publish: vi.fn(), notify: vi.fn() }));
vi.mock("@tarojs/taro", () => ({
    useRouter: () => ({ params: { id: "9" } }),
    default: { getStorageSync: () => "", pageScrollTo: vi.fn(), showToast: vi.fn(), eventCenter: { trigger: mocks.notify } }
}));
vi.mock("@tarojs/components", () => ({
    View: "div", Text: "span", Image: "img",
    Textarea: ({ onInput }: any) => <textarea onInput={e => onInput({ detail: { value: e.currentTarget.value } })} />
}));
vi.mock("@/components/tig/tig-popup/TigPopup", () => ({ default: ({ visible, children }: any) => visible ? children : null }));
vi.mock("@/components/tig/tig-layout/TigLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("@/components/tig/tig-fixed-placeholder/FixedPlaceholder", () => ({ default: ({ children }: any) => children }));
vi.mock("@/utils/i18n", () => ({ t: String }));
vi.mock("@/utils/format", () => ({ productImage: () => "" }));
vi.mock("@/store/user", () => ({ useUserStore: { getState: () => mocks } }));
vi.mock("@/utils/handleLogin", () => ({ handleLogin: mocks.login }));
vi.mock("@/api/product/product", () => ({
    getProductDetail: async () => ({}),
    publishProductQuestion: mocks.publish,
    getProductConsultationList: async ({ questionId }: any) => questionId === 42
        ? { total: 2, records: [{ id: 44, content: "可以" }, { id: 43, content: "支持蓝牙" }] }
        : { total: 1, records: [{ id: 42, content: "能连接手机吗", answerCount: 2, latestAnswer: "可以" }] }
}));
afterEach(() => { cleanup(); mocks.token = ""; vi.clearAllMocks(); });

it("游客能读问题及全部回答，仅在尝试发布时引导登录", async () => {
    render(<ProductConsultPage />);
    await screen.findByText("能连接手机吗");
    fireEvent.click(screen.getByText("查看全部2个回答 ›"));
    await screen.findByText("支持蓝牙");
    expect(mocks.login).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("去提问"));
    fireEvent.click(screen.getByText("写回答"));
    expect(mocks.login).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(mocks.publish).not.toHaveBeenCalled();
});

it.each([["写回答", 42], ["去提问", undefined]] as const)("登录后可以%s", async (label, questionId) => {
    mocks.token = "member";
    render(<ProductConsultPage />);
    await screen.findByText("能连接手机吗");
    fireEvent.click(screen.getByText(label));
    fireEvent.click(screen.getByText("发布"));
    expect(mocks.publish).not.toHaveBeenCalled();
    fireEvent.input(screen.getByRole("textbox"), { target: { value: " 内容 " } });
    fireEvent.click(screen.getByText("发布"));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith("productQAChanged", 9));
    expect(mocks.publish).toHaveBeenCalledWith({ productId: 9, questionId, content: "内容" });
});
