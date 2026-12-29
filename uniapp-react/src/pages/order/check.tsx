import { convertInlineRpx } from "@/utils/inlineRpxH5";
import { useEffect, useReducer, useRef, useState } from "react";
import { View, Text, Input } from "@tarojs/components";
import Taro, { useDidShow, useRouter } from "@tarojs/taro";

import TigLayout from "@/components/tig/tig-layout/TigLayout";
import FixedPlaceholder from "@/components/tig/tig-fixed-placeholder/FixedPlaceholder";
import TigButton from "@/components/tig/tig-button/TigButton";
import FormatPrice from "@/components/format-price/FormatPrice";
import { getOrderCheckData, updateOrderCheckData, orderSubmit, updateCouponData, getPaymentType, getShippingType, getStockCalendar } from "@/api/order/check";
import {
    emptyFormValues,
    findSoldOutSpecs,
    getUpstreamSpecs,
    normalizeFormValues,
    parseFormSchema,
    validateUpstreamForm,
    type UpstreamFormValues,
    type UpstreamSpec
} from "@/api/upstream";
import UpstreamForm from "@/components/upstream/UpstreamForm";
import { orderPaymentList } from "@/api/order/pay";
import { getShopPickupTpl } from "@/api/store/store";
import { getAddressData, getAddressList } from "@/api/user/address";
import { getUserPickupList } from "@/api/store/userPickup";
import { useConfigStore } from "@/store/config";
import { useUserStore } from "@/store/user";
import { useRegionStore } from "@/store/region";
import { redirect } from "@/utils";
import { getOrderPickupParams, filterDayList } from "@/utils/store";
import { getCartReservationFlowType } from "@/utils/productSoldOut";
import { DEFAULT_PRICE_DISPLAY, formatDisplayPriceWithExact } from "@/utils/priceDisplay";
import { t } from "@/utils/i18n";
import { currentSystemMode } from "@/utils/systemMode";
import type { CartList, Total, PaymentTypeItem, ShippingTypeItem, DateStockList, CreditPaymentInfo, StockCalendarParams } from "@/types/order/check";
import type { AddressFilterResult } from "@/types/user/address";
import type { UserPickupListRecord } from "@/types/store/userPicekup";
import type { PresaleInfo } from "@/types/presale/presale";

import BuyerInfo from "./src/BuyerInfo";
import AddressInfo from "./src/AddressInfo";
import { checkoutChannels, digitalCart, giftRestriction } from "./src/checkoutOptions";
import PaymentChannelList from "./src/PaymentChannelList";
import StoreCard from "./src/StoreCard";
import CouponInfo from "./src/CouponInfo";
import PointsCard from "./src/PointsCard";
import BalanceCard from "./src/BalanceCard";
import CreditCard from "./src/CreditCard";
import Remark from "./src/Remark";
import TotalCard from "./src/TotalCard";
import DeliveryTypeCard from "./src/DeliveryTypeCard";
import AddressPop from "./src/AddressPop";
import ShippingFeePop from "./src/ShippingFeePop";
import PickupUserCard from "./src/PickupUserCard";
import { usePayment } from "./src/usePayment";
import { checkoutDelivery, type GiftMode } from "./src/checkoutDelivery";
import { PAYMENT_TEXT_MAP } from "@/hooks/usePayment";

import "./check.scss";
import "../../styles/um-shared.scss";
import { usePageGuards } from "@/utils/pageMixin";

// 旧 CycleConfig 为全局声明类型（周期购配置），随周期购批次补充
type CycleConfig = any;

/**
 * 生成下单幂等键（我方新增）：一次结算会话一个键，本页全部提交
 * （含失败重试）共用；服务端同键只建一单、重复提交返回原单。
 */
const newIdempotencyKey = () =>
    "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === "x" ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });

/**
 * 订单结算页（自旧 pages/order/check.vue 移植）
 * - 支持多种配送方式：商城配送、门店自提、同城配送
 * - 支持预约服务：预约到店(flowType=9)、预约上门(flowType=10)
 * - 支持周期购订单配置
 * - 选择支付方式、使用优惠券/积分/余额抵扣
 * - 可开具发票、添加备注
 * - 展示商品清单和价格明细
 *
 * 状态策略：旧版为 Vue reactive/ref 就地改写（formState 被 Object.assign 整体合并、
 * shippingType 按店铺就地 mutation），沿用 cart 页先例（可变 ref + useReducer rerender）
 * 逐行保留原状态机。子组件占位清单见 src/ 目录内 TODO(B3-2b) 注释。
 */
