import { convertInlineRpx } from "@/utils/inlineRpxH5";
import { useEffect, useRef, useState } from "react";
import { Input, Picker, Text, Textarea, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";

import TigImage from "@/components/tig/tig-image/TigImage";
import TigMediaUpload, { type MediaUploadItem } from "@/components/tig/tig-media-upload/TigMediaUpload";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import TigNumberBox from "@/components/tig/tig-number-box/TigNumberBox";
import FormatPrice from "@/components/format-price/FormatPrice";
import { applyShippingRefund, aftersalesUpdate, aftersalesViewRecord, getAftersalesConfig, getAftersalesEdit, getShippingRefundOptions, updateAfterSales } from "@/api/user/afterSale";
import { imageFormat, pickPic } from "@/utils/format";
import { t } from "@/utils/i18n";
import { usePageGuards } from "@/utils/pageMixin";

import "./edit.scss";

interface EditForm {
    items: { orderItemId: number; number: number; exchangeSkuId?: number }[];
    pics: MediaUploadItem[];
    orderId: number;
    aftersaleType: number;
    aftersaleReason: string;
    description: string;
    aftersaleId?: number;
}

/**
 * 售后申请/编辑页（自旧 pages/user/afterSale/edit.vue 移植）
 * - 支持新建售后申请（传 orderId 和可选 itemId）
 * - 支持编辑已有售后申请（传 aftersaleId）
 * - 选择退款方式、退款原因、填写问题描述、上传凭证
 * - 订单状态为待发货(orderStatus=1)时不显示退货退款选项
 */
export default function AfterSaleEdit() {
    usePageGuards();
    const router = useRouter();

    const orderIdRef = useRef<number | null>(null);
    const itemIdRef = useRef<number | null>(null);
    const aftersaleIdRef = useRef<number | null>(null);
    const orderRef = useRef<any>({});

    const [infoData, setInfoData] = useState<{ list: any[]; order: any }>({
        list: [],
        order: {}
    });
    const infoRef = useRef(infoData);
    infoRef.current = infoData;

    const [form, setForm] = useState<EditForm>({
        items: [],
        pics: [],
        orderId: 0,
        aftersaleType: 0,
        aftersaleReason: "",
        description: ""
    });
    const formRef = useRef(form);
    formRef.current = form;

    const patchForm = (patch: Partial<EditForm>) => {
        formRef.current = { ...formRef.current, ...patch };
        setForm(formRef.current);
    };
    const patchInfo = (patch: Partial<{ list: any[]; order: any }>) => {
        infoRef.current = { ...infoRef.current, ...patch };
        setInfoData(infoRef.current);
    };

    const [aftersaleTypeList, setAftersaleTypeList] = useState<any[]>([]);
    const [aftersaleReasonList, setAftersaleReasonList] = useState<any[]>([]);
    const [afterSalesReasonEnabled, setAfterSalesReasonEnabled] = useState(false);
    const [aftersaleTypeIndex, setAftersaleTypeIndex] = useState<number | null>(null);
    const [aftersaleReasonIndex, setAftersaleReasonIndex] = useState<number | null>(null);
    const [fileLists, setFileLists] = useState<MediaUploadItem[]>([]);
    /** 单独退运费（v6.0.1）：options available 且额度>0 才显，开关关/无额度不显 */
    const [shippingCap, setShippingCap] = useState(0);
    const [shippingAmount, setShippingAmount] = useState("");
    const [shippingSubmitting, setShippingSubmitting] = useState(false);

    /**
     * 预约上门订单判断（用于将“上门服务费”合并到单品回显价格中）
     */
    const isReserveOrder = (() => {
        const order: any = infoRef.current?.order || {};
        const orderType = Number(order?.orderType ?? 0);
        const isReservationHome = Boolean(order?.isReservationHome);
        return isReservationHome || orderType === 9 || orderType === 10;
    })();

    /**
     * 上门服务费金额（项目内其它页面以 shippingFee 作为上门服务费字段）
     */
    const visitFeeAmount = Number(infoRef.current?.order?.shippingFee ?? 0);

    /**
     * 获取商品显示价格
     * @param item 商品信息
     * @returns 商品显示价格（商品价格 + 附加价 + 上门服务费分摊单价）
     */
    const getDisplayPrice = (item: any) => {
        const orderItems = infoRef.current?.order?.items || [];
        const matched = orderItems.find((orderItem: any) => {
            return orderItem?.itemId === item?.itemId || orderItem?.orderItemId === item?.orderItemId || orderItem?.skuId === item?.skuId;
        });
        const rawExtraSkuData = matched?.extraSkuData ?? item?.extraSkuData ?? [];
        let extraSkuData = rawExtraSkuData;
        if (typeof rawExtraSkuData === "string") {
            try {
                extraSkuData = JSON.parse(rawExtraSkuData);
            } catch {
                extraSkuData = [];
            }
        }
        if (!Array.isArray(extraSkuData)) {
            extraSkuData = [];
        }
        const extraPrice = extraSkuData.reduce((sum: number, extra: any) => {
            const raw = extra?.totalAttrPrice ?? extra?.attrPrice ?? 0;
            return sum + Number(raw || 0);
        }, 0);

        // 上门服务费为“订单级”费用：按商品数量均摊到单品单价，避免多商品时每行叠加导致金额翻倍
        let visitFeeSharePerUnit = 0;
        if (isReserveOrder && visitFeeAmount > 0) {
            const list: any[] = infoRef.current?.list || [];
            const totalQty = list.reduce((sum, it) => {
                const qty = Number(it?.quantity ?? it?.canApplyQuantity ?? it?.number ?? 0);
                return sum + (Number.isFinite(qty) ? qty : 0);
            }, 0);
            if (totalQty > 0) {
                visitFeeSharePerUnit = visitFeeAmount / totalQty;
            }
        }

        return Number(item?.price || 0) + extraPrice + visitFeeSharePerUnit;
    };

    const __getAftersalesEdit = async () => {
        Taro.showLoading({
            title: t("加载中")
        });
        try {
            if (orderIdRef.current) {
                const result = await getAftersalesEdit({
                    itemId: itemIdRef.current,
                    orderId: orderIdRef.current
                });
                const list = (result.list || []).map((item: any) => ({
                    ...item,
                    number: item.canApplyQuantity,
                    // 换货目标默认原规格（同 SKU 补发）
                    exchangeSkuId:
                        (item.exchangeSkus || []).find((s: any) => s.isOriginal)?.skuId ??
                        (item.exchangeSkus || [])[0]?.skuId
                }));
                orderRef.current = result.order || {};
                patchInfo({ list, order: result.order });
            }
        } catch (error) {
            console.error(error);
        } finally {
            Taro.hideLoading();
        }
    };

    /** 写入售后原因（后端按订单阶段返回已支付/已收货对应列表），已选原因不在新列表中时清空 */
    const applyAftersaleReasons = (result: any) => {
        const reasonList = Array.isArray(result.aftersaleReason) ? result.aftersaleReason : [];
        setAftersaleReasonList(reasonList);
        setAfterSalesReasonEnabled(Number(result.afterSalesReasonEnabled) === 1);
        const index = reasonList.findIndex((item: any) => item === formRef.current.aftersaleReason);
        setAftersaleReasonIndex(index >= 0 ? index : null);
        if (index < 0) patchForm({ aftersaleReason: "" });
    };

    /** 提交失败后按订单最新阶段刷新原因，应对后台改过列表或订单已变为已收货的情况 */
    const refreshAftersaleReasons = async () => {
        try {
            const result = await getAftersalesConfig({ orderId: orderIdRef.current });
            applyAftersaleReasons(result);
        } catch (error) {
            console.error(error);
        }
    };

    /**
     * 获取售后配置（退款方式和退款原因选项）
     * - 待发货订单(orderStatus=1)不显示退货退款(aftersaleType=1)选项
     */
    const __getAftersalesConfig = async () => {
        try {
            const result = await getAftersalesConfig({ orderId: orderIdRef.current });
            applyAftersaleReasons(result);
            const order = orderRef.current;
            const orderStatus = Number(order?.orderStatus);
            const isPickup = !!order?.isPickup;
            const typeList: any[] = [];
            Object.keys(result.aftersaleType).forEach((key) => {
                // 退货退款(1)/换货(3)限制：待发货订单 或 自提订单未完成提货时不可选（均需实物回寄）
                if ((Number(key) === 1 || Number(key) === 3) && (orderStatus === 1 || (isPickup && orderStatus <= 2))) {
                    return;
                } else {
                    typeList.push({
                        value: Number(key),
                        label: result.aftersaleType[key]
                    });
                }
            });
            setAftersaleTypeList(typeList);

            if (aftersaleIdRef.current) {
                setAftersaleTypeIndex(typeList.findIndex((item: any) => item.value === formRef.current.aftersaleType));
            }
        } catch (error) {
            console.error(error);
        }
    };

    const __getAftersalesDetail = async () => {
        try {
            const result = await aftersalesViewRecord(aftersaleIdRef.current!);
            // 换货编辑：从申请数据合并等价目标 SKU 清单（按 orderItemId 对齐）
            let detailList: any[] = result.aftersalesItems || [];
            const detailOrderId = result.orderId ?? result.orders?.orderId;
            if (detailOrderId) {
                try {
                    const applyData = await getAftersalesEdit({ orderId: detailOrderId });
                    const skusByItem = new Map<number, any[]>(
                        (applyData.list || []).map((d: any) => [d.itemId, d.exchangeSkus || []])
                    );
                    detailList = detailList.map((it: any) => ({
                        ...it,
                        exchangeSkus: skusByItem.get(it.orderItemId) || []
                    }));
                } catch (error) {
                    console.error(error);
                }
            }
            patchInfo({ list: detailList, order: result.orders });
            orderRef.current = result.orders || {};
            orderIdRef.current = result.orderId ?? result.orders?.orderId ?? orderIdRef.current;
            patchForm({
                aftersaleId: result.aftersaleId,
                description: result.description,
                aftersaleReason: result.aftersaleReason,
                aftersaleType: result.aftersaleType
            });
            const pics: MediaUploadItem[] = (Array.isArray(result.pics) ? result.pics : []).map((pic: any) => {
                if (typeof pic === "string") {
                    return {
                        url: imageFormat(pic),
                        picName: "",
                        picThumb: pic,
                        picUrl: pic
                    };
                }
                return {
                    ...pic,
                    url: imageFormat(pic?.picThumb || pic?.picUrl || ""),
                    picName: pic?.picName,
                    picThumb: pic?.picThumb,
                    picUrl: pic?.picUrl
                };
            });
            setFileLists(pics);
        } catch (error) {
            console.error(error);
        }
    };

    const getAftersaleType = (e: any) => {
        const index = e.detail.value;
        setAftersaleTypeIndex(index);
        patchForm({ aftersaleType: aftersaleTypeList[index!].value });
    };

    const getAftersaleReason = (e: any) => {
        const index = e.detail.value;
        setAftersaleReasonIndex(index);
        patchForm({ aftersaleReason: aftersaleReasonList[index!] });
    };

    /**
     * 提交售后申请
     * - 校验售后类型及启用时的售后原因，问题描述可选
     * - 根据是否有 aftersaleId 判断是新建还是编辑
     * - 新建用 itemId，编辑用 orderItemId
     */
    const [submitting, setSubmitting] = useState(false);

    const handleSave = async () => {
        // 提交防重复（此前无守卫，连点可重复提交售后申请）
        if (submitting) return;
        if (formRef.current.aftersaleType === 0) {
            Taro.showToast({
                title: t("请选择售后类型"),
                icon: "none"
            });
            return;
        }
        if (afterSalesReasonEnabled && formRef.current.aftersaleReason === "") {
            Taro.showToast({
                title: t("请选择售后原因"),
                icon: "none"
            });
            return;
        }

        setSubmitting(true);
        try {
        const isExchange = formRef.current.aftersaleType === 3;
        const items: { orderItemId: number; number: number; exchangeSkuId?: number }[] = [];
        if (formRef.current.aftersaleId) {
            // 编辑模式：使用 orderItemId
            infoRef.current.list.forEach((item: any) => {
                items.push({
                    orderItemId: item.orderItemId,
                    number: item.number,
                    ...(isExchange ? { exchangeSkuId: item.exchangeSkuId } : {})
                });
            });
            patchForm({ pics: fileLists, orderId: infoRef.current.order.orderId, items });
            await edit();
        } else {
            // 新建模式：使用 itemId
            infoRef.current.list.forEach((item: any) => {
                items.push({
                    orderItemId: item.itemId,
                    number: item.number,
                    ...(isExchange ? { exchangeSkuId: item.exchangeSkuId } : {})
                });
            });
            patchForm({ pics: fileLists, orderId: infoRef.current.order.orderId, items });
            await add();
        }
        } finally {
            setSubmitting(false);
        }
    };

    async function add() {
        try {
            const payload: Record<string, any> = { ...formRef.current };
            if (!afterSalesReasonEnabled) delete payload.aftersaleReason;
            await updateAfterSales(payload);
            Taro.showToast({
                title: t("提交成功")
            });
            setTimeout(() => {
                Taro.eventCenter.trigger("afterSalesSuccess");

                void Taro.redirectTo({
                    url: "/pages/user/afterSale/list"
                });
            }, 1500);
        } catch (error: any) {
            console.error(error);
            Taro.showToast({
                title: error.message,
                icon: "none"
            });
            await refreshAftersaleReasons();
        }
    }

    async function edit() {
        try {
            const payload: Record<string, any> = { ...formRef.current };
            if (!afterSalesReasonEnabled) delete payload.aftersaleReason;
            await aftersalesUpdate(payload);
            Taro.showToast({
                title: t("修改成功")
            });
            setTimeout(() => {
                void Taro.redirectTo({
                    url: "/pages/user/afterSale/list"
                });
            }, 1500);
        } catch (error: any) {
            console.error(error);
            Taro.showToast({
                title: error.message,
                icon: "none"
            });
            await refreshAftersaleReasons();
        }
    }

    // 旧 onLoad：按参数依次取表单数据 / 详情 / 配置
    useEffect(() => {
        const init = async () => {
            const options = (router.params || {}) as Record<string, any>;
            if (options.orderId) {
                orderIdRef.current = Number(options.orderId);
                itemIdRef.current = options.itemId ? Number(options.itemId) : null;
                await __getAftersalesEdit();
            }
            if (options.aftersaleId) {
                aftersaleIdRef.current = Number(options.aftersaleId);
                await __getAftersalesDetail();
            }
            await __getAftersalesConfig();
            // 退运费额度独立拉取：不可用只隐藏入口，不阻断普通售后
            if (orderIdRef.current && !aftersaleIdRef.current) {
                try {
                    const opts: any = await getShippingRefundOptions(orderIdRef.current);
                    const cap = opts?.available ? Number(opts.shippingRefundableAmount || 0) : 0;
                    setShippingCap(cap);
                    if (cap > 0) setShippingAmount(cap.toFixed(2));
                } catch (error) {
                    console.error(error);
                }
            }
        };
        void init();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const updateItemNumber = (index: number, number: number) => {
        const list = infoRef.current.list.map((item: any, i: number) => (i === index ? { ...item, number } : item));
        patchInfo({ list });
    };

    /** 换货目标规格选择（仅换货类型时展示，选项为后端下发的等价 SKU 清单） */
    const updateItemExchangeSku = (index: number, skuIndex: number) => {
        const list = infoRef.current.list.map((item: any, i: number) =>
            i === index ? { ...item, exchangeSkuId: (item.exchangeSkus || [])[skuIndex]?.skuId } : item
        );
        patchInfo({ list });
    };

    const handleShippingRefund = async () => {
        if (shippingSubmitting || !orderIdRef.current) return;
        const amount = Number(shippingAmount);
        if (!Number.isFinite(amount) || amount <= 0) {
            Taro.showToast({ title: t("请输入退运费金额"), icon: "none" });
            return;
        }
        if (amount > shippingCap) {
            Taro.showToast({ title: `${t("退运费金额不能超过可退额度")} ${shippingCap.toFixed(2)}`, icon: "none" });
            return;
        }
        if (afterSalesReasonEnabled && formRef.current.aftersaleReason === "") {
            Taro.showToast({ title: t("请选择售后原因"), icon: "none" });
            return;
        }
        setShippingSubmitting(true);
        try {
            await applyShippingRefund({
                orderId: orderIdRef.current,
                refundAmount: Number(amount.toFixed(2)),
                aftersaleReason: formRef.current.aftersaleReason || undefined,
                description: formRef.current.description || undefined
            });
            Taro.showToast({ title: t("退运费申请已提交，等待商家审核") });
            setTimeout(() => {
                Taro.eventCenter.trigger("afterSalesSuccess");
                void Taro.redirectTo({ url: "/pages/user/afterSale/list" });
            }, 1500);
        } catch (error: any) {
            Taro.showToast({ title: error.message || t("提交失败"), icon: "none" });
            // 额度可能已被占用，刷新显隐/上限
            try {
                const opts: any = await getShippingRefundOptions(orderIdRef.current);
                setShippingCap(opts?.available ? Number(opts.shippingRefundableAmount || 0) : 0);
            } catch {
                // 忽略刷新失败，保留原入口供重试
            }
        } finally {
            setShippingSubmitting(false);
        }
    };

    return (
        <TigLayout title={t("申请售后")}>
            {Object.keys(infoData).length > 0 && (
                <View className="after-sale">
                    <View className="after-sale-product">
                        {infoData.list.map((item: any, index: number) => (
                            <View className="product-card-item" key={item.itemId}>
                                <View className="product-card-item-left">
                                    <View className="left-img">
                                        <TigImage src={pickPic(item)} />
                                    </View>
                                </View>
                                <View className="product-card-item-right">
                                    <View className="right-title line2">{item.productName}</View>
                                    <View className="right-price">
                                        <View className="right-price-pricenum">
                                            <FormatPrice
                                                showText={false}
                                                withExact
                                                decimalsStyle={{ fontSize: "24rpx", fontWeight: "bold" }}
                                                currencyStyle={{ fontSize: "22rpx", fontWeight: "bold" }}
                                                priceData={getDisplayPrice(item)}
                                            />
                                        </View>
                                        <View className="right-price-quantity">x {item.quantity}</View>
                                    </View>
                                </View>
                                <View className="user-after-sale-edit-btn-box">
                                    <View className="btn-box-content">
                                        <Text className="btn-box-content-text">
                                            {t("可售后数量")}
                                            {item.canApplyQuantity}
                                        </Text>
                                        <TigNumberBox
                                            value={item.number}
                                            max={item.canApplyQuantity}
                                            min={1}
                                            onChange={(value) => updateItemNumber(index, value)}
                                        />
                                    </View>
                                </View>
                                {form.aftersaleType === 3 && (
                                    <View className="exchange-sku-box">
                                        <Text className="exchange-sku-label">{t("换货规格")}</Text>
                                        {(item.exchangeSkus || []).length > 0 ? (
                                            <Picker
                                                mode="selector"
                                                range={item.exchangeSkus}
                                                rangeKey="skuValue"
                                                value={Math.max(
                                                    0,
                                                    (item.exchangeSkus || []).findIndex((s: any) => s.skuId === item.exchangeSkuId)
                                                )}
                                                onChange={(e) => updateItemExchangeSku(index, Number(e.detail.value))}
                                            >
                                                <View className="exchange-sku-value">
                                                    <Text>
                                                        {(item.exchangeSkus || []).find((s: any) => s.skuId === item.exchangeSkuId)
                                                            ?.skuValue || t("请选择")}
                                                    </Text>
                                                    <Text className="iconfont-h5 icon-gengduo1" style="font-size: 21rpx; color: #999" />
                                                </View>
                                            </Picker>
                                        ) : (
                                            <Text className="exchange-sku-value">{t("原商品补发")}</Text>
                                        )}
                                    </View>
                                )}
                            </View>
                        ))}
                    </View>

                    <View className="after-sale-form">
                        <View className="user-after-sale-edit-form-row">
                            <View className="form-row-label">{t("售后类型")}</View>
                            <Picker
                                mode="selector"
                                value={aftersaleTypeIndex ?? 0}
                                rangeKey="label"
                                range={aftersaleTypeList}
                                onChange={getAftersaleType}
                            >
                                <View className="form-item-content">
                                    <View>
                                        {aftersaleTypeIndex !== null ? (
                                            <Text className="form-item-value">{aftersaleTypeList[aftersaleTypeIndex!].label}</Text>
                                        ) : (
                                            <Text className="form-item-text">{t("请选择")}</Text>
                                        )}
                                    </View>
                                    <View className="form-item-icon">
                                        <Text className="iconfont-h5 icon-gengduo1" style="font-size: 21rpx; color: #999" />
                                    </View>
                                </View>
                            </Picker>
                        </View>

                        {afterSalesReasonEnabled && (
                            <View className="user-after-sale-edit-form-row">
                                <View className="form-row-label">{t("售后原因")}</View>
                                <Picker
                                    mode="selector"
                                    value={aftersaleReasonIndex ?? 0}
                                    range={aftersaleReasonList}
                                    onChange={getAftersaleReason}
                                >
                                    <View className="form-item-content">
                                        <View>
                                            {form.aftersaleReason ? (
                                                <Text className="form-item-value">{form.aftersaleReason}</Text>
                                            ) : (
                                                <Text className="form-item-text">{t("请选择")}</Text>
                                            )}
                                        </View>
                                        <View className="form-item-icon">
                                            <Text className="iconfont-h5 icon-gengduo1" style="font-size: 21rpx; color: #999" />
                                        </View>
                                    </View>
                                </Picker>
                            </View>
                        )}

                        <View className="user-after-sale-edit-form-row">
                            <View className="form-row-label">{t("问题描述")}</View>
                            <Textarea
                                className="user-after-sale-edit-form-textarea"
                                value={form.description}
                                maxlength={100}
                                autoHeight
                                placeholder={t("最多100字")}
                                placeholderStyle={convertInlineRpx("font-size: 26rpx;text-align: end;")}
                                onInput={(e) => patchForm({ description: e.detail.value })}
                            />
                        </View>

                        <View className="user-after-sale-edit-form-row form-row--upload">
                            <View className="form-row-label">{t("上传凭证")}</View>
                            <View className="user-after-sale-edit-upload-box">
                                <View className="upload-text">{t("最多上传5个文件，支持图片或视频（视频≤50MB）")}</View>
                                <TigMediaUpload
                                    limit={5}
                                    modelValue={fileLists}
                                    onModelValueChange={setFileLists}
                                    trigger="plus"
                                />
                            </View>
                        </View>
                    </View>

                    {shippingCap > 0 && !form.aftersaleId ? (
                        <View className="after-sale-form um-inline-01158d1d" >
                            <View className="user-after-sale-edit-form-row">
                                <View className="form-row-label">{t("单独退运费")}</View>
                                <View className="form-item-content">
                                    <Text className="form-item-text">
                                        {t("可退运费额度")} <FormatPrice base showText={false} currencyFormat={false} priceData={shippingCap} />，{t("商家人工审核，可调低不可调高")}
                                    </Text>
                                </View>
                            </View>
                            <View className="user-after-sale-edit-form-row">
                                <View className="form-row-label">{t("申请金额")}</View>
                                <Input className="um-inline-5545c786"
                                    type="digit"
                                    value={shippingAmount}
                                    placeholder={t("请输入退运费金额")}
                                    onInput={(e) => setShippingAmount(e.detail.value)}
 />
                            </View>
                            <View className="user-after-sale-edit-form-row">
                                <View className="form-row-label" />
                                <View
                                    className="user-after-sale-edit-after-sale-btn"
                                    style={shippingSubmitting ? { opacity: 0.6, pointerEvents: "none" } : undefined}
                                    onClick={() => void handleShippingRefund()}
                                >
                                    {shippingSubmitting ? t("提交中...") : t("申请退运费")}
                                </View>
                            </View>
                            <View className="hint">{t("售后原因与问题描述沿用上方填写")}</View>
                        </View>
                    ) : null}

                    <View className="user-after-sale-edit-btn-fixed-placeholder">
                        <View className="after-sale-btn-box">
                            <View
                                className="user-after-sale-edit-after-sale-btn"
                                style={submitting ? { opacity: 0.6, pointerEvents: "none" } : undefined}
                                onClick={() => void handleSave()}
                            >
                                {submitting ? t("提交中...") : t("提交")}
                            </View>
                        </View>
                    </View>
                    <View className="user-after-sale-edit-btn-placeholder" />
                </View>
            )}
        </TigLayout>
    );
}