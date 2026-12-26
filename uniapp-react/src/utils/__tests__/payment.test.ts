import { describe, expect, it } from "vitest";
import { cashierAction } from "../payment";

const url = "https://gateway.example/checkout";

describe("cashierAction", () => {
    it.each(["wechat", "huifuWechat", "lakalaWechat", "yeepayWechat", "yunpayWechat"])("%s 按终端选择微信支付参数", (type) => {
        const info = { package: "prepay_id=1", paySign: "signature" };
        expect(cashierAction(type, "miniProgram", info, false)?.kind).toBe("mini");
        expect(cashierAction(type, "wechat", info, false)?.kind).toBe("bridge");
        expect(cashierAction(type, "h5", { h5Url: url }, false)).toEqual({ kind: "url", url });
        expect(cashierAction(type, "app", { prepayId: "1", sign: "signature" }, false)?.kind).toBe("app");
    });
    it.each(["alipay", "huifuAlipay", "lakalaAlipay", "yeepayAlipay"])("%s 区分表单和网关跳转", (type) => {
        expect(cashierAction(type, "h5", { html: "<form></form>" }, false)?.kind).toBe("form");
        expect(cashierAction(type, "h5", { url }, false)).toEqual({ kind: "url", url });
        expect(cashierAction(type, "app", { orderInfo: "order" }, false)?.kind).toBe("app");
    });
    it.each(["paypal", "yabanpayWechat", "yabanpayAlipay", "yunpayAlipay", "alipayF2f",
        "epayAlipay", "epayWechat", "epayQq", "codepayWechat", "codepayAlipay", "codepayQq"])("%s 可使用收银台地址或二维码链接", (type) => {
        expect(cashierAction(type, "h5", { url }, false)).toEqual({ kind: "url", url });
        expect(cashierAction(type, "h5", { url: "", codeUrl: url }, false)).toEqual({ kind: "url", url });
    });
    it.each(["stripe", "antom", "xendit"])("%s 仅在跨境环境调起", (type) => {
        expect(cashierAction(type, "h5", { url }, false)).toBeNull();
        expect(cashierAction(type, "h5", { url }, true)?.kind).toBe("url");
    });
    it("缺少有效参数时不进入支付轮询", () => {
        expect(cashierAction("wechat", "h5", {}, false)).toBeNull();
        expect(cashierAction("wechat", "miniProgram", { package: "x" }, false)).toBeNull();
        expect(cashierAction("paypal", "h5", { url: "javascript:void(0)" }, false)).toBeNull();
    });
});
