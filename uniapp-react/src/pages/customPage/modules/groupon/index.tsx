import { convertInlineRpx } from "@/utils/inlineRpxH5";
import { Fragment, useEffect, useMemo, useRef, useState , type CSSProperties } from "react";
import { Image, Swiper, SwiperItem, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { designPxToDevicePx, designPxToRpx, formatFrame } from "@/components/modules";
import SwiperDots from "@/components/SwiperDots";
import TigImage from "@/components/tig/tig-image/TigImage";
import { pickPic } from "@/utils/format";
import CommonTitle from "@/pages/customPage/modules/commonTitle/index";
import { getHomeGrouponList } from "@/api/home/home";
import { useConfigStore } from "@/store/config";
import { resolveH5BuyBtnStyle } from "@/utils/buyStyle";
import { useProductStyle } from "@/hooks/useProductStyle";
import { getElementRect, redirect } from "@/utils";
import { t } from "@/utils/i18n";
import FormatPrice from "@/components/format-price/FormatPrice";
import type { GrouponItemListParams } from "@/types/groupon/groupon";

import { chunkGrouponSwiper, grouponTitleModule } from "./grouponSwiper";

import "./index.scss";

interface Props {
    module: any;
    moduleIndex?: number;
    index?: number;
    shopId?: number;
}

type GrouponListItem = any & {
    maxGroupNum: number;
};

// 自旧 utils/groupon.ts 平移（仅本模块使用，随模块落地）
export const getMaxGroupNumFromJson = (groupNum: string) => {
    if (!groupNum) {
        return 0;
    }

    try {
        const parsedGroupNum = JSON.parse(groupNum);
        if (!Array.isArray(parsedGroupNum)) {
            return 0;
        }

        return parsedGroupNum.reduce((maxGroupNum: number, item: any) => {
            const currentGroupNum = Number(item?.groupNum);
            if (!Number.isFinite(currentGroupNum)) {
                return maxGroupNum;
            }
            return Math.max(maxGroupNum, currentGroupNum);
        }, 0);
    } catch {
        return 0;
    }
};

export default function Groupon({ module, shopId = -1 }: Props) {
    const rootRef = useRef<any>(null);
    const { frame } = module;
    const styleValue = Number(module.style) || 1;

    // 购买按钮「跟随全局」解析（读时、不回写）：buyBtnStyle=-1 时取全局样式
    // 降级到 0–8；其余值原样透传，渲染与此前逐字一致。全局 iconColor 非空时
    // 以 --general 局部变量作用于按钮宿主元素（不外溢到整模块）。
    const globalBuyStyle = useConfigStore((s) => s.buyStyle);
    const buyBtn = resolveH5BuyBtnStyle(module?.buyBtnStyle, globalBuyStyle);
    const resolvedBuyBtnStyle = buyBtn.style ?? module?.buyBtnStyle;
    const buyBtnVarStyle = buyBtn.iconColor ? ({ "--general": buyBtn.iconColor } as CSSProperties) : undefined;

    const frameFormat = useMemo(() => {
        return formatFrame(frame ?? {});
    }, [frame]);

    const allFormat = useMemo(() => {
        return {
            backgroundColor: `background-color: ${module.backgroundColor};`,
            boxPadding: `margin-left: ${designPxToRpx(module.boxPadding)};margin-right: ${designPxToRpx(module.boxPadding)};`,
            boxPaddingBottom: `margin-bottom: ${designPxToRpx(module.boxPaddingBottom)};`,
            boxPaddingTop: `margin-top: ${designPxToRpx(module.boxPaddingTop)};`,
            boxRadius: `border-radius: ${designPxToRpx(module.boxRadius)};`,
            innerPadding: `padding: ${designPxToRpx(module.innerPadding)};`,
            goodsPadding: `padding: ${designPxToRpx(module.goodsPadding)};`
        };
    }, [module]);

    const className = useMemo(() => {
        switch (styleValue) {
            case 1:
                return "big";
            case 2:
                return "small flex-end";
            case 5:
                return "list flex-end";
            case 6:
                return "small flex-end";
            default:
                return "";
        }
    }, [styleValue]);

    const groupPirceStyle = useMemo(() => {
        if (styleValue !== 3) {
            return {
                fontSize: "32rpx"
            };
        } else {
            return {
                fontSize: "28rpx"
            };
        }
    }, [styleValue]);

    const groupCurrencyStyle = useMemo(() => {
        if (styleValue !== 3) {
            return {
                fontSize: "24rpx"
            };
        } else {
            return {
                fontSize: "22rpx"
            };
        }
    }, [styleValue]);

    /*转时间戳（时间字段可能是 epoch 秒数字，先归一化防 split 抛错） */
    const dateStringToTimestamp = (dateString: any) => {
        if (typeof dateString === "number" || /^\d+$/.test(String(dateString ?? "").trim())) {
            const n = Number(dateString);
            return n < 1e12 ? n * 1000 : n;
        }
        const dateParts = String(dateString).split(" ");
        const [year, month, day] = dateParts[0].split("-");
        const [hour, minute, second] = (dateParts[1] || "00:00:00").split(":");
        const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
        return Number.isFinite(date.getTime()) ? date.getTime() : Number.NaN;
    };

    /**
     * 团是否结束了
     */
    const isActivityEnd = (item: any) => {
        // 不是待成团的状态，拼团结束了
        const endTime = dateStringToTimestamp(item.endTime);
        return Number.isFinite(endTime) && endTime < Date.now();
    };

    // 旧 uni.navigateTo("/pages/product/index?id=") → redirect（与 seckill React 版同口径，进商品详情后再走规格/拼团购买链路）
    // TODO(MIGRATION)：如需装修页内直接唤起拼团下单，可挂 Specification 弹层（forwardRef handleShowPopup/refresh）替代跳转
    const productUrl = (id: any) => {
        const shopQuery = shopId > -1 ? `&shopId=${shopId}` : "";
        return "/pages/product/index?id=" + id + shopQuery;
    };

    const buy = (id: any) => {
        redirect({ url: productUrl(id) });
    };

    const [grouponItemList, setGrouponItemList] = useState<GrouponListItem[]>([]);
    const { styleMap } = useProductStyle(grouponItemList);

    const activityId = Number(module.grouponActivityItem?.grouponPromotionId);
    useEffect(() => {
        let cancelled = false;
        setGrouponItemList([]);
        if (!(activityId > 0)) return;
        const params: GrouponItemListParams = {
            page: 1,
            size: 20,
            sortField: "",
            keyword: "",
            sortOrder: "",
            grouponPromotionId: activityId
        };
        if (styleValue < 5) params.size = styleValue;
        else if (styleValue === 5) params.size = 1;
        if (shopId > -1) params.shopId = shopId;
        getHomeGrouponList(params)
            .then((result: any) => {
                if (cancelled) return;
                const records = Array.isArray(result?.records) ? result.records : Array.isArray(result) ? result : [];
                setGrouponItemList(
                    records
                        .filter((item: any) => item && typeof item === "object" && Number(item.productId) > 0 && !isActivityEnd(item))
                        .map((item: any) => ({
                            ...item,
                            maxGroupNum: getMaxGroupNumFromJson(item.groupNum)
                        }))
                );
            })
            .catch(error => {
                console.error(error);
                if (!cancelled) setGrouponItemList([]);
            });
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activityId, styleValue, shopId]);

    // 轮播滑动【原版有·v5.8.67】：style=7 每 3 个一页 + 指示器色
    const isSwiper = styleValue === 7;
    const swiperList = useMemo(
        () => (isSwiper ? chunkGrouponSwiper(grouponItemList.filter((item: any) => !isActivityEnd(item))) : []),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [isSwiper, grouponItemList]
    );
    const [swiperCurrent, setSwiperCurrent] = useState(0);
    useEffect(() => {
        setSwiperCurrent(0);
    }, [swiperList.length]);
    // 原版轮播高度实测：卡片实际高度 + 指示器上下间距（各 10 设计px）+ 指示条 2px；
    // 测到前用 480rpx（240 设计px）。此前固定 240 设计px，卡片更高时下半截被裁。
    const [swiperHeight, setSwiperHeight] = useState(() => designPxToDevicePx(240));
    useEffect(() => {
        if (!isSwiper || !swiperList.length) return;
        let cancelled = false;
        const measure = async () => {
            const rects = await getElementRect(".swiper-goods-item", rootRef.current, true);
            const itemHeight = Math.max(0, ...(rects || []).map((rect: any) => rect?.height || 0));
            if (cancelled || !itemHeight) return;
            setSwiperHeight(Math.ceil(itemHeight + designPxToDevicePx(10) * 2 + 2));
        };
        const timer = setTimeout(measure, 0);
        Taro.onWindowResize(measure);
        return () => {
            cancelled = true;
            clearTimeout(timer);
            Taro.offWindowResize(measure);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isSwiper, swiperList]);
    const selectColor = module.swiperPageColor || "#333";
    const titleModule = useMemo(() => grouponTitleModule(module), [module]);

    return (
        grouponItemList && grouponItemList?.length > 0 && (
            <View
                ref={rootRef}
                className={
                    "module-ad-con decorate-groupon module-goods_ad module-seckill-goods_ad ad-style__" +
                    styleValue +
                    " ad-buy_btn_style__" +
                    resolvedBuyBtnStyle +
                    " ad-goods_style__" +
                    module?.goodsStyle +
                    " ad-goods_radio_style__" +
                    module?.goodsRadioStyle +
                    " ad-text_align__" +
                    module?.textAlign +
                    " ad-text_weight__" +
                    module?.textWeight +
                    " ad-goods_name_row__" +
                    module?.goodsNameRow +
                    " ad-goods_name_padding__" +
                    module?.goodsNamePadding
                }
            >
                {/* P1 补回原版 .module-ad-content 包裹层：frame 样式挂内层（原版根节点无 style），
                    全局规则 .module-ad-con.module-goods_ad .module-ad-content{overflow:hidden;z-index:1;position:relative} 由此重新命中，圆角裁剪恢复 */}
                <View
                    className="module-ad-content"
                    style={
                        frameFormat.backgroundColor +
                        " " +
                        frameFormat.boxRadius +
                        allFormat.backgroundColor +
                        allFormat.boxPadding +
                        allFormat.boxPaddingBottom +
                        allFormat.boxPaddingTop +
                        allFormat.boxRadius +
                        allFormat.innerPadding
                    }
                >
                {Number(module.title?.showTitle) === 1 && <CommonTitle module={titleModule} />}
                <View className="goods-ad-warp">
                    {isSwiper ? (
                        <View className="goods-ad-con">
                            <View
                                className="goods-ad-swiper swiper-dots-anchor"
                                style={{ height: swiperHeight + "px" }}
                            >
                                <Swiper
                                    key={swiperList.map((page: any[]) => page.map((item: any) => item.productId).join(",")).join("|")}
                                    circular={swiperList.length > 1}
                                    indicatorDots={false}
                                    autoplay={swiperList.length > 1}
                                    interval={3000}
                                    duration={500}
                                    style={{ height: "100%" }}
                                    onChange={(e: any) => setSwiperCurrent(e.detail.current)}
                                >
                                    {swiperList.map((page: any[], pageIndex: number) => (
                                        <SwiperItem key={pageIndex}>
                                            {page.map((item: any) => (
                                                <View key={item.productId} className="goods-ad-item swiper-goods-item">
                                                    <View className="item-content" style={allFormat.goodsPadding}>
                                                        <View className="item-con">
                                                            <View className="item-photo">
                                                                <View
                                                                    className="item-image-a"
                                                                    onClick={() =>
                    redirect({ url: productUrl(item.productId) })
                                                                    }
                                                                >
                                                                    <TigImage src={pickPic(item)} mode="widthFix" />
                                                                </View>
                                                                {styleMap[item.productId]?.borderImage && (
                                                                    <Image
                                                                        className="product-style-border"
                                                                        src={styleMap[item.productId].borderImage ?? ""}
                                                                        mode="scaleToFill"
                                                                    />
                                                                )}
                                                            </View>
                                                            <View className="item-info">
                                                                <View className="item-name">
                                                                    {Number(module.showName) === 1 && (
                                                                        <View className="item-name-a line2">
                                                                            <View className="group-num">
                                                                                <Text className="group-num-text">
                                                                                    {item.maxGroupNum || 0}
                                                                                    {t("人团")}
                                                                                </Text>
                                                                            </View>
                                                                            <View
                                                                                className="item-name-link"
                                                                                onClick={() =>
                                                                                    redirect({
                    url: productUrl(item.productId)
                                                                                    })
                                                                                }
                                                                            >
                                                                                {item.productName ?? ""}
                                                                            </View>
                                                                        </View>
                                                                    )}
                                                                </View>
                                                                {Number(module.showPrice) === 1 ? (
                                                                    <View className="item-action">
                                                                        <View className="item-price">
                                                                            <FormatPrice
                                                                                displayPrice
                                                                                fontStyle={groupPirceStyle as any}
                                                                                currencyStyle={groupCurrencyStyle as any}
                                                                                decimalsStyle={groupCurrencyStyle as any}
                                                                                priceData={item.minGrouponPrice}
                                                                            />
                                                                        </View>
                                                                    </View>
                                                                ) : (
                                                                    <View className="blank" style={{ height: convertInlineRpx("20rpx") }} />
                                                                )}
                                                            </View>
                                                        </View>
                                                    </View>
                                                </View>
                                            ))}
                                        </SwiperItem>
                                    ))}
                                </Swiper>
                                {swiperList.length > 1 && (
                                    <SwiperDots
                                        count={swiperList.length}
                                        current={swiperCurrent}
                                        picPageType={1}
                                        selectColor={selectColor}
                                        bottom={designPxToDevicePx(10)}
                                    />
                                )}
                            </View>
                        </View>
                    ) : (
                    <View className="goods-ad-con">
                        {grouponItemList.map((item: any) => (
                            <Fragment key={item.productId}>
                                {!isActivityEnd(item) && (
                                    <View className="goods-ad-item">
                                        <View className="item-content" style={allFormat.goodsPadding}>
                                            <View className="item-con">
                                                <View className="item-photo">
                                                    {/* 旧 navigator :url → View onClick + redirect */}
                                                    <View
                                                        className="item-image-a"
                        onClick={() => redirect({ url: productUrl(item.productId) })}
                                                    >
                                                        <TigImage src={pickPic(item)} mode="widthFix" />
                                                    </View>
                                                    {(styleValue < 3 || styleValue === 5) && (
                                                        <View className={"cap-seckill-goods__tag " + className}>
                                                            {styleValue === 1 && <Text className="cap-seckill-goods__tag-title"> {t("拼团")} </Text>}
                                                            {/* 旧模板的倒计时分支（tig-countdown）被注释未启用，保持注释不迁移 */}
                                                        </View>
                                                    )}
                                                    {styleMap[item.productId]?.borderImage && (
                                                        <Image
                                                            className="product-style-border"
                                                            src={styleMap[item.productId].borderImage ?? ""}
                                                            mode="scaleToFill"
                                                        />
                                                    )}
                                                </View>
                                                <View className="item-info">
                                                    <View className="item-name">
                                                        {Number(module.showName) === 1 && (
                                                            <View className="item-name-a line2">
                                                                <View className="group-num">
                                                                    <Text className="group-num-text">
                                                                        {item.maxGroupNum || 0}
                                                                        {t("人团")}
                                                                    </Text>
                                                                </View>
                                                                <View
                                                                    className="item-name-link"
                    onClick={() => redirect({ url: productUrl(item.productId) })}
                                                                >
                                                                    {item.productName ?? ""}
                                                                </View>
                                                            </View>
                                                        )}
                                                        {(styleValue === 1 || styleValue === 5) && module.grouponActivityItem?.productBrief && (
                                                            <View className="item-brief product-desc">
                                                                <Text>{item.productBrief} </Text>
                                                            </View>
                                                        )}
                                                    </View>
                                                    {Number(module.showPrice) === 1 ? (
                                                        <View className="item-action">
                                                            <View className="item-price">
                                                                <FormatPrice displayPrice
                                                                    fontStyle={groupPirceStyle as any}
                                                                    currencyStyle={groupCurrencyStyle as any}
                                                                    decimalsStyle={groupCurrencyStyle as any}
                                                                    priceData={item.minGrouponPrice}
                                                                />
                                                                {(styleValue === 1 || styleValue === 5) && (
                                                                    <View style={{ marginLeft: convertInlineRpx("8rpx") }}>
                                                                        <FormatPrice displayPrice
                                                                            fontStyle={{ fontSize: "20rpx", color: "#ccc", textDecoration: "line-through" } as any}
                                                                            currencyStyle={{ fontSize: "18rpx", color: "#ccc", textDecoration: "line-through" } as any}
                                                                            decimalsStyle={{ fontSize: "18rpx", color: "#ccc", textDecoration: "line-through" } as any}
                                                                            priceData={item.productPrice}
                                                                        />
                                                                    </View>
                                                                )}
                                                            </View>
                                                            <View className="item-buy" style={buyBtnVarStyle}>
                                                                <View className="buy-btn" data-id={item.productId} onClick={() => buy(item.productId)}>
                                                                    {buyBtn.style == 5 || buyBtn.style == 6 ? (
                                                                        <View>{t("购买")}</View>
                                                                    ) : buyBtn.style == 7 || buyBtn.style == 8 ? (
                                                                        <View>{t("马上抢")}</View>
                                                                    ) : (
                                                                        <View className="iconfont-h5" />
                                                                    )}
                                                                </View>
                                                            </View>
                                                        </View>
                                                    ) : (
                                                        <View className="blank" style={{ height: convertInlineRpx("20rpx") }} />
                                                    )}
                                                </View>
                                            </View>
                                        </View>
                                    </View>
                                )}
                            </Fragment>
                        ))}
                    </View>
                    )}
                </View>
                </View>
            </View>
        )
    );
}
