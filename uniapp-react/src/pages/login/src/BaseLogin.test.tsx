import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Taro from "@tarojs/taro";

import { csrfCreate, userSignin } from "@/api/login/login";
import BaseLogin from "./BaseLogin";

const { loginFlags, setToken } = vi.hoisted(() => ({
    loginFlags: { openWechatOauth: 0, googleLoginOn: 0, facebookLoginOn: 0, twitterLoginOn: 0 },
    setToken: vi.fn()
}));

vi.mock("@tarojs/components", () => ({
    View: ({ children, ...props }: { children?: ReactNode }) => <div {...props}>{children}</div>,
    Text: ({ children, ...props }: { children?: ReactNode }) => <span {...props}>{children}</span>,
    Button: ({ children, hoverClass: _hoverClass, ...props }: { children?: ReactNode; hoverClass?: string }) => <button {...props}>{children}</button>,
    Image: () => null,
    Input: ({ value, placeholder, password, onInput }: any) => (
        <input value={value} placeholder={placeholder} type={password ? "password" : "text"} onChange={(event) => onInput({ detail: { value: event.target.value } })} />
    )
}));
vi.mock("@nutui/nutui-react-taro", () => ({
    Popup: ({ visible, children }: { visible: boolean; children: ReactNode }) => visible ? children : null,
    Divider: () => null
}));
vi.mock("@/utils", () => ({ isOverseas: () => true, isWeixinBrowser: () => false, staticResource: vi.fn(), redirect: vi.fn(), getTabbarPages: () => ["/pages/index/index", "/pages/cart/index"] }));
vi.mock("@/utils/i18n", () => ({
    t: (value: string, params?: Record<string, string>) => value.replace(/\{(\w+)\}/g, (match, name) => params?.[name] ?? match)
}));
vi.mock("@/store/config", () => ({
    useConfigStore: () => ({ isOpenMobileAreaCode: 1, openEmailRegister: 1, shopRegClosed: 0, ...loginFlags })
}));
vi.mock("@/store/theme", () => ({ useThemeStore: (selector: (state: any) => unknown) => selector({ themeStyle: { "--general": "#007e87" } }) }));
vi.mock("@/store/i18n", () => ({ useI18nStore: (selector: (state: any) => unknown) => selector({ langCode: "zh" }) }));
vi.mock("@/store/user", () => ({ useUserStore: { getState: () => ({ setToken, getUserInfo: vi.fn() }) } }));
vi.mock("@/store/cart", () => ({ useCartStore: { getState: () => ({ fetchCartCount: vi.fn() }) } }));
vi.mock("@/api/login/login", () => ({ csrfCreate: vi.fn(), userSignin: vi.fn(), sendMobileCode: vi.fn() }));
vi.mock("@/components/tig/tig-layout/TigLayout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/tig/tig-navbar/TigNavbar", () => ({ default: () => null }));
vi.mock("@/components/tig/tig-mobile-areacode/TigMobileAreacode", () => ({ default: () => null }));
vi.mock("@/components/tig/tig-button/TigButton", () => ({
    default: ({ children, disabled, loading, onClick }: any) => <button disabled={disabled || loading} onClick={onClick}>{children}</button>
}));
vi.mock("@/components/verifition/Verify", async () => {
    const { forwardRef, useImperativeHandle, useState } = await import("react");
    return {
        default: forwardRef(function Captcha({ onOkCallback }: any, ref) {
            const [visible, setVisible] = useState(false);
            useImperativeHandle(ref, () => ({ show: () => setVisible(true) }));
            return visible ? <button onClick={() => onOkCallback({ verifyToken: "fresh-captcha" })}>完成滑块验证</button> : null;
        })
    };
});

function renderLogin(loginType: "mobile" | "password") {
    return render(<BaseLogin loginType={loginType} onLoginTypeChange={vi.fn()} csrfToken="" onCsrfTokenChange={vi.fn()} />);
}

beforeEach(() => {
    vi.resetAllMocks();
    Object.assign(loginFlags, { openMobileLogin: 1, openUsernameLogin: 1, openEmailLogin: 1, openWechatOauth: 0, googleLoginOn: 0, facebookLoginOn: 0, twitterLoginOn: 0 });
    Taro.removeStorageSync("URL");
    vi.mocked(csrfCreate).mockResolvedValue("fresh-csrf");
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
});

