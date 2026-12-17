// 结算页类型与常量：字段口径移植 pc-semi CheckoutClient（order/check/* 契约）。
// 优惠券/积分/余额/发票/账期/礼品卡均为原版结算能力，接口与 pc-semi 共用同一后端。

export interface CouponItem {
couponId?: number;
userCouponId?: number;
couponName?: string;
/** 1=满减（couponMoney），其余按折扣券 couponDiscount 展示（pc-semi 口径） */
couponType?: number;
couponDesc?: string;
couponMoney?: string | number;
couponDiscount?: string | number;
minOrderAmount?: string | number;
shopId?: number;
startDate?: string;
endDate?: string;
}

export interface CreditPaymentInfo {
creditPaymentStatus?: number;
canUseCredit?: boolean;
disableReason?: string | null;
creditLimit?: number;
usedAmount?: number;
availableAmount?: number;
settlementType?: number;
settlementTypeText?: string;
settlementDays?: number;
remainingDays?: number;
}

export interface InvoiceData {
/** 0=不开发票 1=电子普通发票 2=增值税专用发票（需增票资质） */
invoiceType?: number;
/** 1=个人 2=企业 */
titleType?: number;
invoiceContent?: string;
companyName?: string;
companyCode?: string;
companyAddress?: string;
companyPhone?: string;
companyBank?: string;
companyAccount?: string;
email?: string;
mobile?: string;
}

export const EMPTY_INVOICE: InvoiceData = {
invoiceType: 0,
titleType: 1,
invoiceContent: '商品明细',
companyName: '',
companyCode: '',
companyAddress: '',
companyPhone: '',
companyBank: '',
companyAccount: '',
email: '',
mobile: '',
};

/** check 响应下发的可选礼品卡（单选一张；与 useGiftCardSn 二选一互斥） */
export interface AvailableGiftCard {
giftCardsId: number;
cardGroupName?: string;
balance?: string | number;
faceAmount?: string | number;
cardNumberMasked?: string;
cardNumber?: string;
giftCardSn?: string;
/** 适用范围：0 全部商品 / 1 指定商品 / 2 指定品类 */
scopeType?: number;
scopeDesc?: string;
[key: string]: unknown;
}

export interface CheckoutData {
item?: Record<string, any>;
cartList?: Array<{ shopId?: number; shopTitle?: string; carts?: any[]; noShipping?: number; gift?: any[] | null}>;
total?: Record<string, any>;
couponList?: { enableCoupons?: CouponItem[]; disableCoupons?: CouponItem[]};
availableGiftCards?: AvailableGiftCard[];
flowType?: number;
/** 本单最多可用积分（输入上限） */
availablePoints?: number;
useCouponIds?: number[] | null;
selectUserCouponIds?: number[] | null;
creditPaymentInfo?: CreditPaymentInfo | null;
productPresale?: Record<string, any> | null;
deliveryOption?: Record<string, any> | null;
}

/** 提交/重算共用的表单态（pc-semi buildFormState 同构） */
export interface CheckFormState {
addressId: number;
shippingType: Record<string, any>;
payTypeId: number;
usePoint: number;
useBalance: number;
/** 0/1 是否账期支付（与余额互斥） */
useCredit: number;
useCouponIds: number[];
selectUserCouponIds: number[];
buyerNote: string;
invoiceData: InvoiceData | Record<string, never>;
useGiftCardId: number;
useGiftCardSn: string;
}

export function fmtDate(v?: string): string {
if (!v) return '';
const s = String(v).replace('T', ' ');
return s.length >= 10? s.slice(0, 10): s;
}
