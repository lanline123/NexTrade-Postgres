import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { addMessageRead } from "@/api/user/messageLog";
import type { UserMsgFilterState } from "@/types/user/messageLog";
import { redirect } from "@/utils";
import MessageCard from "./MessageCard";

vi.mock("@tarojs/components", () => ({ View: "div", Text: "span", Image: "img" }));
vi.mock("@/components/tig/tig-layout/TigLayout", () => ({ default: "main" }));
vi.mock("@/api/user/messageLog", () => ({ addMessageRead: vi.fn().mockResolvedValue(true) }));
vi.mock("@/utils/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/utils", () => ({ redirect: vi.fn() }));
vi.mock("@/utils/format", () => ({
    productImage: () => "",
    urlFormat: (link: string) => {
        if (link === "broken") throw new Error("missing link data");
        return link;
    }
}));

const message = {
    messageId: 5,
    title: "发货通知",
    content: "包裹已发出，请留意物流更新。",
    addTime: "2026-12-25 13:02:01",
    isRead: 0,
    link: "/pages/user/order/info?id=7"
} as UserMsgFilterState;

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
});

describe("消息卡片", () => {
    it("窄屏文字溢出时可以展开，展开只标记已读，再点击卡片才跳转", async () => {
        vi.stubEnv("TARO_ENV", "h5");
        vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(90);
        vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(60);
        const { getByText, container } = render(<MessageCard item={message} />);
        expect(container.querySelector(".inbox-dot")).toBeTruthy();
        fireEvent.click(getByText("展开"));
        await waitFor(() => expect(container.querySelector(".inbox-dot")).toBeNull());
        expect(addMessageRead).toHaveBeenCalledWith(message.messageId);
        expect(redirect).not.toHaveBeenCalled();
        fireEvent.click(getByText("收起"));
        fireEvent.click(getByText(message.title));
        expect(addMessageRead).toHaveBeenCalledTimes(1);
        expect(redirect).toHaveBeenCalledWith({ url: message.link });
    });

    it("订单详情缺失时展示通知原文，链接异常时不渲染详情入口", () => {
        const { getByText, queryByText } = render(<MessageCard item={{ ...message, link: "broken", isRead: 1 }} order />);
        fireEvent.click(getByText(message.content));
        expect(queryByText("查看详情")).toBeNull();
        expect(queryByText("平台自营")).toBeNull();
        expect(redirect).not.toHaveBeenCalled();
        expect(addMessageRead).not.toHaveBeenCalled();
    });
});
