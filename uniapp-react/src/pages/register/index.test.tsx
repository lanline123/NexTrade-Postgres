import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { userRegist } from "@/api/user/regist";
import Register from "./index";

const flags = vi.hoisted(() => ({ shopRegClosed: 0, openMobileRegister: 0, openEmailRegister: 0, openUsernameRegister: 1 }));
vi.mock("@/store/config", () => ({ useConfigStore: () => flags }));
vi.mock("@/api/user/regist", () => ({ userRegist: vi.fn() }));
vi.mock("@/api/login/login", () => ({ sendMobileCode: vi.fn(), sendEmailCode: vi.fn() }));
vi.mock("@/utils", () => ({ redirect: vi.fn() }));
vi.mock("@/utils/i18n", () => ({ t: (s: string) => s }));
vi.mock("@/utils/pageMixin", () => ({ usePageGuards: vi.fn() }));
vi.mock("@/utils/inlineRpxH5", () => ({ convertInlineRpx: () => "" }));
vi.mock("@tarojs/taro", () => ({
    useDidShow: vi.fn(),
    default: { showToast: vi.fn(), getStorageSync: vi.fn(), removeStorageSync: vi.fn(), redirectTo: vi.fn() }
}));
vi.mock("@tarojs/components", () => ({
    View: ({ children, onClick }: any) => <div onClick={onClick}>{children}</div>,
    Text: ({ children, onClick }: any) => <span onClick={onClick}>{children}</span>,
    Input: ({ value, placeholder, onInput }: any) => (
        <input value={value} placeholder={placeholder} onChange={e => onInput({ detail: { value: e.target.value } })} />
    )
}));
vi.mock("@/components/tig/tig-layout/TigLayout", () => ({ default: ({ children }: any) => <>{children}</> }));
vi.mock("@/components/tig/tig-mobile-areacode/TigMobileAreacode", () => ({ default: () => null }));
vi.mock("@/components/verificationCode/VerificationCode", () => ({ default: () => <span>发码</span> }));
vi.mock("@/pages/cart/src/Checkbox", () => ({ default: () => null }));
vi.mock("@/components/tig/tig-button/TigButton", () => ({
    default: ({ children, onClick, disabled }: any) => <button disabled={disabled} onClick={onClick}>{children}</button>
}));

beforeEach(() => {
    vi.clearAllMocks();
    flags.shopRegClosed = 0;
    flags.openUsernameRegister = 1;
});
afterEach(cleanup);

it("仅用户名注册无需验证码，校验格式和协议，不提交联系方式", () => {
    render(<Register />);
    expect(screen.queryByText("发码")).toBeNull();
    const name = screen.getByPlaceholderText(/用户名/);
    const submit = screen.getByRole("button");
    fireEvent.change(name, { target: { value: "12345678901" } });
    fireEvent.change(screen.getByPlaceholderText("请输入密码"), { target: { value: "Demo_123" } });
    fireEvent.click(submit);
    expect(userRegist).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("我已阅读并同意"));
    fireEvent.click(submit);
    expect(userRegist).not.toHaveBeenCalled();
    fireEvent.change(name, { target: { value: "Jane_42" } });
    fireEvent.click(submit);
    expect(userRegist).toHaveBeenCalledWith({ registType: "username", username: "Jane_42", password: "Demo_123" });
});

it.each([[1, 1], [0, 0]])("总开关关闭或无注册渠道时隐藏表单", (closed, enabled) => {
    flags.shopRegClosed = closed;
    flags.openUsernameRegister = enabled;
    render(<Register />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("系统已关闭注册")).toBeTruthy();
});