describe("登录页", () => {
    it("拒绝协议不会提交，同意后立即提交账号密码", async () => {
        vi.mocked(userSignin).mockRejectedValue({ code: 400, message: "密码错误" });
        const { container } = renderLogin("password");
        fireEvent.change(screen.getByPlaceholderText("用户名/手机/邮箱"), { target: { value: " alice " } });
        fireEvent.change(screen.getByPlaceholderText("请输入密码"), { target: { value: "test-password" } });
        const loginButton = screen.getByRole("button", { name: "登录" });
        fireEvent.click(loginButton);
        fireEvent.click(screen.getByText("不同意", { exact: true }));
        expect(userSignin).not.toHaveBeenCalled();
        fireEvent.click(loginButton);
        fireEvent.click(screen.getByText("同意", { exact: true }));
        await waitFor(() => expect(userSignin).toHaveBeenCalledWith(
            expect.objectContaining({ username: "alice", password: "test-password", verifyToken: "" }),
            { "X-CSRF-Token": "fresh-csrf" }
        ));
        const checkbox = container.querySelector<HTMLElement>(".u-checkbox__icon-wrap--checked");
        expect(checkbox?.style.backgroundColor).toBe("rgb(0, 126, 135)");
        expect(checkbox?.style.borderColor).toBe("rgb(0, 126, 135)");
    });

    it("账号密码填写完整前禁用登录，不触发协议弹窗", () => {
        renderLogin("password");
        const button = screen.getByRole<HTMLButtonElement>("button", { name: "登录" });
        expect(button.disabled).toBe(true);
        fireEvent.click(button);
        fireEvent.change(screen.getByPlaceholderText("用户名/手机/邮箱"), { target: { value: "alice" } });
        expect(button.disabled).toBe(true);
        fireEvent.click(button);
        expect(screen.queryByText("温馨提示")).toBeNull();
        fireEvent.change(screen.getByPlaceholderText("请输入密码"), { target: { value: "test-password" } });
        expect(button.disabled).toBe(false);
        fireEvent.change(screen.getByPlaceholderText("用户名/手机/邮箱"), { target: { value: " " } });
        expect(button.disabled).toBe(true);
        expect(userSignin).not.toHaveBeenCalled();
    });

    it("验证码登录缺少发码令牌时保持禁用", () => {
        renderLogin("mobile");
        fireEvent.change(screen.getByPlaceholderText("请输入手机号"), { target: { value: "13800000000" } });
        fireEvent.change(screen.getByPlaceholderText("手机短信验证码"), { target: { value: "123456" } });
        const button = screen.getByRole<HTMLButtonElement>("button", { name: "登录" });
        expect(button.disabled).toBe(true);
        fireEvent.click(button);
        expect(screen.queryByText("温馨提示")).toBeNull();
        expect(userSignin).not.toHaveBeenCalled();
    });

    it("登录成功后保留原页面查询参数并跳转", async () => {
        vi.mocked(userSignin).mockResolvedValue({ token: "test-token" });
        const jump = vi.spyOn(Taro, "redirectTo").mockResolvedValue({ errMsg: "redirectTo:ok" });
        Taro.setStorageSync("URL", "/mobile/pages/user/order/info?id=42&mode=detail");
        renderLogin("password");
        fireEvent.change(screen.getByPlaceholderText("用户名/手机/邮箱"), { target: { value: "alice" } });
        fireEvent.change(screen.getByPlaceholderText("请输入密码"), { target: { value: "test-password" } });
        fireEvent.click(screen.getByText("我已阅读并同意"));
        fireEvent.click(screen.getByRole("button", { name: "登录" }));
        await waitFor(() => expect(jump).toHaveBeenCalledWith({ url: "/pages/user/order/info?id=42&mode=detail" }));
        expect(setToken).toHaveBeenCalledWith("test-token");
        expect(Taro.getStorageSync("URL")).toBe("");
    });

    it("H5 按后台设置显示启用的第三方登录入口", () => {
        vi.stubEnv("TARO_ENV", "h5");
        Object.assign(loginFlags, { openWechatOauth: 1, googleLoginOn: 1, twitterLoginOn: 1 });
        renderLogin("password");
        expect(screen.getByRole("button", { name: "微信登录" })).toBeTruthy();
        // 第三方入口改为统一的圆形品牌图标，平台名只展示品牌本身；无障碍名称保留“登录”。
        expect(screen.getByText("微信")).toBeTruthy();
        expect(screen.getByText("Google")).toBeTruthy();
        expect(screen.getByText("Twitter/X")).toBeTruthy();
        expect(screen.queryByText("Facebook")).toBeNull();
        expect(screen.getByRole("button", { name: "Google登录" })).toBeTruthy();
        fireEvent.click(screen.getByText("Google"));
        expect(screen.getByText("温馨提示")).toBeTruthy();
    });

    it("协议弹窗同意后继续原来的发码操作", async () => {
        renderLogin("mobile");
        fireEvent.change(screen.getByPlaceholderText("请输入手机号"), { target: { value: "13800000000" } });
        fireEvent.click(await screen.findByText("获取验证码"));
        expect(screen.queryByRole("button", { name: "完成滑块验证" })).toBeNull();
        fireEvent.click(screen.getByText("同意", { exact: true }));
        expect(await screen.findByRole("button", { name: "完成滑块验证" })).toBeTruthy();
        expect(screen.queryByText("同意", { exact: true })).toBeNull();
    });

    it("邮箱单独登录时隐藏短信登录", () => {
        Object.assign(loginFlags, { openMobileLogin: 0, openUsernameLogin: 0 });
        renderLogin("password");
        expect(screen.getByPlaceholderText("邮箱")).toBeTruthy();
        expect(screen.queryByText("验证码登录")).toBeNull();
    });

    it("普通登录均关闭时不显示密码表单", () => {
        Object.assign(loginFlags, { openMobileLogin: 0, openUsernameLogin: 0, openEmailLogin: 0 });
        renderLogin("password");
        expect(screen.queryByPlaceholderText("请输入密码")).toBeNull();
        expect(screen.getByText("账号登录已关闭，请使用其他登录方式")).toBeTruthy();
    });

    it("滑块验证通过后用新令牌重试原登录请求", async () => {
        vi.mocked(userSignin).mockRejectedValueOnce({ code: 1002 }).mockRejectedValueOnce({ code: 400, message: "密码错误" });
        renderLogin("password");
        fireEvent.change(screen.getByPlaceholderText("用户名/手机/邮箱"), { target: { value: "alice" } });
        fireEvent.change(screen.getByPlaceholderText("请输入密码"), { target: { value: "test-password" } });
        fireEvent.click(screen.getByText("我已阅读并同意"));
        fireEvent.click(screen.getByRole("button", { name: "登录" }));
        fireEvent.click(await screen.findByRole("button", { name: "完成滑块验证" }));
        await waitFor(() => expect(userSignin).toHaveBeenNthCalledWith(
            2, expect.objectContaining({ verifyToken: "fresh-captcha" }), { "X-CSRF-Token": "fresh-csrf" }
        ));
    });
});
