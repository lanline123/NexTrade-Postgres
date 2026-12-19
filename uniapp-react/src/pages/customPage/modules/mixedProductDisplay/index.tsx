import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Swiper, SwiperItem, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { designPxToDevicePx, designPxToRpx, formatCommonStyle } from "@/components/modules";
import { urlFormat, imageFormat, productImage } from "@/utils/format";
import CommonCountdown from "@/pages/customPage/modules/commonCountdown/index";
import { redirect, getElementRect } from "@/utils";
import { getProductsList } from "@/api/common";
import { isShowB2bPriceText } from "@/utils/b2bPrice";
import { t } from "@/utils/i18n";
import FormatPrice from "@/components/format-price/FormatPrice";

import "./index.scss";

/**
 * 查看更多链接解析（写读配对）：urlFormat 只消费 LinkType（path+data）与字符串，
 * 不读存量嵌套占位形状 { link: { link, title }, linkTitle } 的内层字符串；编辑器
 * 文本输入时代（2026-11-21 前）手填的地址正落在该内层，urlFormat 恒返回空、标题
 * 点击无反应。此处在 urlFormat 无结果时兜底直读内层字符串，使存量手填数据不改
 * 存量即可跳转；编辑器已改走 PicLinkField 写完整 LinkType，新数据走 urlFormat。
 */
function resolveMoreUrl(moreLink: any): string {
    const url = urlFormat(moreLink);
    if (url) return url;
    const nested = moreLink?.link?.link;
    return typeof nested === "string" ? nested : "";
}

interface Props {
    module: any;
    moduleIndex?: number;
    index?: number;
    shopId?: number;
}

