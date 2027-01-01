import { useState } from "react";
import { Image, Text, View } from "@tarojs/components";

import { imageFormat } from "@/utils/format";
import Taro from "@tarojs/taro";
import { t } from "@/utils/i18n";

import "./index.scss";

interface Props {
    images?: string[];
    name?: string;
    normal?: any[];
    overseas?: boolean;
    expanded?: boolean;
}

/**
 * 规格参数卡片（自旧 pages/product/src/attrCard.vue 移植）
 * - 标题栏点击展开/收起
 * - 逐行展示参数名与参数值
 */
export default function AttrCard({ normal = [], images = [], name, overseas = false, expanded }: Props) {
    const [showMore, setShowMore] = useState(false);

    const urls = images.map(url => imageFormat(url)).filter(Boolean);
    const getAllAttrValue = (arr: any[]) => {
        return arr.map((item) => item.attrValue).join("、");
    };

    return (
        <View className={`attr-card-box ${overseas ? "attr-card-box--overseas" : ""}`}>
            <View className="attr-card">
                {!expanded && <View className="attr-card-title" onClick={() => setShowMore(!showMore)}>
                    <View className="title-item"> {t("规格参数")}</View>
                    <Text className={`iconfont-h5 icon-a-gengduo20 ${showMore ? "actvie" : ""}`} />
                </View>}

                {expanded || showMore ? (
                    <View className="attr-card-content">
                        {name && <View className="spec-product-title">{name} {t("参数")}</View>}
                        {urls.length > 0 && <View className="spec-diagrams">
                            {urls.map((src, index) => (
                                <Image key={index} className="spec-diagram" src={src} mode="widthFix"
                                    onClick={() => Taro.previewImage({ urls, current: src })} />
                            ))}
                        </View>}
                        {normal.length > 0 && <View className="spec-table-title">{t("产品参数")}</View>}
                        {normal.map((item, index) => (
                            <View className="attr-card-item" key={index}>
                                <View className="item-name">{item.attrName}</View>
                                <View className="item-value">{getAllAttrValue(item.attrList)}</View>
                            </View>
                        ))}
                    </View>
                ) : null}
            </View>
        </View>
    );
}
