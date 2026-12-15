import type { ApiEnvelope } from "@/types/api";
import request from "@/utils/request";
import { supportsInvoiceMemberFeatures } from "@/utils/invoiceFeatures";
import type { InvoicePage, InvoiceApply, InvoicePreview, InvoiceCandidate, InvoiceTitle, InvoiceBuyer } from "@/types/user/eInvoice";
export const getInvoiceApplies = (params: { page: number; size: number }) =>
    request<ApiEnvelope<InvoicePage<InvoiceApply>>>({ url: "user/invoice/apply/list", method: "get", params });
export const getInvoiceApply = (params: { applyId: number }) => request<ApiEnvelope<InvoiceApply>>({ url: "user/invoice/apply/detail", method: "get", params });
export const previewInvoice = (params: { orderId: number }) =>
    request<ApiEnvelope<InvoicePreview>>({ url: "user/invoice/apply/preview", method: "get", params });
export const getMergeCandidates = (params: { page: number; size: number }) =>
    supportsInvoiceMemberFeatures()
        ? request<ApiEnvelope<InvoicePage<InvoiceCandidate>>>({ url: "user/invoice/apply/mergeCandidates", method: "get", params })
        : Promise.resolve<InvoicePage<InvoiceCandidate>>({ records: [], total: 0, current: params.page, size: params.size });
export const getInvoiceTitles = () => {
    let titles: Promise<InvoiceTitle[]> = Promise.resolve([]);
    if (supportsInvoiceMemberFeatures()) titles = request<ApiEnvelope<InvoiceTitle[]>>({ url: "user/invoice/title/list", method: "get" });
    return titles;
};
export const submitInvoice = (data: InvoiceBuyer & { orderIds: number[] }) =>
    request<ApiEnvelope<number>>({ url: "user/invoice/apply/submit", method: "post", data });
export const updateInvoiceBuyer = (data: InvoiceBuyer & { applyId: number }) =>
    request<ApiEnvelope<void>>({ url: "user/invoice/apply/update", method: "post", data });
export const submitRechargeInvoice = (data: InvoiceBuyer & { rechargeOrderId: number }) =>
    request<ApiEnvelope<number>>({ url: "user/invoice/apply/submitRecharge", method: "post", data });
export const withdrawInvoice = (data: { applyId: number }) => request<ApiEnvelope<string>>({ url: "user/invoice/apply/withdraw", method: "post", data });
export const createInvoiceTitle = (data: InvoiceTitle) => request<ApiEnvelope<number>>({ url: "user/invoice/title/create", method: "post", data });
export const updateInvoiceTitle = (data: InvoiceTitle) => request<ApiEnvelope<void>>({ url: "user/invoice/title/update", method: "post", data });
export const deleteInvoiceTitle = (data: { titleId: number }) => request<ApiEnvelope<void>>({ url: "user/invoice/title/del", method: "post", data });
export const defaultInvoiceTitle = (data: { titleId: number }) => request<ApiEnvelope<void>>({ url: "user/invoice/title/setDefault", method: "post", data });
export const correctInvoice = (data: Partial<InvoiceBuyer> & { applyId: number; reason: string }) =>
    request<ApiEnvelope<number>>({ url: "user/invoice/apply/correct", method: "post", data });
export const cancelInvoiceCorrection = (data: { correctionId: number }) =>
    request<ApiEnvelope<void>>({ url: "user/invoice/apply/cancelCorrection", method: "post", data });

// 订单列表不包含完整纠错权限，按唯一申请ID读取详情；失败项不开放操作。
export const getInvoiceCorrectionApplications = async (applyIds: number[]) => {
    const ids = [...new Set(applyIds.filter((id) => Number.isInteger(id) && id > 0))];
    const applications: Record<number, InvoiceApply> = {};
    let next = 0, failed = false;
    await Promise.all(Array.from({ length: Math.min(4, ids.length) }, async () => {
        while (next < ids.length) {
            const id = ids[next++];
            try { applications[id] = await getInvoiceApply({ applyId: id }); }
            catch { failed = true; }
        }
    }));
    return { applications, failed };
};
