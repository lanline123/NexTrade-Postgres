import { useEffect, useMemo, useRef, useState } from "react";
import { Image, View } from "@tarojs/components";

import { designPxToRpx, formatCommonStyle } from "@/components/modules";
import { urlFormat, imageFormat, productImage } from "@/utils/format";
import { redirect, trim } from "@/utils";
import { getProductsList } from "@/api/common";
import CommonBuyButton from "@/pages/customPage/modules/commonBuyButton/index";
import { isShowB2bPriceText } from "@/utils/b2bPrice";
import FormatPrice from "@/components/format-price/FormatPrice";
import { t } from "@/utils/i18n";

import "./index.scss";

interface Props {
    module: any;
    moduleIndex?: number;
    index?: number;
    shopId?: number;
}

export default function GroupSliding({ module, shopId = -1 }: Props) {
    const commonStyle = useMemo(() => {
        return formatCommonStyle(module.moduleStyle ?? {}, module.contentStyle ?? {}, module.subTitle ?? {});
    }, [module.moduleStyle, module.contentStyle, module.subTitle]);

    const productImageRadius = useMemo(() => {
        const radius = designPxToRpx(module.productPicRadius);
        return radius ? (module.productPicRightRadius ? radius : `${radius} 0 0 ${radius}`) : "";
    }, [module.productPicRadius, module.productPicRightRadius]);

    // 旧 computed 一次性读取（非响应式依赖），React 侧挂载时求值一次
    const showB2bText = useMemo(() => isShowB2bPriceText(), []);

    const rankingImgs = [
        "https://nlatstore.cn-qingdao.oss.aliyuncs.com/img/gallery/202411/1732094008g4ZMmuQbNcBlYrNCuz.png",
        "https://nlatstore.cn-qingdao.oss.aliyuncs.com/img/gallery/202411/1732094013OJOLUek96BizcTvwmU.png",
        "https://nlatstore.cn-qingdao.oss.aliyuncs.com/img/gallery/202411/17320940168dzp9YD5LbpcMMjqe9.png"
    ];

    const formatLabel = (label: string) => {
        return (label ?? "").split("\n");
    };

    // 旧 ref({}) 按分组下标写入（Vue proxy 自动响应）；React 侧以 state + 展开写入触发渲染
    const [productGroupsList, setProductGroupsList] = useState<Record<number, any[]>>({});
    // 取数竞态守卫：编辑器内快速切换来源时只有最后一次调用的结果可以落 state
    const fetchSeqRef = useRef(0);
    const getProductsListData = () => {
        const seq = ++fetchSeqRef.current;
        (module.groupList || []).forEach(async (group: any, index: number) => {
            // 逐组来源【我方新增】：productSelectType 2 按分类（标量 productCategoryId）/
            // 3 按标签（productTag→introType）走 product/product/list 动态取数，数量
            // productNumber 优先、未配时按该组现有快照数、无快照按演示组展示数 5；
            // 未选分类/未选标签不发请求、该组清空。无字段或=1 走原 productList ids
            // 拉取，旧数据行为不变（快照键 productList 与 combo/mixed 的 pruductList
            // 并存为存量现状，不改名）。组内标签行仍按下标对齐取数结果。
            const selectType = [2, 3].includes(Number(group.productSelectType)) ? Number(group.productSelectType) : 1;
            const snapshot: any[] = Array.isArray(group.productList) ? group.productList : [];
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
                            size: Number(group.productNumber) > 0 ? Number(group.productNumber) : snapshot.length || 5
                        };
                    }
                } else if (selectType === 3) {
                    const introType = String(group.productTag ?? "").trim();
                    if (introType) {
                        params = {
                            page: 1,
                            introType,
                            size: Number(group.productNumber) > 0 ? Number(group.productNumber) : snapshot.length || 5
                        };
                    }
                } else if (snapshot.length > 0) {
                    const ids = snapshot.map((item: any) => item.productId);
                    params = { ids: ids.join(","), size: ids.length };
                }
                if (!params) {
                    if (seq === fetchSeqRef.current) {
                        setProductGroupsList((prev) => ({ ...prev, [index]: [] }));
                    }
                    return;
                }
                const result = await getProductsList({
                    ...params,
                    shopId: shopId > -1 ? shopId : undefined
                });
                if (seq === fetchSeqRef.current) {
                    setProductGroupsList((prev) => ({ ...prev, [index]: result.records }));
                }
            } catch (error) {
                console.error(error);
            }
        });
    };

    // 各组来源签名：编辑器嵌入语境下组件保活不重挂，来源/分类/标签/数量/快照 ids
    // 任一变化即逐组重拉（店面静态数据只在挂载时拉一次，行为不变）
    const groupListSignature = useMemo(
        () =>
            (module.groupList || [])
                .map(
                    (group: any) =>
                        `${group.productSelectType ?? ""}:${group.productCategoryId ?? ""}:${group.productTag ?? ""}:${
                            group.productNumber ?? ""
                        }:${(group.productList || []).map((item: any) => item.productId).join(",")}`
                )
                .join("|"),
        [module.groupList]
    );

    // 旧版在 setup 阶段直接调用（非 onMounted）；React 侧以挂载 effect 等价 + 来源签名变化重拉
    useEffect(() => {
        getProductsListData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [groupListSignature, shopId]);

    return (
        <View
            className="module-ad-con decorate-group-sliding"
            style={
                commonStyle.moduleStyle.boxPaddingTop +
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
                    commonStyle.moduleContentStyle.boxRadius +
                    commonStyle.moduleContentStyle.boxShadow +
                    commonStyle.moduleContentStyle.innerPadding
                }
            >
                <View>
                    <View className="groupsliding">
                        {(module.groupList ?? []).map((group: any, index: number) => (
                            <View
                                key={index}
                                className="slide-box"
                                style={`background-color: ${group.backgroundColor}; border-radius: ${designPxToRpx(module.groupRadius)};width: ${module.groupWidth}%;flex-shrink: 0;`}
                            >
                                <View
                                    className="bg_title"
                                    onClick={() => urlFormat(group.titleLink) && redirect({ url: urlFormat(group.titleLink) })}
                                >
                                    <View className="title_box">
                                        <Image className="img" mode="heightFix" src={imageFormat(module.moduleColor.titlePic?.picUrl)} />
                                        <View
                                            className="p line1"
                                            style={`color: ${module.moduleColor.titleColor}; font-size: ${designPxToRpx(module.moduleColor.titleSize)}`}
                                        >
                                            {t(group.title)}
                                        </View>
                                    </View>
                                    <View
                                        className="p line1"
                                        style={`color: ${module.moduleColor.subTitleColor}; font-size: ${designPxToRpx(module.moduleColor.subTitleSize)}`}
                                    >
                                        {t(group.subTitle)}
                                    </View>
                                </View>
                                <View
                                    className="custom-page-modules-group-sliding-item-box"
                                    style={`border-radius: ${designPxToRpx(module.groupRadius)}; background:${module.moduleColor.productBackgroundColor}`}
                                >
                                    {(productGroupsList[index] || []).map((item: any, itemIndex: number) => (
                                        <View
                                            key={itemIndex}
                                            className="li"
                                            onClick={() =>
                                                item.productId && redirect({ url: urlFormat({ path: "product", data: { id: item.productId } }) })
                                            }
                                        >
                                            <View className="goods-item" style={`display: flex; border-radius: ${productImageRadius}`}>
                                                <View
                                                    className="goods-img"
                                                    style={`flex-shrink: 0; width: ${module.productPicRatio}%; padding-top: ${module.productPicRatio}%`}
                                                >
                                                    <View
                                                        className="img"
                                                        style={`border-radius: ${productImageRadius};
                                                    background-size: cover;
                                                    background-image: url(${productImage(item)});`}
                                                    />
                                                    {itemIndex <= 2 && !!module.showRanking && (
                                                        <Image mode="widthFix" className="ranking" src={rankingImgs[itemIndex]} />
                                                    )}
                                                </View>
                                                <View className="goods-info" style={`justify-content: center; padding: 0 0 0 20rpx`}>
                                                    {!!module.showProductName && (
                                                        <View
                                                            className="goods-title"
                                                            style={`margin-top: 0;
                                                        height: ${designPxToRpx(module.productNameRow * 18)};
                                                        line-height: 36rpx;
                                                        -webkit-line-clamp: ${module.productNameRow};
                                                        font-weight: ${module.productNameWeight};
                                                        color: rgb(51, 51, 51);
                                                        font-size: ${designPxToRpx(module.productNameSize)};`}
                                                        >
                                                            {item.productName}
                                                        </View>
                                                    )}
                                                    {!!module.showProductLabel && formatLabel(group.label)[itemIndex] && (
                                                        <View className="tag">
                                                            <View
                                                                className="span line1"
                                                                style={`background-color: ${module.moduleColor.labelBackgroundColor};color: ${module.moduleColor.labelTextColor};`}
                                                            >
                                                                {t(trim(formatLabel(group.label)[itemIndex]))}
                                                            </View>
                                                        </View>
                                                    )}
                                                    <View
                                                        className="goods-price-box"
                                                        style={`margin-top: ${designPxToRpx(module.productPriceMarginTop)}`}
                                                    >
                                                        <View className="price-origin-sale">
                                                            <View className="price-origin-icon">
                                                                <View className="price-icon">
                                                                    {!!module.showProductPrice && (
                                                                        <View
                                                                            className="price"
                                                                            style={`color: ${module.moduleColor.productPriceColor}; font-weight: ${module.productPrice_weight || 700}; font-family: font1`}
                                                                        >
                                                                            <FormatPrice displayPrice
                                                                                fontStyle={{ fontSize: designPxToRpx(module.productPrice_size ?? 14) }}
                                                                                currencyStyle={{
                                                                                    fontSize: "22rpx"
                                                                                }}
                                                                                decimalsStyle={{
                                                                                    fontSize: "23rpx"
                                                                                }}
                                                                                priceData={item.price ?? item.productPrice}
                                                                            />
                                                                        </View>
                                                                    )}
                                                                </View>
                                                                {!!module.crossedOutPrice &&
                                                                    item.marketPrice &&
                                                                    Number(item.marketPrice) > 0 &&
                                                                    !showB2bText && (
                                                                        <View
                                                                            className="origin"
                                                                            style={`color: ${module.moduleColor.crossedOutPriceColor}`}
                                                                        >
                                                                            <FormatPrice displayPrice
                                                                                fontStyle={{ fontSize: "22rpx", textDecoration: "line-through" }}
                                                                                priceData={item.marketPrice}
                                                                            />
                                                                        </View>
                                                                    )}
                                                            </View>
                                                        </View>
                                                        {/* 旧 commonBuyButton 无点击跳转，纯样式按钮 */}
                                                        {module.buyBtnStyle && Number(module.buyBtnStyle.showBtn) === 1 && (
                                                            <CommonBuyButton styleOptions={module.buyBtnStyle} />
                                                        )}
                                                    </View>
                                                </View>
                                            </View>
                                        </View>
                                    ))}
                                </View>
                            </View>
                        ))}
                    </View>
                </View>
            </View>
        </View>
    );
}
