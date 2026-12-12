import request from "@/utils/request";
import { shopWord } from "@/utils/index";

export const getCouponList = (params: any) => request({ url: "promotion/coupon/list", method: "get", params });
export const getCouponDetail = (params: any) => request({ url: "promotion/coupon/detail", method: "get", params });
export const createCoupon = (data: any) => request({ url: "promotion/coupon/create", method: "post", data: { id: 0, ...data } });
export const updateCoupon = (data: any) => request({ url: "promotion/coupon/update", method: "post", data });
export const delCoupon = (data: any) => request({ url: "promotion/coupon/del", method: "post", data });
export const getCouponConfig = () => request({ url: "promotion/coupon/config", method: "get" });

// 优惠券类型定义（icon 为相对文件名，运行时拼接 staticResource("promotion/" + icon)，批5 对照 coupon/list chunk 定性；原产物 couponTypes chunk）
const word = shopWord();
export interface CouponType {
    key: string;
    title: string;
    desc: string;
    icon: string;
    couponType: number;
    isNewUser: number;
}
export const couponTypes: CouponType[] = [
    { key: "full", title: "满减券", desc: "例：满100元减20元便于合理控制活动成本", icon: "coupon-fullreduce.png", couponType: 1, isNewUser: 0 },
    { key: "discount", title: "折扣券", desc: `满100元打9折，提高${word}销量和客单价`, icon: "coupon-discount.png", couponType: 2, isNewUser: 0 },
    { key: "newFull", title: "新人专享满减券", desc: `${word}新客可领，提高新客首单转化`, icon: "coupon-new-full.png", couponType: 1, isNewUser: 1 },
    { key: "newDis", title: "新人专享折扣券", desc: `${word}新客可领，提高新客首单转化`, icon: "coupon-new-dis.png", couponType: 2, isNewUser: 1 },
    { key: "vipFull", title: "会员专享满减券", desc: "限会员可领的优惠券，凸显会员身份价值", icon: "coupon-vip-full.png", couponType: 1, isNewUser: 2 },
    { key: "vipDis", title: "会员专享折扣券", desc: "限会员可领的优惠券，凸显会员身份价值", icon: "coupon-vip-dis.png", couponType: 2, isNewUser: 2 }
];

export function matchCouponType(couponType: any, isNewUser: any): CouponType {
    const type = Number(couponType) === 2 ? 2 : 1;
    const flag = Number(isNewUser);
    const normalized = flag === 1 || flag === 2 ? flag : 0;
    return couponTypes.find((item) => item.couponType === type && item.isNewUser === normalized) || couponTypes[0];
}
