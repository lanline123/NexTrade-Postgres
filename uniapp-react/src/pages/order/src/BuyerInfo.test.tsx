import React, { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import BuyerInfo from "./BuyerInfo";

vi.mock("@tarojs/components", () => ({
    View: "div", Text: "span", Image: "img",
    Input: ({ onInput, password, value, onFocus, onBlur, "aria-label": label }: any) => (
        <input aria-label={label} value={value} type={password ? "password" : "text"}
            onFocus={onFocus} onBlur={onBlur} onChange={e => onInput({ detail: { value: e.target.value } })} />
    )
}));

function Example({ gift = false }) {
    const [contact, setContact] = useState("");
    const [password, setPassword] = useState("");
    return <BuyerInfo {...{ contact, setContact, password, setPassword, gift }} />;
}

afterEach(cleanup);

it("联系方式失焦后提示格式，修正后消除提示，清空时保留密码", () => {
    render(<Example />);
    const contact = screen.getByLabelText("联系方式");
    const password = screen.getByLabelText("查询密码") as HTMLInputElement;
    fireEvent.focus(contact);
    fireEvent.change(contact, { target: { value: "chen@" } });
    expect(screen.queryByText("请输入有效的手机号或邮箱")).toBeNull();
    fireEvent.blur(contact);
    expect(screen.getByText("请输入有效的手机号或邮箱")).toBeTruthy();
    fireEvent.change(contact, { target: { value: "chen@example.com" } });
    expect(screen.queryByText("请输入有效的手机号或邮箱")).toBeNull();
    fireEvent.change(password, { target: { value: "demo2688" } });
    fireEvent.click(screen.getByRole("button", { name: "清空联系方式" }));
    expect((contact as HTMLInputElement).value).toBe("");
    expect(password.value).toBe("demo2688");
});

it("切换密码显隐和送礼提示时保留购买者的输入", () => {
    const { rerender } = render(<Example />);
    const password = screen.getByLabelText("查询密码") as HTMLInputElement;
    expect(password.type).toBe("password");
    fireEvent.change(password, { target: { value: "demo" } });
    fireEvent.blur(password);
    expect(screen.getByText("查询密码至少需要 6 位")).toBeTruthy();
    fireEvent.change(password, { target: { value: "demo2688" } });
    expect(screen.queryByText("查询密码至少需要 6 位")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "显示密码" }));
    expect(password.type).toBe("text");
    fireEvent.click(screen.getByRole("button", { name: "隐藏密码" }));
    rerender(<Example gift />);
    expect(screen.getByText("用你的联系方式查单，好友自行领取")).toBeTruthy();
    expect(password.type).toBe("password");
    expect(password.value).toBe("demo2688");
});