export default function MixedProductDisplay({ module, shopId = -1 }: Props) {
    // React 版用组件根节点 ref 替代 Vue getCurrentInstance()，供选择器查询圈定范围
    const rootRef = useRef<any>(null);

    const [isLoading, setIsLoading] = useState(true);
    const [productGroupsList, setProductGroupsList] = useState<Record<number, any[]>>({});
    // 取数竞态守卫：连续快速改选时只有最后一次调用的结果可以落 state
    const fetchSeqRef = useRef(0);
    const getProductGroupsList = async () => {
        const seq = ++fetchSeqRef.current;
        // 重拉时复位 isLoading，使既有 [isLoading] 量高 effect 在新列表渲染后重新量测图高
        setIsLoading(true);
        const promises = (module.productGroups ?? []).map(async (group: any, index: number) => {
            try {
                // 逐组来源【我方新增】：productSelectType 2 按分类（标量 productCategoryId）/
                // 3 按标签（productTag→introType）走 product/product/list 动态取数，数量
                // productNumber 优先、未配时按该组现有快照数、无快照按演示组展示数 4；
                // 未选分类/未选标签不发请求、该组清空。无字段或=1 走原 pruductList ids
                // 拉取，旧数据行为不变（快照键 pruductList 沿原版拼写，不改名）。
                const selectType = [2, 3].includes(Number(group.productSelectType)) ? Number(group.productSelectType) : 1;
                const snapshotLength = Array.isArray(group.pruductList) ? group.pruductList.length : 0;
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
                            size: Number(group.productNumber) > 0 ? Number(group.productNumber) : snapshotLength || 4
                        };
                    }
                } else if (selectType === 3) {
                    const introType = String(group.productTag ?? "").trim();
                    if (introType) {
                        params = {
                            page: 1,
                            introType,
                            size: Number(group.productNumber) > 0 ? Number(group.productNumber) : snapshotLength || 4
                        };
                    }
                } else {
                    const ids = (group.pruductList ?? [])
                        .map((item: any) => Number(item.productId))
                        .filter((id: number) => Number.isFinite(id) && id > 0);
                    // 无有效 id 的组直接清空、不发请求：删光商品时该组必须能清掉，
                    // 且空 ids 请求有返回未过滤商品的风险
                    if (ids.length > 0) {
                        params = { ids: ids.join(","), size: ids.length };
                    }
                }
                if (!params) {
                    return { index, data: [] };
                }
                const result = await getProductsList({
                    ...params,
                    shopId: shopId > -1 ? shopId : undefined
                });
                return { index, data: result.records };
            } catch (error) {
                console.error(`Error fetching product group ${index}:`, error);
                return { index, data: [] };
            }
        });

        const results = await Promise.all(promises);
        if (seq !== fetchSeqRef.current) {
            return;
        }
        const next: Record<number, any[]> = {};
        results.forEach(({ index, data }) => {
            next[index] = data;
        });
        setProductGroupsList(next);
        setIsLoading(false);
    };

    const commonStyle = useMemo(() => {
        return formatCommonStyle(module.moduleStyle ?? {}, module.contentStyle ?? {}, module.subTitle ?? {});
    }, [module.moduleStyle, module.contentStyle, module.subTitle]);

    const showB2bText = useMemo(() => isShowB2bPriceText(), []);

    const picScaleMap: { [key: string]: string } = {
        "3:2": "calc(100% / 3 * 2)",
        "1:1": "calc(100% / 1 * 1)",
        "3:4": "calc(100% / 3 * 4)",
        "16:9": "calc(100% / 16 * 9)"
    };

    const formtMap: { [key: string]: string } = {
        天: "DD",
        时: "HH",
        分: "mm",
        秒: "ss",
        毫秒: "SSS"
    };
    const formtText = useMemo(() => {
        let str = "";
        if (module.timeContent && module.timeContent.length > 0) {
            for (let index = 0; index < module.timeContent.length; index++) {
                const element = module.timeContent[index];
                if (element) {
                    str += formtMap[element];
                    if (index < module.timeContent.length - 1) {
                        str += ":";
                    }
                }
            }
        }
        return str;
    }, [module.timeContent]);

    const [imgHeight, setImgHeight] = useState(0);
    const [windowWidth, setWindowWidth] = useState(Taro.getSystemInfoSync().windowWidth);
    const height = useMemo(() => {
        let num = imgHeight;
        if (module.showProductPrice) {
            num += designPxToDevicePx(31, windowWidth);
        }
        if (module.crossedOutPrice) {
            num += designPxToDevicePx(30, windowWidth);
        }
        return num;
    }, [imgHeight, windowWidth, module.showProductPrice, module.crossedOutPrice]);

    const getImgHeight = async () => {
        try {
            const res = await getElementRect(".goods-img", rootRef.current);
            if (res) {
                setImgHeight(res.height);
            }
        } catch (error) {
            console.error(error);
        }
    };

    // 一屏两卡改走 Taro 原生 displayMultipleItems=2（与旧 tig-swiper 同口径）：
    // 此前以异步量测的 previous/next-margin 拼 slide 宽/2——margin 初值 0、Swiper 按 0
    // 初始化后，Taro 4.3.2 H5 Swiper 对 margin prop 无 Watch/重排路径，迟到的 margin
    // 只改容器 CSS、slide 宽不更新，画布恒只显 1 个商品（2026-11-21 用户实测）。
    // displayMultipleItems 在 H5 核心直接映射 SwiperJS slidesPerView 并带 Watch 重置，
    // 首屏即定型、无量测依赖。右侧小图同理弃 getImageInfo 异步量宽（初值 0 宽、
    // 量测失败恒 0），改 Image heightFix 定高 40rpx、宽按原图比（见 index.scss）。

    // 对应旧 uni.onWindowResize / onUnmounted offWindowResize（nextTick → setTimeout 0）
    useEffect(() => {
        const windowResizeCallback = () => {
            setWindowWidth(Taro.getSystemInfoSync().windowWidth);
            if ((module.productGroups ?? []).length > 0) {
                setTimeout(() => {
                    void getImgHeight();
                }, 80);
            }
        };
        Taro.onWindowResize(windowResizeCallback);
        return () => {
            Taro.offWindowResize(windowResizeCallback);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // 各组来源签名：逐组 pruductList 的 productId 以 , 连接、组间以 | 连接，并带
    // 来源判别/分类/标签/数量（我方新增逐组来源后，切换来源或改分类/标签/数量
    // 也必须重拉）。编辑器嵌入语境下组件按 moduleIndex 保活不重挂，原挂载取数
    // 一次的语义必须补成「签名变化即重拉」——增删/替换/重排/跨组互换任一变化
    // 签名必变（与 customProduct 以 pruductList 为 effect 依赖同口径）。
    const productGroupsSignature = useMemo(() => {
        return (module.productGroups ?? [])
            .map(
                (group: any) =>
                    `${group.productSelectType ?? ""}:${group.productCategoryId ?? ""}:${group.productTag ?? ""}:${
                        group.productNumber ?? ""
                    }:${(group.pruductList ?? []).map((item: any) => item.productId).join(",")}`
            )
            .join("|");
    }, [module.productGroups]);

    // 对应旧 onMounted + id 签名变化重拉
    useEffect(() => {
        if ((module.productGroups ?? []).length > 0) {
            void getProductGroupsList();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [productGroupsSignature]);

    // 列表加载完成后延迟 350ms 量图高（slidesPerView=2 首屏定型，此处量到的即最终几何）
    useEffect(() => {
        if (!isLoading) {
            const timer = setTimeout(() => {
                void getImgHeight();
            }, 350);
            return () => {
                clearTimeout(timer);
            };
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isLoading]);

    return (
        <View
            ref={rootRef}
            className="module-ad-con decorate-mixed-product-display"
            style={
                commonStyle.moduleStyle.boxPaddingBottom +
                commonStyle.moduleStyle.boxPaddingTop +
                // 旧模板 boxPaddingBottom 被拼接了两次，按源码原样保留
                commonStyle.moduleStyle.boxPaddingBottom +
                commonStyle.moduleStyle.boxPadding +
                commonStyle.moduleStyle.backgroundSize +
                commonStyle.moduleStyle.backgroundImage
            }
        >
            <View
                className="module-ad-content"
                style={
                    commonStyle.moduleContentStyle.backgroundImage +
                    commonStyle.moduleContentStyle.backgroundSize +
                    commonStyle.moduleContentStyle.boxRadius2 +
                    commonStyle.moduleContentStyle.boxShadow +
                    commonStyle.moduleContentStyle.innerPadding
                }
            >
                <View className="comp">
                    <View className="cont">
                        <View
                            onClick={() => {
                                resolveMoreUrl(module.productGroups[0]?.moreLink) && redirect({ url: resolveMoreUrl(module.productGroups[0]?.moreLink) });
                            }}
                        >
                            <View className="mk-title" style={`color:${module.moduleColor.titleColor}`}>
                                <Text className="line1">{t(module.productGroups[0]?.groupTitle)}</Text>
                                {Number(module.showCountdown) === 1 && (
                                    <View className="time" style={`background:${module.moduleColor.countdownBackgroundColor}; color:${module.moduleColor.countdownColor}`}>
                                        {new Date().getTime() > Number(module.dailyTime?.[0]) ? (
                                            <CommonCountdown
                                                countdownType={module.countdownType}
                                                format={formtText}
                                                dailyTime={module.dailyTime}
                                                specifyTime={module.specifyTime}
                                                color={module.moduleColor.countdownColor}
                                            />
                                        ) : (
                                            t("活动未开始")
                                        )}
                                    </View>
                                )}
                            </View>
                            <View className="mk-stitle line1" style={`color:${module.moduleColor.sellingPointColor}`}>
                                {t(module.productGroups[0]?.groupSubTitle)}
                            </View>
                        </View>
                        <View className="custom-page-modules-mixed-product-display-item-box">
                            {/* 旧 tig-swiper（:display-multiple-items="2"）一屏两卡：circular 固定 true、autoplay=false、dot=false；
                                Taro 4.3.2 H5 原生支持 displayMultipleItems（映射 slidesPerView），按原口径直用，
                                不再走异步量测 margin 方案（margin 迟到不重排、恒显 1 个，2026-11-21 修复） */}
                            <Swiper
                                displayMultipleItems={2}
                                style={{ height: height + "px" }}
                                circular
                                indicatorDots={false}
                                autoplay={false}
                                duration={500}
                            >
                                {(productGroupsList[0] || []).map((item: any, key: number) => (
                                    <SwiperItem key={key}>
                                        <View
                                            className="item"
                                            onClick={() => item.productId && redirect({ url: urlFormat({ path: "product", data: { id: item.productId } }) })}
                                        >
                                            <View className="goods-img" style={`padding-top: ${picScaleMap[module.picScale!] ?? picScaleMap["1:1"]}; border-radius: ${designPxToRpx(module.productRadius)}`}>
                                                <View
                                                    className="img"
                                                    style={`padding-top: ${picScaleMap[module.picScale!] ?? picScaleMap["1:1"]};
                                                border-radius: ${designPxToRpx(module.productRadius)};
                                                background-size: ${module.picFillType};
                                                background-image: url(${productImage(item)});`}
                                                />
                                            </View>
                                            {Number(module.showProductPrice) === 1 && (
                                                <View className="price-box">
                                                    <View
                                                        className="price"
                                                        style={`background: ${module.moduleColor.priceBackgroundColor}; color: ${module.moduleColor.priceColor}; font-weight: ${module.priceWeight || 700}; font-family: font1`}
                                                    >
                                                        <FormatPrice displayPrice
                                                            fontStyle={{ fontSize: "24rpx", lineHeight: 1 } as any}
                                                            currencyStyle={{ fontSize: "24rpx" } as any}
                                                            decimalsStyle={{ fontSize: "24rpx" } as any}
                                                            priceData={item.productPrice}
                                                        />
                                                    </View>
                                                </View>
                                            )}
                                            {Number(module.crossedOutPrice) === 1 && Number(item.marketPrice) > 0 && !showB2bText && (
                                                <View className="origin">
                                                    <View style={`color: ${module.moduleColor.crossedOutPriceColor};text-decoration: line-through;`}>
                                                        <FormatPrice displayPrice fontStyle={{ fontSize: "24rpx", textDecoration: "line-through" } as any} priceData={item.marketPrice} />
                                                    </View>
                                                </View>
                                            )}
                                        </View>
                                    </SwiperItem>
                                ))}
                            </Swiper>
                        </View>
                    </View>
                    <View className="line-box">
                        <View className="custom-page-modules-mixed-product-display-line" style={`background:${module.moduleColor.lineColor}`} />
                    </View>
                    <View className="cont">
                        <View
                            onClick={() => {
                                resolveMoreUrl(module.productGroups[1]?.moreLink) && redirect({ url: resolveMoreUrl(module.productGroups[1]?.moreLink) });
                            }}
                        >
                            <View className="mk-title line1" style={`color:${module.moduleColor.titleColor}`}>
                                <Text className="line1">{t(module.productGroups[1]?.groupTitle)}</Text>
                                {module.rightPic?.picUrl ? (
                                    <Image className="mpd-right-pic" src={imageFormat(module.rightPic.picUrl)} mode="heightFix" />
                                ) : null}
                            </View>
                            <View className="mk-stitle line1" style={`color:${module.moduleColor.sellingPointColor}`}>
                                {t(module.productGroups[1]?.groupSubTitle)}
                            </View>
                        </View>
                        <View className="custom-page-modules-mixed-product-display-item-box">
                            <Swiper
                                displayMultipleItems={2}
                                style={{ height: height + "px" }}
                                circular
                                indicatorDots={false}
                                autoplay={false}
                                duration={500}
                            >
                                {(productGroupsList[1] || []).map((item: any, key: number) => (
                                    <SwiperItem key={key}>
                                        <View
                                            className="item"
                                            onClick={() => item.productId && redirect({ url: urlFormat({ path: "product", data: { id: item.productId } }) })}
                                        >
                                            <View className="goods-img" style={`padding-top: ${picScaleMap[module.picScale!] ?? picScaleMap["1:1"]}; border-radius: ${designPxToRpx(module.productRadius)}`}>
                                                <View
                                                    className="img"
                                                    style={`padding-top: ${picScaleMap[module.picScale!] ?? picScaleMap["1:1"]};
                                                border-radius: ${designPxToRpx(module.productRadius)};
                                                background-size: ${module.picFillType};
                                                background-image: url(${productImage(item)});`}
                                                />
                                            </View>
                                            {Number(module.showProductPrice) === 1 && (
                                                <View className="price-box">
                                                    <View
                                                        className="price"
                                                        style={`background: ${module.moduleColor.priceBackgroundColor}; color: ${module.moduleColor.priceColor}; font-weight: ${module.priceWeight || 700}; font-family: font1`}
                                                    >
                                                        <FormatPrice displayPrice
                                                            fontStyle={{ fontSize: "24rpx", lineHeight: 1 } as any}
                                                            currencyStyle={{ fontSize: "24rpx" } as any}
                                                            decimalsStyle={{ fontSize: "24rpx" } as any}
                                                            priceData={item.productPrice}
                                                        />
                                                    </View>
                                                </View>
                                            )}
                                            {Number(item.marketPrice) > 0 && Number(module.crossedOutPrice) === 1 && !showB2bText && (
                                                <View className="origin">
                                                    <View style={`color: ${module.moduleColor.crossedOutPriceColor};text-decoration: line-through;`}>
                                                        <FormatPrice displayPrice fontStyle={{ fontSize: "24rpx", textDecoration: "line-through" } as any} priceData={item.marketPrice} />
                                                    </View>
                                                </View>
                                            )}
                                        </View>
                                    </SwiperItem>
                                ))}
                            </Swiper>
                        </View>
                    </View>
                </View>
            </View>
        </View>
    );
}
