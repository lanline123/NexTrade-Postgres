import { afterEach, describe, expect, it, vi } from "vitest";
import { launchApplePay } from "../applePay";
import { applePayConfirm, applePayValidateMerchant, creatPay, createDepositPayment } from "@/api/order/pay";

vi.mock("@/utils/i18n", () => ({ t: (text: string) => text }));
vi.mock("@/api/order/pay", () => ({
    creatPay: vi.fn(), createDepositPayment: vi.fn(), applePayConfirm: vi.fn(), applePayValidateMerchant: vi.fn()
}));

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
});

describe("Apple Pay 支付流水", () => {
    it.each([false, true])("商户验证和确认使用同一笔流水，定金模式 %s", async (isDeposit) => {
        vi.stubEnv("TARO_ENV", "h5");
        let session: any;
        class Session {
            static STATUS_SUCCESS = 1;
            static STATUS_FAILURE = 0;
            static canMakePayments = () => true;
            begin() { session = this; }
            completeMerchantValidation = vi.fn();
            completePayment = vi.fn();
            abort = vi.fn();
        }
        vi.stubGlobal("ApplePaySession", Session);
        const create = isDeposit ? createDepositPayment : creatPay;
        vi.mocked(create).mockResolvedValue({ payInfo: { applePay: { paySn: "PS123" } } } as any);
        vi.mocked(applePayValidateMerchant).mockResolvedValue({ merchantSession: { id: "session" } });
        const onSuccess = vi.fn();
        const onFail = vi.fn();
        launchApplePay({ id: 7, amount: "10", isDeposit, onSuccess, onFail });
        await session.onvalidatemerchant({ validationURL: "https://example.test" });
        expect(applePayValidateMerchant).toHaveBeenCalledWith({ id: 7, paySn: "PS123", validationURL: "https://example.test" });
        expect(session.completeMerchantValidation).toHaveBeenCalledWith({ id: "session" });
        vi.mocked(applePayConfirm).mockResolvedValue({ status: isDeposit ? "processing" : "success" });
        await session.onpaymentauthorized({ payment: { token: {} } });
        expect(applePayConfirm).toHaveBeenCalledWith({ id: 7, paySn: "PS123", token: "{}" });
        expect(onSuccess).toHaveBeenCalledTimes(isDeposit ? 0 : 1);
        expect(onFail).toHaveBeenCalledTimes(isDeposit ? 1 : 0);
    });
});
