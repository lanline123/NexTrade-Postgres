import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import ToLogin from "./ToLogin";

const actions = vi.hoisted(() => ({ handleLogin: vi.fn(), switchTab: vi.fn() }));
vi.mock("@tarojs/components", () => ({ View: "div", Text: "span", Image: "img" }));
vi.mock("@tarojs/taro", () => ({ default: { switchTab: actions.switchTab } }));
vi.mock("@/utils", () => ({ staticResource: (path: string) => path }));
vi.mock("@/utils/handleLogin", () => ({ handleLogin: actions.handleLogin }));
vi.mock("@/utils/i18n", () => ({ t: (text: string) => text }));
afterEach(cleanup);

it("lets guests browse products independently of signing in", () => {
    const { getByText } = render(<ToLogin />);
    fireEvent.click(getByText("选购商品"));
    expect(actions.switchTab).toHaveBeenCalledWith({ url: "/pages/index/index" });
    expect(actions.handleLogin).not.toHaveBeenCalled();
    fireEvent.click(getByText("去登录"));
    expect(actions.handleLogin).toHaveBeenCalledOnce();
});
