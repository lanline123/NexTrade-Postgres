export interface InvoiceCorrectionRecord {
    id: number;
    status: number;
    addTime?: number | string;
    reason: string;
    rejectReason?: string;
    changes: { label: string; before?: unknown; after?: unknown }[];
}
export interface InvoicePage<T> {
    records: T[];
    total: number;
    current: number;
    size: number;
}
export interface InvoiceBuyer {
    invoiceType: number;
    titleType: number;
    companyName: string;
    companyCode?: string;
    companyAddress?: string;
    companyPhone?: string;
    companyBank?: string;
    companyAccount?: string;
    receiveEmail?: string;
    receiveMobile?: string;
    buyerTitleId?: number;
}
export interface InvoiceTitle {
    titleId?: number;
    titleType: number;
    titleName: string;
    taxNo?: string;
    companyAddress?: string;
    companyPhone?: string;
    companyBank?: string;
    companyAccount?: string;
    mobile?: string;
    email?: string;
    isDefault: number;
}
export interface InvoiceApply extends Partial<InvoiceBuyer> {
    id: number;
    applySn: string;
    applyKind: number;
    applyStatus: number;
    invoiceMode: number;
    buyerVersion: number;
    applyAmount: string;
    issuedAmount: string;
    statusText: string;
    statusSubText?: string;
    waitReason?: string;
    orderSns: string[];
    addTime: number;
    invoiceNo?: string;
    invoiceAttachment?: string;
    invoicingTime?: number;
    canRegister?: boolean;
    canReview?: boolean;
    canWithdraw?: boolean;
    canTerminate?: boolean;
    canRetryIssue?: boolean;
    canBookByChannel?: boolean;
    canBookRed?: boolean;
    canRetryRed?: boolean;
    canCorrect?: boolean;
    canReviewCorrection?: boolean;
    canCancelCorrection?: boolean;
    correctionId?: number;
    correctionStatus?: number;
    relations?: { sourceType: number; sourceId: number; sourceSn: string; applyAmount: string; shopId: number }[];
    amountDetail?: Record<string, string>;
    records?: Record<string, unknown>[];
    corrections?: InvoiceCorrectionRecord[];
}
export interface InvoicePreview {
    orderId: number;
    orderSn: string;
    orderAmount: string;
    invoiceAmount: string;
    deductionText: string;
    canApply: boolean;
    statusText: string;
}
export interface InvoiceCandidate {
    orderId: number;
    orderSn: string;
    addTime: number;
    handlerType: number;
    handlerShopId: number;
    invoiceAmount: string;
    canApply: boolean;
    reason: string;
    items?: InvoiceCandidateItem[];
}
export interface InvoiceCandidateItem {
    itemId: number;
    productId: number;
    productName: string;
    price: string | number;
    quantity: number;
    picUrl?: string;
    picLarge?: string;
    picThumb?: string;
}
export interface InvoiceOrderFields {
    invoiceStatusText?: string;
    invoiceCanApply?: boolean;
    invoiceCanResubmit?: boolean;
    invoiceApplyId?: number;
}
export interface InvoiceSettings {
    canInvoice: number;
    invoiceAdded: number;
    invoiceMode: number;
    channelCode: string;
    channelConfigId?: number;
    invoiceNode: number;
    applyDeadlineDays: number;
    titleLibraryEnabled: number;
    mergeEnabled: number;
    shopInvoiceEnabled: number;
}
export function invoiceBuyer(data: Partial<InvoiceBuyer> & { mobile?: string; email?: string }): InvoiceBuyer {
    return {
        invoiceType: Number(data.invoiceType) || 1,
        titleType: Number(data.invoiceType) === 2 ? 2 : Number(data.titleType) || 1,
        companyName: data.companyName?.trim() || "",
        companyCode: data.companyCode?.trim(),
        companyAddress: data.companyAddress?.trim(),
        companyPhone: data.companyPhone?.trim(),
        companyBank: data.companyBank?.trim(),
        companyAccount: data.companyAccount?.trim(),
        receiveMobile: (data.receiveMobile ?? data.mobile)?.trim(),
        receiveEmail: (data.receiveEmail ?? data.email)?.trim(),
        buyerTitleId: data.buyerTitleId
    };
}
// 历史内容决定初始类型；没有历史时，仅有企业默认才初始选择企业。
export function initialInvoiceTitleType(titles: InvoiceTitle[], last?: { titleType?: number; companyName?: string } | null): number {
    if (last?.companyName && [1, 2].includes(Number(last.titleType))) return Number(last.titleType);
    const personal = titles.some((title) => Number(title.titleType) === 1 && Number(title.isDefault) === 1);
    const company = titles.some((title) => Number(title.titleType) === 2 && Number(title.isDefault) === 1);
    return company && !personal ? 2 : 1;
}
export function titleBuyer(title: InvoiceTitle): Partial<InvoiceBuyer> {
    return {
        titleType: Number(title.titleType),
        companyName: title.titleName,
        companyCode: Number(title.titleType) === 2 ? title.taxNo || "" : "",
        companyAddress: Number(title.titleType) === 2 ? title.companyAddress || "" : "",
        companyPhone: Number(title.titleType) === 2 ? title.companyPhone || "" : "",
        companyBank: Number(title.titleType) === 2 ? title.companyBank || "" : "",
        companyAccount: Number(title.titleType) === 2 ? title.companyAccount || "" : "",
        receiveMobile: title.mobile || "",
        receiveEmail: title.email || "",
        buyerTitleId: title.titleId
    };
}
export function invoiceFiles(raw?: string): { url: string; name: string }[] {
    if (!raw) return [];
    let value: unknown;
    try { value = JSON.parse(raw); } catch { value = raw; }
    const values: unknown[] = Array.isArray(value) ? value : [value];
    return values.flatMap((item) => {
        const row = item && typeof item === 'object' ? item as Record<string, unknown> : undefined;
        const candidate = typeof item === 'string' ? item : row?.url || row?.picUrl || row?.fileUrl || row?.pdfUrl || row?.ofdUrl;
        if (typeof candidate !== 'string') return [];
        const url = candidate.trim();
        if (!url || /[\\\u0000-\u001f\u007f]/.test(url) || url.startsWith('//')) return [];
        if (/^[a-z][a-z0-9+.-]*:/i.test(url) && !/^https?:\/\//i.test(url)) return [];
        const label = row?.name || row?.fileName || row?.picName;
        return [{ url, name: typeof label === 'string' && label ? label : url.split(/[?#]/)[0].split('/').pop() || 'Invoice' }];
    });
}

export function invoiceFileType(file: { url: string; name?: string }): string {
    const extension = (file.url.split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i)?.[1] || file.name?.match(/\.([a-z0-9]+)$/i)?.[1] || '').toUpperCase();
    return ['PDF', 'XML', 'OFD', 'ZIP', 'JPG', 'JPEG', 'PNG', 'GIF', 'WEBP'].includes(extension) ? extension : 'FILE';
}
export function isInvoiceImage(file: { url: string; name?: string }): boolean {
    return ['JPG', 'JPEG', 'PNG', 'GIF', 'WEBP'].includes(invoiceFileType(file));
}
