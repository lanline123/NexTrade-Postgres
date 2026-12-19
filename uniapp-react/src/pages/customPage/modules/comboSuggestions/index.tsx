import { convertInlineRpx } from "@/utils/inlineRpxH5";
import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Swiper, SwiperItem, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { designPxToDevicePx, designPxToRpx, formatCommonStyle, gradientMap } from "@/components/modules";
import { urlFormat, imageFormat, productImage } from "@/utils/format";
import { redirect, getElementRect } from "@/utils";
import { getProductsList } from "@/api/common";
import { t } from "@/utils/i18n";
import FormatPrice from "@/components/format-price/FormatPrice";

import "./index.scss";

interface Props {
    module: any;
    moduleIndex?: number;
    index?: number;
    shopId?: number;
}

export default function ComboSuggestions({ module, shopId = -1 }: Props) {
    // React 版用组件根节点 ref 替代 Vue getCurrentInstance()，供选择器查询圈定范围
    const rootRef = useRef<any>(null);

    const commonStyle = useMemo(() => {
        return formatCommonStyle(
            module.moduleStyle ?? {
                boxMarginTop: 5,
                boxMarginBottom: 0,
                boxMargin: 10,
                backgroundColor: "",
                backgroundPic: {
                    picUrl: "",
                    picThumb: ""
                },
                backgroundPicFillType: "cover"
            },
            module.contentStyle ?? {
                paddingTop: 0,
                paddingBottom: 0,
                paddingLeftRight: 0,
                padding: 0,
                boxRadiusTop: 0,
                boxRadiusBottom: 0,
                gradientType: "upDown",
                gradientColorA: "#ffffff",
                gradientColorB: "#ffffff",
                backgroundPic: {
                    picUrl: "",
                    picThumb: ""
                },
                backgroundPicFillType: "cover",
                boxShadow: 0
            },
            module.subTitle ?? {}
        );
    }, [module.moduleStyle, module.contentStyle, module.subTitle]);

    const listStyle = useMemo(() => {
        let str = `border-radius: ${designPxToRpx(module.groupRadius)};background-image: linear-gradient(${gradientMap[module.backgroundGradientType]},${
            module?.gradientColorA
        } -50%, ${module.gradientColorB});`;
        if (module.groupShadow == 1) {
            str += `box-shadow: rgba(0, 0, 0, 0.06) 0 4rpx 8rpx;`;
        }
        return str;
    }, [module.groupRadius, module.backgroundGradientType, module.gradientColorA, module.gradientColorB, module.groupShadow]);

    const interval = useMemo(() => {
        return module.interval ? module.interval * 1000 : 3000;
    }, [module.interval]);

    const autoplay = useMemo(() => {
        return module.autoPlay == 1;
    }, [module.autoPlay]);

    // 旧 currentIndex 被所有分组的 swiper 共用（change 事件统一回写），此处保持同结构；
    // 原版 tig-swiper @change 回传 e.detail.current 数字（tig-swiper.vue:135），此处同口径取数字，
    // 此前误存整个事件对象导致页码渲染出「[object Object]1/总数」
    const [currentIndex, setCurrentIndex] = useState(0);
    const swiperChange = (e: any) => {
        setCurrentIndex(e.detail.current);
    };

    const [height, setHeight] = useState(0);
    // 一屏两卡走 Taro 原生 displayMultipleItems=2（旧 tig-swiper 同口径）：原异步量测
    // previous/next-margin 方案在 Taro 4.3.2 H5 下 margin 迟到不重排、恒显 1 个
    // （与商品混排同族缺陷，2026-11-21 一并修复），此处只保留高度量测。
    const getHeight = async () => {
        try {
            const res = await getElementRect(".combo-main", rootRef.current);
            if (res && res.width) {
                const winW = Taro.getSystemInfoSync().windowWidth;
                // uni.getWindowInfo().windowWidth → Taro.getSystemInfoSync().windowWidth
                setHeight((res.width / 2 - designPxToDevicePx(4 + 12, winW)) * 0.63);
            }
        } catch (error) {
            console.error(error);
        }
    };

    const [productGroupsList, setProductGroupsList] = useState<any>({});
    // 取数竞态守卫：编辑器内快速切换来源时只有最后一次调用的结果可以落 state
    const fetchSeqRef = useRef(0);
    const getProductGroupsList = () => {
        const seq = ++fetchSeqRef.current;
        (module.comboGroups || []).forEach(async (group: any, index: number) => {
            if (group.groupType !== "product") return;
            // 逐组来源【我方新增】：productSelectType 2 按分类（标量 productCategoryId）/
            // 3 按标签（productTag→introType）走 product/product/list 动态取数，数量
            // productNumber 优先、未配时按该组现有快照数、无快照按演示组展示数 4；
            // 未选分类/未选标签不发请求、该组清空。无字段或=1 走原 pruductList ids
            // 拉取，旧数据行为不变（快照键 pruductList 沿原版拼写，不改名）。
            const selectType = [2, 3].includes(Number(group.productSelectType)) ? Number(group.productSelectType) : 1;
            const snapshot: any[] = Array.isArray(group.pruductList) ? group.pruductList : [];
            try {
                let params: Record<string, any> | null = null;
                if (selectType === 2) {
                    const categoryId = Number(
                        Array.isArray(group.productCategoryId)
                            ? group.productCategoryId[group.productCategoryId.length - 1]
                            : group.productCategoryId
                    );
                    if (Number.isFinite(categoryId) && categoryId > 0) {
                        params = {
                            page: 1,
                            categoryId,
                            size: Number(group.productNumber) > 0 ? Number(group.productNumber) : snapshot.length || 4
                        };
                    }
                } else if (selectType === 3) {
                    const introType = String(group.productTag ?? "").trim();
                    if (introType) {
                        params = {
                            page: 1,
                            introType,
                            size: Number(group.productNumber) > 0 ? Number(group.productNumber) : snapshot.length || 4
                        };
                    }
                } else if (snapshot.length) {
                    const ids = snapshot.map((item: any) => item.productId);
                    params = { ids: ids.join(","), size: ids.length };
                }
                if (!params) {
                    if (seq === fetchSeqRef.current) {
                        setProductGroupsList((prev: any) => ({ ...prev, [index]: [] }));
                    }
                    return;
                }
                const result = await getProductsList({
                    ...params,
                    shopId: shopId > -1 ? shopId : undefined
                });
                if (seq === fetchSeqRef.current) {
                    setProductGroupsList((prev: any) => ({ ...prev, [index]: result.records }));
                }
            } catch (error) {
                console.error(error);
            }
        });
    };

    // 各组来源签名：编辑器嵌入语境下组件保活不重挂，来源/分类/标签/数量/快照 ids
    // 任一变化即逐组重拉（店面静态数据只在挂载时拉一次，行为不变）
    const comboGroupsSignature = useMemo(
        () =>
            (module.comboGroups || [])
                .map(
                    (group: any) =>
                        `${group.groupType}:${group.productSelectType ?? ""}:${group.productCategoryId ?? ""}:${group.productTag ?? ""}:${
                            group.productNumber ?? ""
                        }:${(group.pruductList || []).map((item: any) => item.productId).join(",")}`
                )
                .join("|"),
        [module.comboGroups]
    );

    // 对应旧 setup 立即调用 getProductGroupsList() + 来源签名变化重拉
    useEffect(() => {
        getProductGroupsList();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [comboGroupsSignature, shopId]);

    // 对应旧 onMounted getHeight + uni.onWindowResize / onUnmounted offWindowResize
    useEffect(() => {
        void getHeight();
        const windowResizeCallback = () => {
            void getHeight();
        };
        Taro.onWindowResize(windowResizeCallback);
        return () => {
            Taro.offWindowResize(windowResizeCallback);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <View
            ref={rootRef}
            className="module-ad-con decorate-combo-suggestions"
            style={
                commonStyle.moduleStyle.boxPaddingBottom +
                commonStyle.moduleStyle.boxPaddingTop +
                commonStyle.moduleStyle.boxPadding +
                commonStyle.moduleStyle.backgroundSize +
                commonStyle.moduleStyle.backgroundImage
            }
        >
            <View className="combo-main">
                {(module.comboGroups || []).map((group: any, index: number) => (
                    <View key={index} className="list" style={listStyle + `${Number(index) > 1 ? "margin-top: 20rpx;" : ""}`}>
                        <View style={{ padding: convertInlineRpx("12rpx") }}>
                            <View
                                className="top"
                                onClick={() => {
                                    urlFormat(group.moreLink) && redirect({ url: urlFormat(group.moreLink) });
                                }}
                            >
                                <View className="top-tit">
                                    {group.titleImage?.picUrl ? (
                                        <Image className="img" src={imageFormat(group.titleImage.picUrl)} mode="heightFix" />
                                    ) : (
                                        <View className="big-title line1" style={`color:${module.groupTitleColor}`}>
                                            {t(group.groupTitle)}
                                        </View>
                                    )}
                                    <View className="custom-page-modules-combo-suggestions-title line1" style={`background:${group.groupColor}`}>
                                        {t(group.groupSubTitle)}
                                    </View>
                                </View>
                                <View className="desc" style={`color: ${group.groupColor}`}>
                                    {t(group.groupDesc)}
                                </View>
                            </View>
                            <View style={`border-radius: ${designPxToRpx(module.groupRadius)}; overflow: hidden; position: relative; height: ${height}px;`}>
                                {group.groupType === "image" && (
                                    <>
                                        {/* 旧 tig-swiper（v-model="group.picList"）等价展开：circular 固定 true、dot=false、height 为 "Npx" 字符串 */}
                                        <Swiper
                                            style={{ height: height + "px" }}
                                            circular
                                            indicatorDots={false}
                                            interval={interval}
                                            autoplay={autoplay}
                                            duration={500}
                                            onChange={swiperChange}
                                        >
                                            {group.picList?.map((item: any, key: number) => (
                                                <SwiperItem key={key}>
                                                    <View
                                                        className="pic-box"
                                                        onClick={() => urlFormat(item.picLink) && redirect({ url: urlFormat(item.picLink) })}
                                                    >
                                                        <View
                                                            className="pic-img"
                                                            style={` height: ${height}px;background-image: url(${productImage(item)});`}
                                                        />
                                                        <View className="tit" style={`color: ${module.bannerTittleColor};`}>
                                                            {t(item.picTitle ?? "")}
                                                        </View>
                                                    </View>
                                                </SwiperItem>
                                            ))}
                                        </Swiper>
                                        <View style={`position: absolute; right: 20rpx; bottom: 10rpx; line-height: 36rpx; color:${module.bannerDotColor}; z-index: 9`}>
                                            {`${currentIndex + 1}/${group.picList?.length}`}
                                        </View>
                                    </>
                                )}
                                {group.groupType === "product" && (
                                    // 旧 tig-swiper（:display-multiple-items="2"）一屏两卡：
                                    // Taro 4.3.2 H5 原生支持 displayMultipleItems（映射 slidesPerView），按原口径直用
                                    <Swiper
                                        displayMultipleItems={2}
                                        interval={interval}
                                        autoplay={autoplay}
                                        style={{ height: height + "px" }}
                                        circular
                                        indicatorDots={false}
                                        duration={500}
                                    >
                                        {(productGroupsList[index] || []).map((item: any, key: number) => (
                                            <SwiperItem key={key}>
                                                <View
                                                    className="item"
                                                    onClick={() =>
                                                        item.productId && redirect({ url: urlFormat({ path: "product", data: { id: item.productId } }) })
                                                    }
                                                >
                                                    <View
                                                        className="goods-img"
                                                        style={`width: 100%;
                                                                padding-top: 100%;
                                                                background-size: cover;
                                                                border-radius: ${designPxToRpx(module.imageRadius)};
                                                                background-image: url(${productImage(item)});`}
                                                    />
                                                    <View className="goods-price">
                                                        <View
                                                            className="price-text"
                                                            style={`color: ${module.regularPriceColor}; background: ${
                                                                module.regularPriceBgColor || "transparent"
                                                            }; border-radius: ${designPxToRpx(module.regularPriceRadius || 0)}; font-size: ${designPxToRpx(
                                                                module.regularPriceSize || 14
                                                            )};`}
                                                        >
                                                            <FormatPrice displayPrice priceData={item.price ?? item.productPrice} />
                                                        </View>
                                                    </View>
                                                </View>
                                            </SwiperItem>
                                        ))}
                                    </Swiper>
                                )}
                            </View>
                        </View>
                    </View>
                ))}
            </View>
        </View>
    );
}