export default function Check() {
    usePageGuards();
    const configXClientType = useConfigStore((s) => s.XClientType);
    const configIntegralName = useConfigStore((s) => s.integralName);
    const priceDisplay = useConfigStore((s) => s.priceDisplay);
    const guestMode = !Taro.getStorageSync("token");
    const [guestContact, setGuestContact] = useState("");
    const [guestPassword, setGuestPassword] = useState("");
    const [pickupName, setPickupName] = useState("");
    const [pickupMobile, setPickupMobile] = useState("");
    const userInfo = useUserStore((s) => s.userInfo);
    const userGetUserInfo = useUserStore((s) => s.getUserInfo);

    const [, rerender] = useReducer((c: number) => c + 1, 0);

    const cycleConfigRef = useRef<any>({});
    const cardConfigRef = useRef<CycleConfig>({});

    const cycleOrderInfoRef = useRef<any>({});
    const useGiftCardRef = useRef(false);
    /** check 响应下发的可选礼品卡（原版口径：单选一张，字段宽松读取） */
    const availableGiftCardsRef = useRef<any[]>([]);
    /** 当前单选的礼品卡 id（0 = 不用卡） */
    const selectedGiftCardIdRef = useRef(0);
    /** flowType=12 时由路由带入的卡 SN，该卡锁定为唯一可选 */
    const giftCardSnRef = useRef("");

    // 当前结算表单数据
    interface IformState {
        addressId?: number;
        shopId?: number;
        shippingType: {
            [key: string]: {
                typeId: number;
                shopId: number;
                typeName: string;
                pickupId?: number;
                pickupTitle?: string;
                expectPickupTime?: string;
                pickupTime?: string;
                pickupDateType?: number; // 0 今日 1 明日 2 后日
            };
        };
        productExtra: any;
        payTypeId: number;
        usePoint: number;
        useBalance: number;
        /** 是否使用账期支付：0-不使用，1-使用 */
        useCredit: 0 | 1;
        useCouponIds: number[];
        selectUserCouponIds: number[];
        /** 礼品卡单选（原版口径）：与 useGiftCardSn 二选一互斥，0/空 = 不用 */
        useGiftCardId?: number;
        useGiftCardSn?: string;
        buyerNote: string;
        /** 赠言（送礼物模式选填，上限 200 字） */
        giftMessage?: string;
        /** 同城送达时段选择（我方新增，论坛帖 467744）：仅同城配送时提交，
            结构与后端 DeliverySlotSelection 对齐（date=yyyy-MM-dd，start/end=HH:mm） */
        deliveryTimeSlot?: { date: string; start: string; end: string };
        invoiceData: any;
        useDefaultCouponIds?: number;
        productReservationTimeId?: number;
        reservationDate?: string;
        deliveryType?: number;
        longitude?: number;
        latitude?: number;
        lotteryRecordId?: any;
        flowType?: number;
    }

    // 当前结算表单数据（旧 reactive → 可变 ref + rerender；仅在 mount 时初始化一次）
    // region store 已随 B6-6b-1 全量移植，currentLocationInfo 直接可用
    const regionStateAny = useRegionStore.getState();
    const formStateRef = useRef<IformState>({
        shippingType: {},
        payTypeId: 0,
        usePoint: 0,
        useBalance: 0,
        useCredit: 0,
        useCouponIds: [],
        selectUserCouponIds: [],
        buyerNote: "",
        giftMessage: "",
        invoiceData: {},
        productExtra: {},
        longitude: regionStateAny.currentLocationInfo?.longitude,
        latitude: regionStateAny.currentLocationInfo?.latitude,
        lotteryRecordId: null
    });
    const formState = formStateRef.current;
    const giftMode = useRef<GiftMode>("self");
    const sendingGift = giftMode.current !== "self";
    const [changingMode, setChangingMode] = useState(false);
    const [changingBalance, setChangingBalance] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const useSurplus = useConfigStore((state) => state.useSurplus);

    const isCycleBuy = () => {
        return !!(cycleConfigRef.current && Object.keys(cycleConfigRef.current).length > 0);
    };

    const showReserveErrorRef = useRef(false);
    const reserveInfoRef = useRef({
        productReservationTimeId: 0,
        reservationDate: ""
    });
    const reserveInfo = reserveInfoRef.current;

    const userPickupIfonRef = useRef<UserPickupListRecord>({} as UserPickupListRecord);
    const userPickupIfon = userPickupIfonRef.current;
    const isUserPickupListEmptyRef = useRef(false);
    const isOrderInfoLoadedRef = useRef(false);

    /**
     * @description 获取用户自提联系人列表
     * 用于到店自提和预约上门服务场景，获取用户已保存的联系人信息
     * 预约到店场景如无联系人则引导添加，次卡下单阶段除外
     */
    const getUserPickupListData = async () => {
        if (guestMode) return;
        try {
            const result = await getUserPickupList({ page: 1, size: 2 });
            isUserPickupListEmptyRef.current = result.records.length === 0;
            userPickupIfonRef.current = !isUserPickupListEmptyRef.current ? result.records[0] : ({} as UserPickupListRecord);

            if (isOrderInfoLoadedRef.current && reserveFlowType() === 9 && isUserPickupListEmptyRef.current && !isSubCardRef.current) {
                redirect({
                    url: "/pages/store/contacts/list"
                });
            }
            rerender();
        } catch (error) {
            console.error(error);
        }
    };

    const pickupTplDataRef = useRef<any>({});

    /**
     * @description 获取门店自提时间配置模板
     * 包含各门店的自提时间段、预约时间限制等配置
     */
    const getShopPickupTplData = async () => {
        try {
            const result = await getShopPickupTpl({ shopId: formState.shopId });

            for (const item of result as any[]) {
                pickupTplDataRef.current[item.shopId] = item;
            }
            rerender();
        } catch (error) {
            console.error(error);
        }
    };

    const addressListRef = useRef<AddressFilterResult[]>([]);
    const addressList = addressListRef.current;
    const [showAddressPop, setShowAddressPop] = useState(false);
    const hasPickupDeliveryRef = useRef(false); // 是否有到店自提
    const hasPickupDelivery = hasPickupDeliveryRef.current;

    /**
     * @description 获取用户收货地址列表
     * 商城配送和同城配送场景需要收货地址
     */
    const getAddressListData = async () => {
        try {
            const result = await getAddressList({ page: 1, size: 5 });
            if (!result.records.length) {
                addressListRef.current = [];
                delete formState.addressId;
                rerender();
                return;
            }
            const records = result.records;
            // 默认选中用户在地址/定位页切换的收货地址：优先按地址 id 精确匹配，其次坐标，再次地址文案，否则回退第一条
            // region store 已随 B6-6b-1 全量移植，三个字段直接可用
            const regionAny = useRegionStore.getState();
            const selName = regionAny.currentSelectedName;
            const selAddressId = Number(regionAny.currentSelectedAddressId) || 0;
            const lat = Number(regionAny.currentLocationInfo?.latitude) || 0;
            const lng = Number(regionAny.currentLocationInfo?.longitude) || 0;
            let matched = selAddressId ? records.find((r) => Number(r.addressId) === selAddressId) : undefined;
            if (selAddressId && !matched) {
                // 列表仅加载前五条，显式选择的收礼地址可能在后续分页。
                try {
                    const detail = await getAddressData({ id: selAddressId });
                    if (Number(detail.addressId) === selAddressId) {
                        matched = { ...detail, regionName: detail.regionNames?.join(" ") } as AddressFilterResult;
                    }
                } catch {
                    addressListRef.current = [];
                    delete formState.addressId;
                    rerender();
                    return;
                }
            }
            if (!matched && lat && lng) {
                matched = records.find((r) => Number(r.latitude) === lat && Number(r.longitude) === lng);
            }
            if (!matched && selName) {
                matched = records.find((r) => r.address === selName);
            }
            addressListRef.current = matched ? [matched, ...records.filter((r) => r !== matched)] : records;
            formState.addressId = addressListRef.current[0].addressId;
            rerender();
        } catch (error) {
            console.error(error);
        }
    };

    const checkLanLon = () => {
        if (!addressListRef.current[0]) {
            return true;
        }

        return addressListRef.current[0]?.latitude && addressListRef.current[0]?.longitude;
    };

    const handleLink = () => {
        setShowAddressPop(false);
        redirect({
            url: `/pages/address/editRegion?id=${addressListRef.current[0]?.addressId}&type=check`
        });
    };

    const paymentTypeListRef = useRef<PaymentTypeItem[]>([]);
    const paymentTypeList = paymentTypeListRef.current;

    /**
     * @description 获取可用的支付方式列表
     * 礼品卡订单使用特定flowType获取支付方式
     */
    const getPaymentTypeData = async () => {
        try {
            const result = useGiftCardRef.current ? await getPaymentType(flowTypeRef.current) : await getPaymentType();
            formState.payTypeId = result.find((item) => item.isShow && !item.disabled)?.typeId ?? ONLINE_PAY_TYPE_ID;
            paymentTypeListRef.current = result;
            rerender();
        } catch (e) {
            console.log(e);
        }
    };

    /** 在线支付大类 typeId */
    const ONLINE_PAY_TYPE_ID = 1;

    /** 当前直选的在线支付渠道 code（不随 formState 提交给后端，仅用于建单后发起支付） */
    const selectedPaymentTypeRef = useRef("");
    const selectedPaymentType = selectedPaymentTypeRef.current;
    const onlinePaymentListRef = useRef<string[]>([]);
    const onlinePaymentList = onlinePaymentListRef.current;

    /**
     * @description 获取在线支付的具体渠道列表（结算页直选用）
     * 调用下单前渠道列表接口（无需订单 id）；返回为空时不展示直选，提交后走支付页原流程选择渠道
     */
    const getOnlinePaymentListData = async () => {
        try {
            const result = await orderPaymentList();
            onlinePaymentListRef.current = (result.paymentList || []).filter((code) => code !== "offline");
            rerender();
        } catch (e) {
            onlinePaymentListRef.current = [];
            console.log(e);
        }
    };

    const [switchingPayment, setSwitchingPayment] = useState(false);
    const selectPayment = async (channel: string) => {
        if (switchingPayment || changingBalance || changingMode || submitLoading) return;
        const previousType = formState.payTypeId;
        const previousChannel = selectedPaymentTypeRef.current;
        const offline = channel === "offline";
        formState.payTypeId = offline ? 3 : ONLINE_PAY_TYPE_ID;
        selectedPaymentTypeRef.current = offline ? "" : channel;
        rerender();
        if (previousType === formState.payTypeId) return;
        setSwitchingPayment(true);
        if (!(await updateOrderCheck())) {
            formState.payTypeId = previousType;
            selectedPaymentTypeRef.current = previousChannel;
        }
        setSwitchingPayment(false);
    };

    const shippingTypeDataRef = useRef<{ [key: string]: ShippingTypeItem[] }>({});
    const shippingTypeData = shippingTypeDataRef.current;

    /**
     * @description 获取各店铺可用配送方式
     * 按店铺ID分组，支持多店铺不同配送方式
     */
    const getShippingTypeData = async () => {
        try {
            const result = await getShippingType({ flowType: flowTypeRef.current, shopId: formState.shopId });
            shippingTypeDataRef.current = result;
            for (const key in result) {
                if (result[key] && result[key].length > 0) {
                    formState.shippingType[key] = {
                        typeId: result[key][0].shippingTypeId,
                        shopId: result[key][0].shopId,
                        typeName: result[key][0].shippingTypeName
                    };
                }
            }
            rerender();
        } catch (e) {
            console.log(e);
        }
    };

    /**
     * @description 更新自提配送信息
     * 将用户选择的自提门店和自提时间同步到配送类型数据中
     * 处理自提时间计算逻辑：今日/明日/后日
     */
    const updateShippingType = () => {
        if (storesRef.current && storesRef.current.length > 0) {
            for (const key in formState.shippingType) {
                const index = storesRef.current.findIndex((item: any) => item.shopId === Number(key));
                if (index !== -1) {
                    formState.shippingType[key].pickupId = storesRef.current[index].pickupId;
                    formState.shippingType[key].pickupTitle = storesRef.current[index].pickupTitle;
                }

                if (pickupTplDataRef.current && pickupTplDataRef.current[key] && pickupTplDataRef.current[key].pickupTimeStatus === 1) {
                    const timeList = filterDayList(pickupTplDataRef.current[key].timeList || [], pickupTplDataRef.current[key].appointmentTime);

                    if (
                        pickupTplDataRef.current[key].appointmentTime &&
                        pickupTplDataRef.current[key].appointmentTime.timeUnit === "d" &&
                        pickupTplDataRef.current[key].appointmentTime.timeNum > 0
                    ) {
                        const time = pickupTplDataRef.current[key].timeList[0];
                        formState.shippingType[key].pickupTime = `${time.startTime} - ${time.endTime}`;
                        formState.shippingType[key].pickupDateType = pickupTplDataRef.current[key].appointmentTime.timeNum;
                        continue;
                    }

                    if (timeList.length === 0) {
                        const time = pickupTplDataRef.current[key].timeList[0];
                        formState.shippingType[key].pickupTime = `${time.startTime}-${time.endTime}`;
                        formState.shippingType[key].pickupDateType = 1;
                        continue;
                    }

                    const time = timeList[0];
                    formState.shippingType[key].pickupTime = `${time.startTime} - ${time.endTime}`;
                    formState.shippingType[key].pickupDateType = 0;
                }
            }
        }
    };

    const cartListDataRef = useRef<CartList[]>([]);
    const cartListData = cartListDataRef.current;

    // ===== 上游货源规格（我方新增）：按商品索引规格表，命中判定 = SKU 级
    // 优先、商品级（skuId = 0）兜底；buff 表单值按 bindingId 索引（商品级
    // 绑定 skuId 恒 0、同单多商品靠 bindingId 区分，2026-12-09 双层改造） =====
    const upstreamSpecsByProductRef = useRef<Record<number, UpstreamSpec[]>>({});
    const upstreamFormValuesRef = useRef<Record<number, UpstreamFormValues>>({});
    const upstreamSpecKeyRef = useRef("");

    /** 本单命中的上游规格行（按购物车顺序；按 bindingId 去重） */
    const upstreamCartRows = (): Array<{ spec: UpstreamSpec; productName?: string }> => {
        const rows: Array<{ spec: UpstreamSpec; productName?: string }> = [];
        const seen = new Set<number>();
        cartListDataRef.current.forEach((group: any) => {
            (group.carts || []).forEach((item: any) => {
                const list = upstreamSpecsByProductRef.current[Number(item.productId || 0)] || [];
                const spec =
                    list.find((s) => Number(s.skuId) === Number(item.skuId || 0)) || list.find((s) => Number(s.skuId) === 0);
                if (spec && !seen.has(Number(spec.bindingId))) {
                    seen.add(Number(spec.bindingId));
                    rows.push({ spec, productName: item.productName });
                }
            });
        });
        return rows;
    };

    /** 结算数据落地后按商品拉上游规格，命中购物车 skuId 的才纳入 */
    const loadUpstreamSpecs = async (cartList: any[]) => {
        const productIds = Array.from(
            new Set(
                (cartList || []).flatMap((group: any) => (group.carts || []).map((item: any) => Number(item.productId || 0)).filter(Boolean))
            )
        );
        if (!productIds.length) return;
        const key = productIds.join(",");
        if (upstreamSpecKeyRef.current === key) return;
        upstreamSpecKeyRef.current = key;
        try {
            const lists = await Promise.all(productIds.map((productId) => getUpstreamSpecs(productId).catch(() => [] as UpstreamSpec[])));
            const byProduct: Record<number, UpstreamSpec[]> = {};
            productIds.forEach((productId, idx) => {
                byProduct[productId] = (lists[idx] || []).filter(Boolean);
            });
            upstreamSpecsByProductRef.current = byProduct;
            // 本单命中的规格（逐行解析：SKU 级优先、商品级兜底）→ 表单初值按 bindingId 索引
            const matched = new Map<number, UpstreamSpec>();
            (cartList || []).forEach((group: any) => {
                (group.carts || []).forEach((item: any) => {
                    const list = byProduct[Number(item.productId || 0)] || [];
                    const spec =
                        list.find((s) => Number(s.skuId) === Number(item.skuId || 0)) || list.find((s) => Number(s.skuId) === 0);
                    if (spec) matched.set(Number(spec.bindingId), spec);
                });
            });
            matched.forEach((spec) => {
                const schema = spec.fulfillmentType === "buff" ? parseFormSchema(spec.formSchema) : null;
                if (schema && upstreamFormValuesRef.current[Number(spec.bindingId)] === undefined) {
                    upstreamFormValuesRef.current[Number(spec.bindingId)] = emptyFormValues(schema);
                }
            });
            rerender();
        } catch {
            /* 无上游规格不影响正常结算 */
        }
    };

    /** 组装 upstreamForms：immediate 必填已校验；link 付款后填写 */
    const buildUpstreamForms = (): Array<{ skuId: number; bindingId: number; values: UpstreamFormValues }> => {
        const entries: Array<{ skuId: number; bindingId: number; values: UpstreamFormValues }> = [];
        upstreamCartRows().forEach(({ spec }) => {
            if (spec.fulfillmentType !== "buff") return;
            const schema = parseFormSchema(spec.formSchema);
            if (!schema) return;
            const values = upstreamFormValuesRef.current[Number(spec.bindingId)];
            if (spec.fulfillmentMode === 'link' && (!schema.modes?.includes('before') ||
              !schema.fields.some(field => String(values?.[field.key] ?? '').trim()))) return;
            if (values) {
                entries.push({
                    skuId: Number(spec.skuId),
                    bindingId: Number(spec.bindingId),
                    values: normalizeFormValues(values, schema)
                });
            }
        });
        return entries;
    };
    const cartReservationFlowType = () => getCartReservationFlowType(cartListDataRef.current);
    const reserveFlowType = () => {
        if (flowTypeRef.current === 9 || flowTypeRef.current === 10) return flowTypeRef.current;
        return cartReservationFlowType() ?? 0;
    };
    const isReserve = () => reserveFlowType() === 9 || reserveFlowType() === 10;
    const totalDataRef = useRef<Total>();
    const totalData = totalDataRef.current;
    // 预售信息（本项目约束：预售不混单，结算时最多只有一个预售配置）
    const productPresaleRef = useRef<PresaleInfo | null>(null);
    const productPresale = productPresaleRef.current;
    const couponListDataRef = useRef<any>([]);
    const couponListData = couponListDataRef.current;
    const tmplIdsDataRef = useRef<any>([]);
    const flowTypeRef = useRef<number>(1);
    const flowType = flowTypeRef.current;
    const availablePointsRef = useRef(0);
    const availablePoints = availablePointsRef.current;
    const creditPaymentInfoRef = useRef<CreditPaymentInfo | null>(null);
    const creditPaymentInfo = creditPaymentInfoRef.current;
    const showCouponCard = () => !useGiftCardRef.current && useConfigStore.getState().useCoupon == 1 && flowTypeRef.current != 3;
    const showPointsCard = () => !useGiftCardRef.current && useConfigStore.getState().usePoints == 1 && flowTypeRef.current != 3;
    const showBalanceCard = () => !useGiftCardRef.current && useSurplus == 1;
    // 授信客户只要返回了账期信息就展示，不可用时由卡片内部显示禁用原因
    const showCreditCard = () => !useGiftCardRef.current && !!creditPaymentInfoRef.current;
    const [showShippingFee, setShowShippingFee] = useState(false);
    const storeShippingRuleRef = useRef<any>(null);
    const storeShippingRule = storeShippingRuleRef.current;
    const shopDeliveryDataRef = useRef<any>([]);
    // 同城送达时段选项（我方新增，论坛帖 467744）：check 响应
    // deliveryOption.shopDeliveryTimeSlots 逐店下发，这里合并为整单
    // 一份选项（多店取时段交集，任一店约满/截单则整单该时段不可选）
    const deliverySlotDaysRef = useRef<any[]>([]);
    const deliverySlotDateRef = useRef<string>("");

    const mergeDeliverySlotDays = (shops: any[]): any[] => {
        if (!Array.isArray(shops) || shops.length === 0) return [];
        const [first, ...rest] = shops;
        return (first?.days || [])
            .map((day: any) => ({
                ...day,
                slots: (day.slots || [])
                    .filter((slot: any) =>
                        rest.every((s: any) =>
                            (s.days || []).some(
                                (d: any) => d.date === day.date && (d.slots || []).some((x: any) => x.start === slot.start && x.end === slot.end)
                            )
                        )
                    )
                    .map((slot: any) => {
                        let full = !!slot.full;
                        let available = slot.available !== false;
                        rest.forEach((s: any) => {
                            const d = (s.days || []).find((x: any) => x.date === day.date);
                            const x = (d?.slots || []).find((y: any) => y.start === slot.start && y.end === slot.end);
                            if (x) {
                                if (x.full) full = true;
                                if (x.available === false) available = false;
                            }
                        });
                        return { ...slot, full, available };
                    })
            }))
            .filter((day: any) => day.slots.length > 0);
    };

    const applyDeliverySlotOptions = (deliveryOption: any) => {
        deliverySlotDaysRef.current = mergeDeliverySlotDays(deliveryOption?.shopDeliveryTimeSlots || []);
        const days = deliverySlotDaysRef.current;
        if (!days.some((d: any) => d.date === deliverySlotDateRef.current)) {
            deliverySlotDateRef.current = days[0]?.date || "";
        }
        // 已选时段若已不在可选集合（约满/截单/配置变更），清空要求重选
        const sel = formState.deliveryTimeSlot;
        if (sel) {
            const day = days.find((d: any) => d.date === sel.date);
            const slot = day?.slots?.find((s: any) => s.start === sel.start && s.end === sel.end);
            if (!slot || slot.full || slot.available === false) {
                delete formState.deliveryTimeSlot;
            }
        }
    };

    const isPresaleDeposit = () => productPresaleRef.current?.saleMode === 2;
    const payableAmount = () => {
        if (isPresaleDeposit()) {
            return totalDataRef.current?.actualPayDepositAmount ?? totalDataRef.current?.depositAmount ?? totalDataRef.current?.unpaidAmount;
        }
        return totalDataRef.current?.unpaidAmount;
    };
    const needOnlinePayment = () => Number(payableAmount() ?? 0) > 0;

    // 旧 watch(needOnlinePayment)：金额重算后由 getOrderInfo/updateOrderCheck/updateCoupon 收尾处
    // 手动调用 applyNeedOnlinePaymentWatch（TODO(MIGRATION)：随 watch → 显式同步的转换约定）
    const applyNeedOnlinePaymentWatch = () => {
        const needPay = needOnlinePayment();
        if (!needPay) {
            selectedPaymentTypeRef.current = "";
            return;
        }
        if (formState.payTypeId === ONLINE_PAY_TYPE_ID && !selectedPaymentTypeRef.current && onlinePaymentListRef.current.length > 0) {
            selectedPaymentTypeRef.current = onlinePaymentListRef.current[0];
        }
    };

    // 是否是次卡
    const isSubCardRef = useRef<boolean>(false);
    const isSubCard = isSubCardRef.current;

    const shippingFeeType = (): "homeService" | "localDelivery" => (reserveFlowType() === 10 ? "homeService" : "localDelivery");

    const hasStoreDeliveryRef = useRef(false); // 是否有商城配送
    const hasStoreDelivery = hasStoreDeliveryRef.current;
    const hasLocalDeliveryRef = useRef(false); // 是否有同城配送
    const hasLocalDelivery = hasLocalDeliveryRef.current;


    /**
     * 门店详情页顶部 tab 携带的配送类型白名单（URL 参数 tabDeliveryTypes 解析而来）
     * 用于把结算页可选的配送方式（快递/自提/同城）再收敛一层，只保留当前 tab 允许的
     * 门店 tab 使用的配送类型枚举：1=到店自提 2=上门服务 3=预约到店 4=同城配送 5=快递配送
     */
    const tabDeliveryTypesRef = useRef<number[]>([]);

    /**
     * 结算页 deliveryType (1/2/3) 与门店 tab deliveryType (1/4/5) 的映射
     * 1 快递配送 ↔ tab 5；2 门店自提 ↔ tab 1；3 同城配送 ↔ tab 4
     */
    const CHECK_TO_TAB_DELIVERY_MAP: Record<number, number> = {
        1: 5,
        2: 1,
        3: 4
    };

    /**
     * 判断结算页某个 deliveryType (1/2/3) 是否被当前门店 tab 允许
     * tabDeliveryTypes 为空表示不做过滤（例如来自 cart 页 / 其它入口）
     */
    const isDeliveryAllowedByTab = (checkDeliveryType: number): boolean => {
        if (tabDeliveryTypesRef.current.length === 0) return true;
        const mapped = CHECK_TO_TAB_DELIVERY_MAP[checkDeliveryType];
        if (mapped === undefined) return true;
        return tabDeliveryTypesRef.current.includes(mapped);
    };

    /**
     * 当后端默认 deliveryType 被当前 tab 过滤掉时，在剩余可用的配送方式里挑一个作为兜底
     * 优先取当前实际拉到的可用配送方式（避免选到一个没有商品可下单的方式）
     */
    const pickFallbackDeliveryType = (): number => {
        if (hasStoreDeliveryRef.current && isDeliveryAllowedByTab(1)) return 1;
        if (hasPickupDeliveryRef.current && isDeliveryAllowedByTab(2)) return 2;
        if (hasLocalDeliveryRef.current && isDeliveryAllowedByTab(3)) return 3;
        return 0;
    };

    /**
     * 把当前 deliveryType 收敛到 tab 白名单内（首次加载与每次 update 回包后都执行），
     * 防止后端回包把配送方式带回被 tab 禁用的类型（如门店自提 tab 被切回快递）
     */
    const enforceTabDeliveryType = () => {
        if (tabDeliveryTypesRef.current.length === 0 || isDeliveryAllowedByTab(deliveryTypeRef.current)) return;
        const fallback = pickFallbackDeliveryType();
        if (fallback > 0) {
            deliveryTypeRef.current = fallback;
            formState.deliveryType = fallback;
        }
    };

    /**
     * @description 判断用户是否可以切换配送方式
     * 当有2种或以上配送方式可用时允许切换
     */
    const canChangeDelivery = () => {
        if (flowTypeRef.current === 12 && (reserveFlowType() === 9 || reserveFlowType() === 10)) {
            return false;
        }
        const availableDeliveryTypes = [hasStoreDeliveryRef.current, hasLocalDeliveryRef.current, hasPickupDeliveryRef.current].filter(Boolean).length;

        // 当有2种或以上配送方式时，用户可以切换配送方式
        return availableDeliveryTypes >= 2;
    };

    /**
     * @description 判断同城配送是否超出配送范围
     * 仅在同城配送模式下检查
     */
    const isBeyondDelivery = () => {
        if (digitalCart(cartListDataRef.current)) return false;
        if (!shopDeliveryDataRef.current || shopDeliveryDataRef.current.length === 0) {
            return false;
        }

        if (deliveryTypeRef.current === 3) {
            const index = shopDeliveryDataRef.current.findIndex((item: any) => item.isOutOfRange);

            if (index !== -1) {
                return true;
            }
        }
        return false;
    }; // 是否超出配送范围

    const [isLoading, setIsLoading] = useState(false);

    const mergeShippingType = (current: any, incoming: any) => {
        if (!incoming) return current;

        const merged = { ...current };
        for (const shopId in incoming) {
            merged[shopId] = {
                ...(current[shopId] || {}),
                ...incoming[shopId]
            };
        }
        return merged;
    };

    /**
     * @description 同步礼品卡入参到 formState（原版口径：useGiftCardId 与 useGiftCardSn 二选一互斥）
     * flowType=12 时以路由 giftCardSn 锁定；普通结算用单选 id（0=不用）
     */
    const syncGiftCardParams = () => {
        if (flowTypeRef.current === 12 && giftCardSnRef.current) {
            formState.useGiftCardSn = giftCardSnRef.current;
            formState.useGiftCardId = 0;
        } else {
            formState.useGiftCardId = selectedGiftCardIdRef.current;
            formState.useGiftCardSn = "";
        }
    };

    /** 礼品卡单选：点未选卡选中、再点已选卡取消（flowType=12 锁定不可改），随后重算金额 */
    const handleSelectGiftCard = (card: any) => {
        if (flowTypeRef.current === 12) return;
        const id = Number(card?.giftCardsId || 0);
        if (!id) return;
        selectedGiftCardIdRef.current = selectedGiftCardIdRef.current === id ? 0 : id;
        syncGiftCardParams();
        rerender();
        void updateOrderCheck();
    };

    // 构造独立请求体，切回自购时仍可恢复地址与配送选项。
    const checkoutParams = () => {
        const data = checkoutDelivery({ ...formState, flowType: flowTypeRef.current }, giftMode.current);
        if (digitalCart(cartListDataRef.current)) {
            delete data.addressId;
            delete data.deliveryTimeSlot;
            data.deliveryType = 1;
        }
        return data;
    };

    /**
     * @description 获取订单结算信息
     * 包含商品列表、价格汇总、优惠券、配送选项等完整结算数据
     * O2O场景下会返回商城配送/到店自提/同城配送的商品分组
     */
    const getOrderInfo = async () => {
        try {
            syncGiftCardParams();
            const result: any = await getOrderCheckData(checkoutParams());

            const { cartList, total, couponList, tmplIds, item, useCouponIds, selectUserCouponIds, deliveryOption = {}, creditPaymentInfo: cpi } = result;
            // 可选礼品卡由 check 响应下发（原版口径，非单独调 myCards）
            availableGiftCardsRef.current = Array.isArray(result.availableGiftCards) ? result.availableGiftCards : [];
            if (item?.useGiftCardId !== undefined && flowTypeRef.current !== 12) {
                selectedGiftCardIdRef.current = Number(item.useGiftCardId || 0);
            }
            isOrderInfoLoadedRef.current = true;
            cartListDataRef.current = cartList;
            // 上游货源规格（我方新增）：异步拉取本单命中的上游规格，不阻断结算主流程
            void loadUpstreamSpecs(cartList);
            // 次卡下单阶段不强制要求联系人，联系人为空也不跳转联系人列表。
            if (reserveFlowType() === 9 && isUserPickupListEmptyRef.current && !isSubCardRef.current) {
                return redirect({
                    url: "/pages/store/contacts/list"
                });
            }
            // 周期购/次卡不去请求预约模板
            if (isReserve() && !isCycleBuy() && !isSubCardRef.current) {
                getStockCalendarData({
                    productId: cartList[0]?.carts[0]?.productId,
                    shopId: cartList[0]?.shopId,
                    skuId: cartList[0]?.carts[0]?.skuId
                });
            }

            if (item) {
                const currentShippingType = formState.shippingType;
                Object.assign(formState, item, { addressId: addressListRef.current[0]?.addressId, buyerNote: formState.buyerNote, giftMessage: formState.giftMessage });
                formState.shippingType = mergeShippingType(currentShippingType, item.shippingType);

                if (item.deliveryType) {
                    deliveryTypeRef.current = giftMode.current !== "self" ? 1 : item.deliveryType;

                    if (giftMode.current === "self" && !isSubCardRef.current && item.deliveryType === 3 && !checkLanLon() && reserveFlowType() !== 9) {
                        setShowAddressPop(true);
                    }
                }
            }

            if (deliveryOption && Object.keys(deliveryOption).length > 0) {
                if (deliveryOption.deliveryProducts && deliveryOption.deliveryProducts.length > 0 && isDeliveryAllowedByTab(1)) {
                    hasStoreDeliveryRef.current = true;
                }

                if (deliveryOption.pickupProducts && deliveryOption.pickupProducts.length > 0 && isDeliveryAllowedByTab(2)) {
                    hasPickupDeliveryRef.current = true;


                    storesRef.current = getOrderPickupParams(deliveryOption?.pickupProducts);
                    updateShippingType();
                }

                if (deliveryOption.shopDeliveryProducts && deliveryOption.shopDeliveryProducts.length > 0 && isDeliveryAllowedByTab(3)) {
                    hasLocalDeliveryRef.current = true;
                }

                shopDeliveryDataRef.current = deliveryOption?.shopDeliveryData;

                // 同城送达时段选项（我方新增，论坛帖 467744）
                applyDeliverySlotOptions(deliveryOption);
            }

            // 如果后端默认的 deliveryType 被当前 tab 过滤掉了，兜底切换到 tab 允许的第一个可选项
            if (digitalCart(cartList)) {
                deliveryTypeRef.current = formState.deliveryType = 1;
                setShowAddressPop(false);
            } else enforceTabDeliveryType();

            if (useCouponIds && useCouponIds.length > 0) {
                formState.useCouponIds = useCouponIds;
            }
            if (selectUserCouponIds && selectUserCouponIds.length > 0) {
                formState.selectUserCouponIds = selectUserCouponIds;
            }

            // 后端仅在同城配送/预约上门时返回配送规则，未返回时需清空，避免残留旧规则
            storeShippingRuleRef.current = total?.storeShippingRule ?? null;

            cartListDataRef.current = cartList;
            totalDataRef.current = total;
            productPresaleRef.current = (result as any)?.productPresale ?? null;
            couponListDataRef.current = couponList;
            tmplIdsDataRef.current = tmplIds;
            creditPaymentInfoRef.current = cpi ?? null;
            // 抽奖订单无可用积分
            availablePointsRef.current = formState.lotteryRecordId ? 0 : result.availablePoints;

            // 未保存地址时也允许用户先选送礼，自购在提交前校验地址。
            rerender();
        } catch (error: any) {
            if (error.message === "用户地址不存在") {
                const isLink = Taro.getStorageSync("link");
                if (giftMode.current === "self" && !isLink && reserveFlowType() !== 9 && !hasPickupDeliveryRef.current && !isSubCardRef.current) {
                    return redirect({
                        url: "/pages/address/list"
                    });
                }
                return;
            }
            console.error(error);
        } finally {
            setIsLoading(false);
            // 旧 watch(needOnlinePayment) 触发点：金额重算完成后同步直选渠道
            applyNeedOnlinePaymentWatch();
            // 旧 watch(isCycleBuy) 触发点
            applyCycleBuyWatch();
            rerender();
        }
    };

    const dateStockListRef = useRef<DateStockList[]>([]);
    const getStockCalendarData = async (params: StockCalendarParams) => {
        try {
            const result = await getStockCalendar(params);
            dateStockListRef.current = result.dateStockList;
            rerender();
        } catch (error) {
            console.error(error);
        }
    };

    /**
     * @description 更新商品附加服务选项
     * @param data 附加服务数据
     */
    const changeProductExtra = async (data: any) => {
        formState.productExtra = data;
        const result = await updateOrderCheck();
        if (result) {
            cartListDataRef.current = result.cartList;
            rerender();
        }
    };

    /**
     * @description 切换配送方式
     * @param val 配送方式：1-商城配送 2-门店自提 3-同城配送
     */
    const handleChangeDelivery = (val: number) => {
        formState.deliveryType = val;

        updateOrderCheck();
    };

    const hasStoreShippingRule = () => {
        // 配送规则仅适用于同城配送和预约上门，快递配送按运费模板计费不展示
        if (reserveFlowType() !== 10 && deliveryTypeRef.current !== 3) return false;
        const rule = storeShippingRuleRef.current as any;
        if (!rule) return false;
        if (Array.isArray(rule)) return rule.some((item) => !!item);
        if (typeof rule === "object") return Object.values(rule).some((item) => !!item);
        return false;
    };

    const handleShowShippingFee = () => {
        if (!hasStoreShippingRule()) return;
        setShowShippingFee(true);
    };

    /**
     * @description 更新订单结算数据
     * 切换配送方式、地址、支付方式等时重新计算订单金额
     */
    const updateOrderCheck = async () => {
        Taro.showLoading({
            title: t("加载中")
        });
        try {
            syncGiftCardParams();
            const result: any = await updateOrderCheckData(checkoutParams());
            if (Array.isArray(result.availableGiftCards)) {
                availableGiftCardsRef.current = result.availableGiftCards;
            }

            if (result.item) {
                const currentShippingType = formState.shippingType;
                Object.assign(formState, result.item, { addressId: addressListRef.current[0]?.addressId, buyerNote: formState.buyerNote, giftMessage: formState.giftMessage });
                formState.shippingType = mergeShippingType(currentShippingType, result.item.shippingType);
                deliveryTypeRef.current = giftMode.current !== "self" ? 1 : (result.item.deliveryType || deliveryTypeRef.current);
                if (digitalCart(result.cartList)) deliveryTypeRef.current = formState.deliveryType = 1;
                else enforceTabDeliveryType();

                if (!isSubCardRef.current && deliveryTypeRef.current === 3 && !checkLanLon()) {
                    setShowAddressPop(true);
                }
            }

            if (result.deliveryOption && Object.keys(result.deliveryOption).length > 0) {
                shopDeliveryDataRef.current = result.deliveryOption?.shopDeliveryData;

                // 同城送达时段选项（我方新增，论坛帖 467744）
                applyDeliverySlotOptions(result.deliveryOption);
            }

            // 切换配送方式后同步配送规则，快递配送（运费模板计费）不返回规则
            storeShippingRuleRef.current = result.total?.storeShippingRule ?? null;

            cartListDataRef.current = result.cartList;
            totalDataRef.current = result.total;
            productPresaleRef.current = (result as any)?.productPresale ?? productPresaleRef.current;
            // 抽奖订单无可用积分
            availablePointsRef.current = formState.lotteryRecordId ? 0 : result.availablePoints;
            return result;
        } catch (error: any) {
            showToast(error.message);
        } finally {
            Taro.hideLoading();
            // 旧 watch(needOnlinePayment) 触发点
            applyNeedOnlinePaymentWatch();
            rerender();
        }
    };

    /**
     * @description 更新优惠券使用状态并重新计算订单金额
     */
    const updateCoupon = async () => {
        Taro.showLoading({
            title: t("加载中")
        });
        try {
            const result: any = await updateCouponData(checkoutParams());

            couponListDataRef.current = result.couponList;
            totalDataRef.current = result.total;
            productPresaleRef.current = (result as any)?.productPresale ?? productPresaleRef.current;
            cartListDataRef.current = result.cartList;
            formState.useCouponIds = result.useCouponIds;
            formState.selectUserCouponIds = result.selectUserCouponIds;

            return result;
        } catch (error) {
            console.error(error);
        } finally {
            Taro.hideLoading();
            // 旧 watch(needOnlinePayment) 触发点
            applyNeedOnlinePaymentWatch();
            rerender();
        }
    };

    /**
     * @description 切换余额抵扣状态
     * @param status true-使用余额 false-不使用余额
     */
    const getBalanceStatus = async (status: boolean) => {
        if (changingMode || changingBalance || submitLoading) return;
        const previous = { useCredit: formState.useCredit, useBalance: formState.useBalance };
        setChangingBalance(true);
        if (status) {
            // 使用余额时：互斥关闭账期支付
            formState.useBalance = Number(userInfo.balance || 0);
            formState.useCredit = 0;
            // 旧版经 creditCardRef 置内部 isCredit 状态（与余额互斥），组件已随 B3-2b 就位
            if (creditCardRef.current) {
                creditCardRef.current.isCredit = false;
            }
        } else {
            formState.useBalance = 0;
        }
        const result = await updateOrderCheck();
        if (!result) {
            Object.assign(formState, previous);
            if (creditCardRef.current) creditCardRef.current.isCredit = !!previous.useCredit;
        }
        setChangingBalance(false);
    };

    /**
     * @description 账期支付使用状态变更回调（与余额互斥）
     */
    const getCreditStatus = async (status: boolean) => {
        const previous = { useCredit: formState.useCredit, useBalance: formState.useBalance };
        if (changingMode || changingBalance || submitLoading) {
            if (creditCardRef.current) creditCardRef.current.isCredit = !!previous.useCredit;
            return;
        }
        setChangingBalance(true);
        if (status) {
            formState.useCredit = 1;
            formState.useBalance = 0;
        } else {
            formState.useCredit = 0;
        }
        if (!(await updateOrderCheck())) {
            Object.assign(formState, previous);
            if (creditCardRef.current) creditCardRef.current.isCredit = !!previous.useCredit;
        }
        setChangingBalance(false);
    };

    /**
     * @description 判断提交按钮是否禁用
     * 检查：配送范围、配送方式、最低起送金额等
     */
    const submitDisabled = () => {
        if (isBeyondDelivery()) {
            return true;
        }

        const virtualOnly = digitalCart(cartListDataRef.current);
        if (!virtualOnly && !formState.shippingType) {
            return true;
        }

        // if (isReserve() && (!reserveInfo.productReservationTimeId || !reserveInfo.reservationDate)) {
        //     return true;
        // }

        for (const item of cartListDataRef.current) {
            if (!virtualOnly && item.noShipping === 0 && !formState.shippingType[item.shopId]) {
                return true;
            }
        }

        if (cartListDataRef.current.length > 0) {
            const index = cartListDataRef.current.findIndex((item) => item.isNotReachMinOrderAmount);
            if (index !== -1) {
                return true;
            }
        }

        return false;
    };

    const [submitLoading, setSubmitLoading] = useState(false);

    const submitBtnText = () => {
        if (Number(totalData?.balance) > 0 && !needOnlinePayment()) return "余额支付";
        if (productPresaleRef.current?.saleMode === 2) return "支付定金";
        if (needOnlinePayment() && formState.payTypeId === ONLINE_PAY_TYPE_ID && selectedPaymentTypeRef.current) return PAYMENT_TEXT_MAP[selectedPaymentTypeRef.current] || "立即支付";
        return "提交订单";
    };

    /**
     * 根据天数偏移获取对应的年月日
     * @param daysOffset 距今天的天数偏移（0=今天，1=明天，2=后天...）
     * @returns 年月日字符串，如 "2025-09-12"
     */
    function getDateYMD(daysOffset: number): string {
        const date = new Date();
        date.setDate(date.getDate() + daysOffset);

        const year = date.getFullYear();
        const month = (date.getMonth() + 1).toString().padStart(2, "0");
        const day = date.getDate().toString().padStart(2, "0");

        return `${year}-${month}-${day}`;
    }

    /**
     * @description 格式化提交数据
     * 根据不同配送方式处理表单数据：
     * - 门店自提(2)：删除地址ID，设置自提时间
     * - 商城配送(1)：清理自提相关字段
     * - 同城配送(3)：清空配送类型数据
     */
    const formatFormState = () => {
        formState.flowType = flowTypeRef.current;
        syncGiftCardParams();
        const shippingTypeEntries = Object.entries(formState.shippingType);
        const pickupFieldsToDelete = ["expectPickupTime", "pickupId", "pickupTitle", "pickupTime", "pickupDateType"] as const;

        if (deliveryTypeRef.current === 2) {
            delete formState.addressId;

            shippingTypeEntries.forEach(([key, shippingInfo]) => {
                if (isSubCardRef.current) {
                    pickupFieldsToDelete.forEach((field) => {
                        delete formState.shippingType[key][field];
                    });
                    formState.shippingType[key].typeName = "到店自提";
                    formState.shippingType[key].typeId = deliveryTypeRef.current;
                    return;
                }

                if (shippingInfo?.pickupTime) {
                    const pickupDateType = shippingInfo.pickupDateType ?? 0;
                    const dateYMD = getDateYMD(pickupDateType);
                    formState.shippingType[key].expectPickupTime = `${dateYMD} ${shippingInfo.pickupTime}`;
                }

                formState.shippingType[key].typeName = "到店自提";
                formState.shippingType[key].typeId = deliveryTypeRef.current;
            });
        } else if (deliveryTypeRef.current === 1) {
            shippingTypeEntries.forEach(([key]) => {
                pickupFieldsToDelete.forEach((field) => {
                    delete formState.shippingType[key][field];
                });
            });

            cartListDataRef.current.forEach((item) => {
                if (item.noShipping === 1) {
                    formState.shippingType[item.shopId] ??= { shopId: item.shopId, typeId: 0, typeName: "" };
                    formState.shippingType[item.shopId].typeName = "无需配送";
                }
            });
        } else if (deliveryTypeRef.current === 3) {
            formState.shippingType = {};
        }

        if (isReserve() && !isSubCardRef.current) {
            // 周期购 + 预约类型：不需要选择预约日期，仅需要预约时间段ID（以及 cycleOrderInfo.selectedTimeSlot）
            formState.productReservationTimeId = reserveInfo.productReservationTimeId;
            if (!isCycleBuy()) {
                formState.reservationDate = reserveInfo.reservationDate;
            } else {
                delete formState.reservationDate;
            }
        } else if (!isSubCardRef.current) {
            delete formState.productReservationTimeId;
            delete formState.reservationDate;
        }

        formState.deliveryType = deliveryTypeRef.current;

        // 同城送达时段（我方新增，论坛帖 467744）：非同城配送不带时段字段
        if (deliveryTypeRef.current !== 3) {
            delete formState.deliveryTimeSlot;
        }
    };

    /**
     * @description 验证配送方式和联系信息
     * 根据订单类型和配送方式检查必填信息：
     * - 预约到店服务(flowType=9)：需要联系人
     * - 预约上门服务(flowType=10)：需要收货地址
     * - 快递/同城配送：需要收货地址
     * - 门店自提：需要联系人、自提点
     * @returns 验证是否通过
     */
    /**
     * 校验失败时把视口滚到出问题卡片（此前只有预约分支有滚动定位，其余分支只弹 toast，
     * 用户在长结算页里要自己找哪一项没填）。沿预约分支的 selectorQuery 做法，
     * 并补上当前滚动偏移换算绝对位置（预约分支只用 data.top，长页深处会滚偏——此处修正，
     * 预约分支本体未动）；查不到节点时静默跳过，不影响 toast 提示本身。
     */
    const scrollToCheckoutCard = (selector: string) => {
        const query = Taro.createSelectorQuery();
        let currentScrollTop = 0;
        query.selectViewport().scrollOffset((res: any) => {
            currentScrollTop = res?.scrollTop ?? 0;
        });
        query
            .select(selector)
            .boundingClientRect((data: any) => {
                if (data) {
                    Taro.pageScrollTo({
                        scrollTop: Math.max(0, currentScrollTop + data.top - 64),
                        duration: 300
                    });
                }
            })
            .exec();
    };

    const validateDeliveryAndContact = (): boolean => {
        // 送礼物模式（我方新增）：无需买家收货地址/联系人，仅要求快递配送
        if (giftMode.current !== "self") {
            if (giftMode.current === "address" && !addressListRef.current[0]?.addressId) {
                showToast(t("请选择收礼人的地址"));
                Taro.pageScrollTo({ scrollTop: 0, duration: 300 });
                return false;
            }
            if (deliveryTypeRef.current !== 1) {
                Taro.showToast({
                    title: t("送礼物仅支持快递配送"),
                    icon: "none"
                });
                return false;
            }
            return true;
        }

        // 预约服务验证
        if (isReserve()) {
            if (reserveFlowType() === 9) {
                // 到店服务 - 需要联系人信息
                if (guestMode ? !pickupName.trim() || !/^\+?\d{7,15}$/.test(pickupMobile.trim()) : Object.keys(userPickupIfonRef.current).length === 0) {
                    Taro.showToast({
                        title: t("请选择联系人信息"),
                        icon: "none"
                    });
                    Taro.pageScrollTo({ scrollTop: 0, duration: 300 });
                    return false;
                }
            } else if (reserveFlowType() === 10) {
                // 上门服务 - 需要收货地址
                if (addressListRef.current.length === 0) {
                    Taro.showToast({
                        title: t("请选择收货地址"),
                        icon: "none"
                    });
                    Taro.pageScrollTo({ scrollTop: 0, duration: 300 });
                    return false;
                }
            }
            return true;
        }

        if (digitalCart(cartListDataRef.current)) return true;
        if (guestMode && cartListDataRef.current.every(shop => Number(shop.noShipping) === 1)) return true;
        // 普通订单配送方式验证
        switch (deliveryTypeRef.current) {
            case 1: // 快递配送
            case 3: // 同城配送
                if (addressListRef.current.length === 0) {
                    Taro.showToast({
                        title: t("请选择收货地址"),
                        icon: "none"
                    });
                    Taro.pageScrollTo({ scrollTop: 0, duration: 300 });
                    return false;
                }
                break;

            case 2: // 门店自提
                if (guestMode ? !pickupName.trim() || !/^\+?\d{7,15}$/.test(pickupMobile.trim()) : Object.keys(userPickupIfonRef.current).length === 0) {
                    Taro.showToast({
                        title: t("请选择联系人信息"),
                        icon: "none"
                    });
                    Taro.pageScrollTo({ scrollTop: 0, duration: 300 });
                    return false;
                }
                // 自提点未选择或不存在时拦截提交
                for (const item of cartListDataRef.current) {
                    const shippingInfo = formState.shippingType?.[item.shopId];
                    if (!shippingInfo?.pickupId || !shippingInfo?.pickupTitle) {
                        Taro.showToast({
                            title: t("请选择自提点"),
                            icon: "none"
                        });
                        scrollToCheckoutCard(".store-card");
                        return false;
                    }
                }
                break;
        }

        return true;
    };

    /** 送礼物开关（我方新增）：开启时切到快递配送，地址留待好友领取时填 */
    const personalDelivery = useRef(1);
    const preferredGiftMode = useRef<"link" | "address">("link");
    const selectGiftMode = async (next: GiftMode) => {
        if (next === giftMode.current || changingMode || changingBalance || submitLoading) return;
        const previous = { ...formState };
        const previousMode = giftMode.current;
        const previousDelivery = deliveryTypeRef.current;
        if (previousMode === "self") personalDelivery.current = previousDelivery;
        giftMode.current = next;
        formState.deliveryType = deliveryTypeRef.current = next === "self" ? personalDelivery.current : 1;
        if (next !== "self") setShowAddressPop(false);
        formState.addressId = addressListRef.current[0]?.addressId;
        setChangingMode(true);
        const result = await updateOrderCheck();
        if (!result) {
            Object.assign(formState, previous);
            giftMode.current = previousMode;
            deliveryTypeRef.current = previousDelivery;
        } else if (next !== "self") {
            preferredGiftMode.current = next;
        }
        setChangingMode(false);
    };

    /**
     * @description 提交订单入口
     * 校验配送方式、联系信息、支付方式后提交订单
     * 微信小程序需先请求订阅消息授权
     */
    const submit = async () => {
        if (submitLoading || changingMode || changingBalance || switchingPayment) return;
        if (guestMode && !payingRef.current && (
            !/^(?:\+?\d{7,15}|[^\s@]+@[^\s@]+\.[^\s@]+)$/.test(guestContact.trim()) ||
            !guestPassword.trim() || Array.from(guestPassword).length < 6
        )) {
            showToast(t("请填写有效的手机号或邮箱，并设置至少 6 位的查询密码"));
            scrollToCheckoutCard(".checkout-buyer");
            return;
        }
        if (giftMode.current === "address" && Array.from(checkoutParams().buyerNote).length > 250) {
            showToast(t("送礼标记、赠言与备注合计不能超过250字，请缩短后再提交"));
            return;
        }
        // 支付流程已发起（跳转前），禁止重复提交；已建单则转到收银台重新支付
        if (payingRef.current) {
            goPendingCashier();
            return;
        }

        if (!digital && giftMode.current === "self" && !isSubCardRef.current && deliveryTypeRef.current === 3 && !checkLanLon()) {
            setShowAddressPop(true);
            return;
        }

        // 验证配送方式和联系信息
        if (!validateDeliveryAndContact()) {
            return;
        }

        // 同城送达时段必选（我方新增，论坛帖 467744）：店铺开启时段
        // 选择时未选不可提交（后端逐店同口径强校验，此处先行拦截）
        if (
            !digital && giftMode.current === "self" &&
            deliveryTypeRef.current === 3 &&
            deliverySlotDaysRef.current.length > 0 &&
            !formState.deliveryTimeSlot
        ) {
            scrollToCheckoutCard(".store-card");
            return Taro.showToast({
                title: t("请选择送达时间"),
                icon: "none"
            });
        }

        if (formState.payTypeId === 0 || (formState.payTypeId === 3 && !channels.includes("offline"))) {
            scrollToCheckoutCard(".checkout-payment");
            return Taro.showToast({
                title: t("请选择付款方式"),
                icon: "none"
            });
        }

        if (submitDisabled()) {
            return;
        }

        // 预约到店/上门：非周期购且非次卡才需要选择预约日期+时间段
        if (!isCycleBuy() && !isSubCardRef.current && isReserve() && (reserveInfo.productReservationTimeId === 0 || !reserveInfo.reservationDate)) {
            // 显示错误提示
            showReserveErrorRef.current = true;
            // 滚动到对应位置
            const query = Taro.createSelectorQuery();
            query
                .select(".store-card")
                .boundingClientRect((data: any) => {
                    if (data) {
                        Taro.pageScrollTo({
                            scrollTop: data.top,
                            duration: 300
                        });
                    }
                })
                .exec();
            return Taro.showToast({
                title: t("请选择预约时间"),
                icon: "none"
            });
        }

        // 上游规格（我方新增）：buff 表单校验（immediate 必填；link 付款后填写）
        for (const { spec } of digital && sendingGift ? [] : upstreamCartRows()) {
            if (spec.fulfillmentType !== "buff") continue;
            const schema = parseFormSchema(spec.formSchema);
            if (!schema) continue;
            const entered = upstreamFormValuesRef.current[Number(spec.bindingId)];
      if (spec.fulfillmentMode === 'link' && (!schema.modes?.includes('before') ||
          !schema.fields.some(field => String(entered?.[field.key] ?? '').trim()))) continue;
      const error = validateUpstreamForm(entered, schema);
            if (error) {
                return Taro.showToast({ title: `「${spec.displayName}」${error}`, icon: "none" });
            }
        }
        // 上游规格下单前实时查库存，无货拦截
        if (upstreamCartRows().length) {
            try {
                const soldOut = await findSoldOutSpecs(upstreamCartRows().map((row) => row.spec));
                if (soldOut.length) {
                    return Taro.showToast({ title: t("以下规格已无货，无法下单：{0}", { 0: soldOut.join("、") }), icon: "none" });
                }
            } catch {
                /* 查库存失败不阻断下单，后端提交时仍会校验 */
            }
        }

        formatFormState();

        setSubmitLoading(true);
        // #ifdef MP-WEIXIN → Taro: weapp 小程序调用订阅消息需要授权模板
        if (process.env.TARO_ENV === "weapp") {
            Taro.requestSubscribeMessage({
                tmplIds: tmplIdsDataRef.current,
                complete: () => {
                    submitOrder();
                }
            } as any).catch(() => {});
        } else {
            submitOrder();
        }
    };

    /**
     * @description 执行订单提交
     * 根据返回类型跳转不同页面：
     * - returnType=2 且有拼团ID：跳转拼团详情
     * - returnType=2 无拼团：跳转支付成功页
     * - 其他：跳转支付页
     * 特殊错误处理：5002-需绑定微信，5003-预约时间已满
     */
    const submitOrder = async () => {
        try {
            const upstreamForms = digital && sendingGift ? [] : buildUpstreamForms();
            const result = await orderSubmit({
                ...(guestMode ? { guest: { contact: guestContact, password: guestPassword },
                    pickupContactName: pickupName.trim(), pickupContactMobile: pickupMobile.trim(),
                    pickupId: Object.values(formState.shippingType).find(item => item.pickupId)?.pickupId
                } : {}),
                ...checkoutParams(),
                deliveryType: digital || giftMode.current !== "self" ? 1 : deliveryTypeRef.current,
                useBalance: Number(totalDataRef.current?.balance || 0),
                // 上游 buff 表单（我方新增）：按 bindingId 塞入 OrderCreateDTO.upstreamForms
                ...(upstreamForms.length ? { upstreamForms } : {}),
                idempotencyKey: idempotencyKeyRef.current
            });
            if (result.returnType === 2) {
                // 如果有拼团记录id，则跳转到拼团详情页
                if (result.grouponPromotionRecordId) {
                    redirect({
                        url: `/pages/product/groupBuying?grouponPromotionRecordId=${result.grouponPromotionRecordId}`,
                        mode: "redirectTo"
                    });
                } else {
                    redirect({
                        url: `/pages/order/payStatus?id=${result.orderId}`,
                        mode: "redirectTo"
                    });
                }
            } else if (needOnlinePayment() && formState.payTypeId === ONLINE_PAY_TYPE_ID && selectedPaymentTypeRef.current) {
                // 直选在线渠道：建单成功后直接发起支付，不再经支付页选择渠道
                await handleDirectPay(result.orderId);
            } else {
                // 线下支付/货到付款/渠道列表降级：走支付页原流程
                redirect({
                    url: `/pages/order/pay?orderId=${result.orderId}`,
                    mode: "redirectTo"
                });
            }
        } catch (error: any) {
            console.error(error);

            if (!guestMode && configXClientType === "wechat" && error.code === 5002) {
                Taro.setStorageSync("bindWechatFlowType", flowTypeRef.current);
                return redirect({
                    url: `/pages/user/profile/index?bindWechat=true&flowType=${flowTypeRef.current}`
                });
            } else if (error.code === 5003) {
                showToast(error.message);
                reserveInfo.productReservationTimeId = 0;
                reserveInfo.reservationDate = "";
                // 旧 watch(reserveInfo) 触发点：重置预约选择后清除错误提示
                applyReserveInfoWatch();
                getOrderInfo();
            } else {
                showToast(error.message || error.msg || t("下单失败"));
                if (guestMode) return;

                setTimeout(() => {
                    redirect({
                        url: `/pages/cart/index`,
                        mode: "redirectTo"
                    });
                }, 1500);
            }
        } finally {
            setSubmitLoading(false);
        }
    };

    const { startPay, stopPolling } = usePayment();

    /** 下单幂等键（我方新增）：进入结算页生成一次，本页内所有提交共用；
     * 建单成功后页面即跳转离开，天然换键；失败重试同键不会重复建单 */
    const idempotencyKeyRef = useRef(newIdempotencyKey());
    /** 支付中标记：页内收银台弹层关闭会触发 onShow，此时购物车已被下单清空，需跳过结算数据重拉 */
    const payingRef = useRef(false);
    /** 直选支付已创建的待支付订单，取消支付后用于进入收银台 */
    const pendingCashierOrderIdRef = useRef<number | null>(null);

    /**
     * @description 判断当前渠道能否在本页内直接拉起收银台（弹层 / JSAPI）
     * 否则为整页跳转型渠道（H5 支付宝表单、H5 微信 mweb、PayPal 等），需经收银台页中转发起
     */
    const inlineCapable = () => {
        const client = useConfigStore.getState().XClientType;
        const type = selectedPaymentTypeRef.current;
        if (client === "miniProgram") return type === "wechat" || type === "yunpayWechat";
        if (client === "app") return type === "wechat" || type === "alipay";
        if (client === "wechat") return type === "wechat" || type === "yunpayWechat";
        return false;
    };

    /** 生成收银台地址，并保留用户本次选择的支付渠道 */
    const getCashierUrl = (orderId: number, paymentType = "") => {
        const paymentTypeQuery = paymentType ? `&paymentType=${encodeURIComponent(paymentType)}` : "";
        return `/pages/order/cashier?orderId=${orderId}&from=settle${paymentTypeQuery}`;
    };

    const goPendingCashier = () => {
        if (!pendingCashierOrderIdRef.current) return;
        redirect({
            url: getCashierUrl(pendingCashierOrderIdRef.current, selectedPaymentTypeRef.current),
            mode: "redirectTo"
        });
    };

    /** 支付平台可能直接返回收银台，发起前先写入与收银台约定的渠道缓存 */
    const cacheCashierPaymentType = (orderId: number, paymentType: string) => {
        Taro.setStorageSync("cashierPaymentSelection", { orderId, paymentType, ts: Date.now(), entryFrom: "settle" });
    };

    /**
     * @description 直选支付：订单创建成功后发起支付
     * - 页内拉起型渠道（小程序/App/公众号）：本页直接拉起收银台并轮询，取消/失败/超时落到收银台页可重新支付
     * - 整页跳转型渠道（H5 浏览器）：当前页直接跳转支付网站，返回结算页时由 onShow / pageshow 转到收银台页
     */
    const handleDirectPay = async (orderId: number) => {
        payingRef.current = true;
        pendingCashierOrderIdRef.current = orderId;
        const saleModeQuery = productPresaleRef.current?.saleMode === 2 ? "&saleMode=1" : "";
        const paymentType = selectedPaymentTypeRef.current;
        cacheCashierPaymentType(orderId, paymentType);

        // 整页跳转型渠道（H5 浏览器）：记录待支付订单，用户从支付网站返回结算页时转到收银台页
        if (!inlineCapable()) {
            Taro.setStorageSync("directPayPending", { orderId, paymentType, ts: Date.now() });
        }

        const launched = await startPay({
            orderId,
            paymentType,
            presaleInfo: productPresaleRef.current,
            // H5 微信用当前页跳转，避免开新窗口造成的中转观感
            h5WechatMode: "href",
            onSuccess: () => {
                Taro.removeStorageSync("cashierPaymentSelection");
                redirect({
                    url: `/pages/order/payStatus?id=${orderId}${saleModeQuery}`,
                    mode: "redirectTo"
                });
            },
            onFail: () => {
                // 页内拉起型渠道取消/失败：落到收银台页，可重新支付或放弃
                redirect({
                    url: getCashierUrl(orderId, paymentType),
                    mode: "redirectTo"
                });
            },
            onTimeout: () => {
                redirect({
                    url: getCashierUrl(orderId, paymentType),
                    mode: "redirectTo"
                });
            }
        });
        if (!launched) {
            // 创建支付单失败：订单已生成，去收银台页重试
            Taro.removeStorageSync("directPayPending");
            redirect({
                url: getCashierUrl(orderId, paymentType),
                mode: "redirectTo"
            });
        }
    };

    // #ifdef H5 → process.env.TARO_ENV === "h5"
    /**
     * @description 直选整页跳转支付后返回结算页的处理
     * 检测到待支付标记（10 分钟内有效）则转到收银台页，可重新支付/放弃
     * @returns 是否已发生跳转
     */
    const handleDirectPayReturn = (): boolean => {
        const pending = Taro.getStorageSync("directPayPending");
        if (pending && pending.orderId && Date.now() - pending.ts < 10 * 60 * 1000) {
            Taro.removeStorageSync("directPayPending");
            redirect({
                url: getCashierUrl(pending.orderId, pending.paymentType),
                mode: "redirectTo"
            });
            return true;
        }
        if (pending) Taro.removeStorageSync("directPayPending");
        return false;
    };

    // 整页跳转支付返回时页面多从 bfcache 恢复，不触发 onShow，需监听 pageshow/visibilitychange 兜底
    const onPageReturn = () => {
        handleDirectPayReturn();
    };
    const onVisibilityChange = () => {
        if (document.visibilityState === "visible") handleDirectPayReturn();
    };
    // #endif

    const creditCardRef = useRef<any>(null);

    /**
     * 显示toast提示
     * 旧 up-toast ref 实例 → Taro.showToast 等价封装（default 居中提示 1.5s）
     */
    const showToast = (message: string) => {
        Taro.showToast({
            title: message,
            duration: 1500,
            icon: "none"
        });
    };

    // ===================== 旧 onShow / onUnload 生命周期 =====================
    useDidShow(() => {
        // #ifdef H5
        if (process.env.TARO_ENV === "h5" && handleDirectPayReturn()) return;
        // #endif
        // 支付中触发的 onShow：购物车已被下单清空，跳过重拉，去向由支付回调/轮询决定
        if (payingRef.current) return;
        if (creditCardRef.current) {
            creditCardRef.current.isCredit = false;
        }
        formState.useCredit = 0;
        initPageData();
    });

    const initPageData = async () => {
        try {
            Taro.showLoading({
                title: t("加载中")
            });

            setIsLoading(true);
            isOrderInfoLoadedRef.current = false;

            let arr = [
                getAddressListData(),
                getPaymentTypeData(),
                getOnlinePaymentListData(),
                getShippingTypeData(),
                guestMode ? Promise.resolve() : userGetUserInfo(),
                getUserPickupListData()
            ];

            if (flowTypeRef.current !== 9 && flowTypeRef.current !== 10) {
                arr = [...arr, getShopPickupTplData()];
            }

            await Promise.all(arr);
            if (checkoutChannels(onlinePaymentListRef.current, paymentTypeListRef.current).some((code) => code !== "offline")) {
                formState.payTypeId = ONLINE_PAY_TYPE_ID;
            }
            await getOrderInfo();
            // 订单金额完成重算后，再为需要支付的订单默认选中第一个在线渠道
            if (needOnlinePayment() && formState.payTypeId === ONLINE_PAY_TYPE_ID && !selectedPaymentTypeRef.current && onlinePaymentListRef.current.length > 0) {
                selectedPaymentTypeRef.current = onlinePaymentListRef.current[0];
            }
        } catch (error: any) {
            console.error(error);
            showToast(error.message);
            setTimeout(() => {
                redirect({
                    url: `/pages/cart/index`,
                    mode: "redirectTo"
                });
            }, 1500);
        } finally {
            Taro.hideLoading();
        }
    };

    const deliveryTypeRef = useRef<number>(1); // 1 快递配送 2 门店自提
    const deliveryType = deliveryTypeRef.current;

    const storesRef = useRef<any>(null);

    // ===================== 旧 onLoad =====================
    // 路由参数在首次渲染前解析（对应旧 onLoad 时机），保证 initPageData 前(flowType 等)已就位
    const routerParams = useRouter().params;
    const onLoadParsedRef = useRef(false);
    if (!onLoadParsedRef.current) {
        onLoadParsedRef.current = true;
        const options: any = routerParams;

        if (options) {
            if (options.id) {
                formState.shopId = Number(options.id);
            }

            if (options.flowType && Number.isInteger(Number(options.flowType))) {
                flowTypeRef.current = Number(options.flowType);
                // 如果是12则是礼品卡流程
                if (flowTypeRef.current == 12) {
                    useGiftCardRef.current = true;
                }
            }

            if (options.giftCardSn) {
                giftCardSnRef.current = String(options.giftCardSn);
            }

            if (options.stores) {
                storesRef.current = JSON.parse(decodeURIComponent(options.stores));
                deliveryTypeRef.current = 2;
            }

            if (options.deliveryType) {
                formState.deliveryType = Number(options.deliveryType);
            }
            // 门店点单页堂食模式（帖 127834）：预填买家备注「堂食」，用户可改；
            // 履约仍走到店自提（deliveryType=2 + tabDeliveryTypes=1 锁定）。
            if (options.orderMode === "dinein" && !formState.buyerNote) {
                formState.buyerNote = "堂食";
            }
            if (options.lotteryRecordId) {
                formState.lotteryRecordId = options.lotteryRecordId;
            }
            if (options.tabDeliveryTypes) {
                tabDeliveryTypesRef.current = String(options.tabDeliveryTypes)
                    .split(",")
                    .map((v: string) => Number(v))
                    .filter((v: number) => Number.isFinite(v));
            }
        }
    }

    // 旧 onLoad 中的全局事件注册（uni.$on → Taro.eventCenter.on）
    useEffect(() => {
        const refreshAddress = async (selectedId?: unknown) => {
            // 批次B：地址列表页结算选址只回传 id（本地态），不落库；
            // 显式同步 region store，保证 getAddressListData 精确匹配。
            const id = Number(selectedId) || 0;
            if (id > 0) {
                useRegionStore.getState().setCurrentSelectedAddressId(id);
            }
            await getAddressListData();
            updateOrderCheck();
        };
        const refreshUserPickup = () => {
            getUserPickupListData();
        };
        const refreshStorePickup = async (data: any) => {
            storesRef.current = data;
            updateShippingType();
            rerender();
        };
        Taro.eventCenter.on("refreshAddress", refreshAddress);
        Taro.eventCenter.on("refreshUserPickup", refreshUserPickup);
        Taro.eventCenter.on("refreshStorePickup", refreshStorePickup);

        // #ifdef H5
        if (process.env.TARO_ENV === "h5") {
            window.addEventListener("pageshow", onPageReturn);
            document.addEventListener("visibilitychange", onVisibilityChange);
        }
        // #endif

        // 旧 onBeforeUnmount
        return () => {
            Taro.removeStorageSync("link");
            Taro.eventCenter.off("refreshAddress");
            Taro.eventCenter.off("refreshUserPickup");
            Taro.eventCenter.off("refreshStorePickup");
            stopPolling();
            // #ifdef H5
            if (process.env.TARO_ENV === "h5") {
                window.removeEventListener("pageshow", onPageReturn);
                document.removeEventListener("visibilitychange", onVisibilityChange);
            }
            // #endif
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // 监听预约时间选择，选择后清除错误提示（旧 watch(reserveInfo)；重置/选择后手动调用）
    const applyReserveInfoWatch = () => {
        if (Number(reserveInfo.productReservationTimeId) > 0 && (reserveInfo.reservationDate || isCycleBuy())) {
            showReserveErrorRef.current = false;
            rerender();
        }
    };

    // 周期购场景不展示预约选择块，避免遗留错误提示（旧 watch(isCycleBuy)；周期购配置就位后手动调用）
    const applyCycleBuyWatch = () => {
        if (isCycleBuy()) {
            showReserveErrorRef.current = false;
        }
    };

    const digital = digitalCart(cartListData);
    const restriction = giftRestriction(cartListData, {
        express: isDeliveryAllowedByTab(1) && (hasStoreDelivery || (!hasLocalDelivery && !hasPickupDelivery)),
        special: isCycleBuy() || isSubCard || isReserve() || useGiftCardRef.current || Number(formState.lotteryRecordId) > 0,
        presale: Number(productPresale?.saleMode) > 0
    });
    const linkRestricted = Number((totalData as any)?.discountProductPromotionAmount) > 0 ||
        Number((totalData as any)?.discountSeckillAmount) > 0 || cartListData.some((shop) => shop.gift?.length);
    const giftReason = restriction || (digital && (Number((totalData as any)?.discountSeckillAmount) > 0 || cartListData.some(shop => shop.gift?.length)) ? "当前活动不支持虚拟送礼" : "");
    // 首次取得购物车和可用配送方式后，沿用结算页的送礼校验与金额重算。
    const pendingGift = useRef(routerParams.giftMode === "gift");
    useEffect(() => {
        if (!pendingGift.current || isLoading || !isOrderInfoLoadedRef.current || !cartListData.length) return;
        pendingGift.current = false;
        if (giftReason) {
            showToast(t(giftReason));
            return;
        }
        void selectGiftMode(digital ? "link" : linkRestricted ? "address" : "link");
    }, [isLoading, cartListData, giftReason, linkRestricted]);

    const channels = checkoutChannels(onlinePaymentList, paymentTypeList);
    const count = totalData?.totalCount ?? cartListData.reduce((sum, shop) =>
        sum + shop.carts.reduce((n, item) => n + Number(item.quantity), 0), 0);

    return (
        <TigLayout title={t("确认订单")} needSafeBottom={false}>
            <View className="checkout-page">
                <View className="checkout-destination">
                    {!isLoading && cartListData.length > 0 && (
                        <View className="checkout-tabs">
                            <View className={`checkout-tab ${!sendingGift ? "selected" : ""}`} onClick={() => selectGiftMode("self")}>
                                {t("立即购买")}
                            </View>
                            <View className={`checkout-tab ${sendingGift ? "selected" : ""}`} onClick={() => giftReason ? showToast(t(giftReason)) : selectGiftMode(digital ? "link" : linkRestricted ? "address" : preferredGiftMode.current)}>
                                <Text className="checkout-gift-icon">🎁</Text>{t("送给TA")}
                            </View>
                        </View>
                    )}
                    {!isLoading && sendingGift && digital && (
                        <View className="checkout-gift">
                            <View>{t("付款后分享链接或二维码，好友登录或以游客身份领取。仅收礼人可查看内容。")}</View>
                            <Input className="checkout-gift-note" maxlength={200} value={formState.giftMessage || ""}
                                placeholder={t("写一句祝福，送给 TA（选填）")}
                                onInput={e => { formState.giftMessage = e.detail.value; rerender(); }} />
                        </View>
                    )}
                    {!isLoading && sendingGift && !digital && (
                        <View className="checkout-gift">
                            <View className="checkout-gift-methods">
                                <View className={`gift-method ${giftMode.current === "address" ? "active" : ""}`} onClick={() => selectGiftMode("address")}>
                                    {t("我填地址")}
                                </View>
                                <View className={`gift-method ${giftMode.current === "link" ? "active" : ""}`} onClick={() => linkRestricted ? showToast(t("活动订单仅支持自己填写收礼地址")) : selectGiftMode("link")}>
                                    {t("生成链接，好友填写")}
                                </View>
                            </View>
                            {giftMode.current === "address" ? (
                                <>
                                    <AddressInfo data={addressList[0]} />
                                    <View>{t("请确认收礼人地址。商家将直接发货，赠言随订单备注发送给商家。")}</View>
                                </>
                            ) : (
                                <View>{t("付款后，在订单详情生成领取链接并发给好友。好友填写地址后，商家发货。")}</View>
                            )}
                            <Input className="checkout-gift-note" value={formState.giftMessage || ""} maxlength={200}
                                placeholder={t("写一句赠言（选填）")}
                                onInput={(e) => { formState.giftMessage = e.detail.value; rerender(); }} />
                        </View>
                    )}
                    {!isLoading && !sendingGift && !digital && (!guestMode || cartListData.some(shop => Number(shop.noShipping) !== 1)) &&
                        (isSubCard ? (
                            <AddressInfo data={addressList[0]} />
                        ) : !canChangeDelivery() ? (
                            hasPickupDelivery || reserveFlowType() === 9 ? (
                                guestMode ? null : <PickupUserCard userPickupIfon={userPickupIfon} borderRadius="0 0 12rpx 12rpx" />
                            ) : (
                                ((hasStoreDelivery || cartListData.some((shop) => Number(shop.noShipping) === 0) || reserveFlowType() === 10 || hasLocalDelivery) && <AddressInfo data={addressList[0]} />)
                            )
                        ) : (
                            <DeliveryTypeCard
                                guestMode={guestMode}
                                deliveryType={deliveryType}
                                onDeliveryTypeChange={(val: number) => {
                                    deliveryTypeRef.current = val;
                                    rerender();
                                }}
                                hasLocalDelivery={hasLocalDelivery}
                                hasPickupDelivery={hasPickupDelivery}
                                hasStoreDelivery={hasStoreDelivery}
                                getAddressInfo={addressList[0] || {}}
                                shopIds={cartListData.map((item: any) => Number(item.shopId)).filter((id: number) => Number.isFinite(id) && id >= 0)}
                                userPickupIfon={userPickupIfon}
                                onChange={handleChangeDelivery}
                            />
                        ))}

                </View>

                {/* 仅用于校验失败时滚动定位，间距由各店铺卡片提供。 */}
                <View className="store-card">
                    <StoreCard
                        shippingType={formState.shippingType}
                        onShippingTypeChange={(val: any) => {
                            formState.shippingType = val;
                            rerender();
                        }}
                        cartList={cartListData}
                        shippingTypeList={shippingTypeData}
                        isGiftOrder={sendingGift}
                        presaleInfo={productPresale}
                        total={totalData}
                        deliveryType={deliveryType}
                        onChange={updateOrderCheck}
                        onChangeProductExtra={changeProductExtra}
                    />
                </View>

                <Remark
                    value={formState.buyerNote}
                    onValueChange={(val: string) => {
                        formState.buyerNote = val;
                        rerender();
                    }}
                />

                {/* 上游 buff 规格表单（我方新增）：immediate 必填；link 可留空稍后凭履约链接填。
                    stock 型无表单，不渲染本区。 */}
                {!(digital && sendingGift) && upstreamCartRows()
                    .filter(({ spec }) => spec.fulfillmentType === "buff" && parseFormSchema(spec.formSchema))
                    .map(({ spec, productName }) => {
                        const schema = parseFormSchema(spec.formSchema)!;
                        const bindingId = Number(spec.bindingId);
                        const isLink = spec.fulfillmentMode === "link";
                        return (
                            <View className="um-inline-d5725f95"
                                key={bindingId}
                            >
                                <Text className="um-inline-9979c5a4" >
                                    {t("履约信息")}：{spec.displayName}
                                    {productName ? (
                                        <Text className="um-inline-fe0c4955" > {productName}</Text>
                                    ) : null}
                                </Text>
                                {isLink ? (
                                    <Text className="um-inline-031fad86" >
                                        {schema.modes?.includes('before') ? t('可现在填写，也可付款后补填。已填完无需重复提交。') : schema.timing === 'after' ? t("付款后请在订单详情中填写。") : t("付款后将生成履约链接，也可在订单详情中打开。")}
                                    </Text>
                                ) : null}
                                {(!isLink || schema.modes?.includes('before')) && <UpstreamForm
                                    schema={schema}
                                    values={upstreamFormValuesRef.current[bindingId] || emptyFormValues(schema)}
                                    onChange={(next) => {
                                        upstreamFormValuesRef.current[bindingId] = next;
                                        rerender();
                                    }}
                                />}
                            </View>
                        );
                    })}

                {/* 同城送达时段选择（我方新增，论坛帖 467744）：仅同城配送且涉单店铺
                    开启时段选择时展示；整单选一个时段（日期 + 时段两级），约满/已截单
                    时段置灰不可选，未选不可提交（submit 同口径拦截，后端逐店强校验） */}
                {deliveryTypeRef.current === 3 &&
                    !digital && giftMode.current === "self" &&
                    deliverySlotDaysRef.current.length > 0 &&
                    (() => {
                        const days = deliverySlotDaysRef.current;
                        const activeDate = days.some((d: any) => d.date === deliverySlotDateRef.current)
                            ? deliverySlotDateRef.current
                            : days[0].date;
                        const activeDay = days.find((d: any) => d.date === activeDate) || days[0];
                        const sel = formState.deliveryTimeSlot;
                        return (
                            <View className="um-inline-b4cbf456"
                            >
                                <Text className="um-shared-f24b38a6" >{t("送达时间")}</Text>
                                <View className="um-inline-9e5d1d96" >
                                    {days.map((day: any) => {
                                        const active = day.date === activeDate;
                                        return (
                                            <View className="um-inline-b6ea527a"
                                                key={day.date}
                                                onClick={() => {
                                                    deliverySlotDateRef.current = day.date;
                                                    rerender();
                                                }}
                                                style={{ background: active ? "#65c4aa" : "#f2f3f5" }}
                                            >
                                                <Text className="um-inline-bd7b2934" style={{ color: active ? "#fff" : "#333" }}>
                                                    {day.dateLabel} {day.date.slice(5)}
                                                </Text>
                                            </View>
                                        );
                                    })}
                                </View>
                                <View className="um-inline-ed553b6a" >
                                    {(activeDay.slots || []).map((slot: any) => {
                                        const disabled = slot.full || slot.available === false;
                                        const selected = !!sel && sel.date === activeDate && sel.start === slot.start && sel.end === slot.end;
                                        return (
                                            <View className="um-inline-66218691"
                                                key={`${slot.start}-${slot.end}`}
                                                onClick={() => {
                                                    if (disabled) return;
                                                    formState.deliveryTimeSlot = { date: activeDate, start: slot.start, end: slot.end };
                                                    rerender();
                                                }}
                                                style={{ border: selected ? convertInlineRpx("2rpx solid #65c4aa") : convertInlineRpx("2rpx solid #eeeeee"), background: selected ? "#eefaf5" : disabled ? "#f7f7f7" : "#fff" }}
                                            >
                                                <Text className="um-inline-bd7b2934" style={{ color: disabled ? "#bbbbbb" : selected ? "#1a9e78" : "#333333" }}>
                                                    {slot.label}
                                                    {slot.full
                                                        ? ` ${t("已约满")}`
                                                        : slot.available === false
                                                          ? ` ${t("已截单")}`
                                                          : slot.remaining != null
                                                            ? ` ${t("剩")}${slot.remaining}`
                                                            : ""}
                                                </Text>
                                            </View>
                                        );
                                    })}
                                </View>
                            </View>
                        );
                    })()}

                <TotalCard
                    total={totalData}
                    cartList={cartListData}
                    flowType={flowType}
                    deliveryType={deliveryType}
                    presaleInfo={productPresale}
                    cardConfig={cardConfigRef.current}
                    isSubCard={isSubCard}
                    hasShippingRule={hasStoreShippingRule()}
                    onShowShippingFee={handleShowShippingFee}
                    expanded={expanded || flowType === 12}
                    onToggle={() => setExpanded(!expanded)}
                >
                    {(showCouponCard() || showPointsCard() || showCreditCard() ||
                        (currentSystemMode() !== "mall" && availableGiftCardsRef.current.length > 0) || flowType === 12) && (
                        <View className="checkout-options">
                            {/* 礼品卡单选区（原版口径：单选一张、再点已选卡取消；可选卡来自 check 响应
                                availableGiftCards；flowType=12 时锁定 giftCardSn 对应卡不可改。
                                系统模式 mall 时普通结算不展示抵扣区，flowType=12 兑换流不受影响） */}
                            {(() => {
                                const cards = availableGiftCardsRef.current;
                                const locked = flowType == 12;
                                if (!locked && currentSystemMode() === "mall") return null;
                                if (!cards.length && !(locked && giftCardSnRef.current)) return null;
                                return (
                                    <View className="gift-card-select-card">
                                        <View className="gift-card-select-title">{t("礼品卡")}</View>
                                        {cards.map((card: any) => {
                                            const id = Number(card.giftCardsId || 0);
                                            const selected = locked
                                                ? !giftCardSnRef.current || card.giftCardSn === giftCardSnRef.current
                                                : selectedGiftCardIdRef.current === id;
                                            return (
                                                <View
                                                    key={id || card.giftCardSn}
                                                    className={`gift-card-row${selected ? " selected" : ""}`}
                                                    onClick={() => handleSelectGiftCard(card)}
                                                >
                                                    <View className={`gift-card-radio${selected ? " on" : ""}`} />
                                                    <View className="gift-card-main">
                                                        <View className="gift-card-name">{card.cardGroupName || t("礼品卡")}</View>
                                                        <View className="gift-card-sub">
                                                            {card.cardNumberMasked || card.cardNumber || ""}
                                                            {/* 余额/面额与 PC 结算页礼品卡选项标签同口径双段（formatDisplayPriceWithExact）：
                                                                触发缩写时「¥X万（¥精确）」，未触发回落原 ¥+原值拼接（逐字不变）；礼品卡为人民币计值，符号/币种固定 ¥/CNY */}
                                                            {card.balance !== undefined && card.balance !== null && card.balance !== ""
                                                                ? ` · ${t("余额")} ${formatDisplayPriceWithExact(Number(card.balance), "CNY", priceDisplay ?? DEFAULT_PRICE_DISPLAY, "¥") ?? `¥${card.balance}`}`
                                                                : card.faceAmount !== undefined && card.faceAmount !== null && card.faceAmount !== ""
                                                                  ? ` · ${t("面额")} ${formatDisplayPriceWithExact(Number(card.faceAmount), "CNY", priceDisplay ?? DEFAULT_PRICE_DISPLAY, "¥") ?? `¥${card.faceAmount}`}`
                                                                  : ""}
                                                            {card.scopeDesc ? ` · ${t(card.scopeDesc)}` : ""}
                                                        </View>
                                                    </View>
                                                    {locked ? <Text className="gift-card-locked">{t("本单锁定使用")}</Text> : null}
                                                </View>
                                            );
                                        })}
                                        {locked && !cards.length && giftCardSnRef.current ? (
                                            <View className="gift-card-row selected">
                                                <View className="gift-card-radio on" />
                                                <View className="gift-card-main">
                                                    <View className="gift-card-name">{t("礼品卡")}</View>
                                                </View>
                                                <Text className="gift-card-locked">{t("本单锁定使用")}</Text>
                                            </View>
                                        ) : null}
                                        {/* 适用范围提示（我方新增）：已选限定范围的卡但本单无适用商品/抵扣为 0 时
                                            明确告知，而非静默不可用 */}
                                        {!locked &&
                                        (() => {
                                            const sel = cards.find((c: any) => Number(c.giftCardsId || 0) === selectedGiftCardIdRef.current);
                                            if (!sel || Number(sel.scopeType || 0) === 0) return null;
                                            if (Number(totalData?.giftCardAmount || 0) > 0) return null;
                                            return (
                                                <View className="gift-card-scope-hint">
                                                    <Text>{t("所选礼品卡仅适用于指定范围，本单暂无适用商品，未抵扣")}</Text>
                                                </View>
                                            );
                                        })()}
                                    </View>
                                );
                            })()}

                            {showCouponCard() && (
                                <CouponInfo
                                    onUseCouponIdsChange={(ids: number[]) => {
                                        formState.useCouponIds = ids;
                                    }}
                                    onSelectUserCouponIdsChange={(ids: number[]) => {
                                        formState.selectUserCouponIds = ids;
                                    }}
                                    couponAmount={Number(totalData?.discountCouponAmount) ?? 0}
                                    couponList={couponListData}
                                    onChange={updateCoupon}
                                />
                            )}

                            {!guestMode && (showPointsCard() || showCreditCard()) && (
                                <View className="num-card">
                                    {showPointsCard() && (
                                        <PointsCard
                                            usePoint={formState.usePoint}
                                            onUsePointChange={(val: number) => {
                                                formState.usePoint = val;
                                            }}
                                            points={userInfo.points}
                                            availablePoints={availablePoints}
                                            pointsAmount={Number(totalData?.pointsAmount) ?? 0}
                                            onChange={updateOrderCheck}
                                        />
                                    )}
                                    {showCreditCard() && <CreditCard ref={creditCardRef} creditPaymentInfo={creditPaymentInfo} onSendCreditStatus={getCreditStatus} />}
                                </View>
                            )}

                        </View>
                    )}
                </TotalCard>

                {!isLoading && guestMode && <BuyerInfo contact={guestContact} password={guestPassword}
                    setContact={setGuestContact} setPassword={setGuestPassword} gift={sendingGift}>
                    {!sendingGift && !digital && (deliveryType === 2 || reserveFlowType() === 9) && <>
                        <Input className="buyer-pickup" value={pickupName} maxlength={50} placeholder={t("自提联系人")} onInput={e => setPickupName(e.detail.value)} />
                        <Input className="buyer-pickup" value={pickupMobile} maxlength={16} placeholder={t("自提联系人手机号")} onInput={e => setPickupMobile(e.detail.value)} />
                    </>}
                </BuyerInfo>}

                <View className="checkout-payment">
                    {!guestMode && showBalanceCard() && (
                        <BalanceCard
                            balance={userInfo.balance ?? 0}
                            balanceAmount={Number(totalData?.balance || 0)}
                            remaining={Number(payableAmount() || 0)}
                            disabled={changingMode || changingBalance || submitLoading}
                            onSendBalanceStatus={getBalanceStatus}
                        />
                    )}
                    {needOnlinePayment() && channels.length > 0 && (
                        <PaymentChannelList
                            value={formState.payTypeId === 3 ? "offline" : selectedPaymentType}
                            onValueChange={selectPayment}
                            paymentList={channels}
                            title="支付工具"
                        />
                    )}
                </View>
            </View>

            {isBeyondDelivery() && <View className="order-check-placeholder" />}

            <FixedPlaceholder height={178} backgroundColor="#fff">
                <View className="checkout-footer">
                    <View className="checkout-summary" onClick={() => { setExpanded(true); scrollToCheckoutCard(".total-card-box"); }}>
                        <Text>{t("明细")} <Text className="checkout-count">{t("共")}{count}{t("件商品")}</Text></Text>
                        <View className="checkout-summary-right">
                            {flowType === 3 && <Text>{totalData?.exchangePoints} {t(configIntegralName)} + </Text>}
                            <Text>{t(isPresaleDeposit() ? "定金" : Number(totalData?.balance) > 0 ? "剩余应付" : "应付")}</Text>
                            <FormatPrice withExact priceData={payableAmount()} fontStyle={{ fontSize: "28rpx" }} />
                            <View className="checkout-chevron" />
                        </View>
                    </View>
                    <TigButton shape="circle" disabled={!totalData || switchingPayment || changingMode || changingBalance || submitDisabled() || submitLoading}
                        loading={submitLoading} loadingText={t("提交中...")} onClick={submit}>
                        <Text>{t(submitBtnText())}</Text>
                        <FormatPrice withExact priceData={Number(totalData?.balance) > 0 && !needOnlinePayment() ? totalData?.balance : payableAmount()}
                            fontStyle={{ fontSize: "32rpx", fontWeight: "bold", color: "#fff" }} />
                        {sendingGift && <Text>{t("并送礼")}</Text>}
                    </TigButton>
                    {isBeyondDelivery() && (
                        <View className="checkout-range-tip">
                            <Text className="iconfont-h5" />
                            <Text>{t("已超出配送范围，请重新选择地址")}</Text>
                        </View>
                    )}
                </View>
            </FixedPlaceholder>

            <AddressPop show={showAddressPop} onShowChange={setShowAddressPop} onLink={handleLink} />

            <ShippingFeePop
                show={showShippingFee}
                onShowChange={setShowShippingFee}
                feeType={shippingFeeType()}
                storeShippingRule={storeShippingRule}
                cartList={cartListData}
            />
        </TigLayout>
    );
}
