import { Fragment, useState } from "react";
import { Image, RichText, View } from "@tarojs/components";

import { formatRichText } from "@/utils";
import { imageFormat } from "@/utils/format";
import { t } from "@/utils/i18n";
import PaidReading from "../PaidReading";
import DeliveryFiles from "@/components/deliveryFiles";
import type { DeliveryFileItem } from "@/api/product/product";
import AfterSaleService from "../afterSaleService";

import "./index.scss";

interface Props {
    descArr?: Array<any>;
    productId?: number | null;
    productType?: number;
    skuId?: number;
    isBuy?: number;
    paidContent?: Array<any> | string;
    deliveryFiles?: DeliveryFileItem[];
}

/**
 * 商品详情内容组件（自旧 pages/product/src/productContent.vue 移植）
 * - 展示商品规格参数表格
 * - 富文本渲染商品详情描述
 * - 售后服务说明弹窗
 */
export default function ProductContent({ skuId, descArr = [], productId = null, productType = 1, isBuy = 0, paidContent = [], deliveryFiles = [] }: Props) {
    const [tabIndex, setTabIndex] = useState(0);
    // 对应旧 formState（v-model:form-state 传给 afterSaleService 的双向值）
    const [formState, setFormState] = useState<any>({});

    return (
        <View className="product-product-content-product-card-row product-detail-area">
            <View className="tab-box flex align-center justify-around">
                <View
                    className={`tab ${tabIndex == 0 ? "active" : ""}`}
                    onClick={() => {
                        setTabIndex(0);
                    }}
                >
                    {t("商品介绍")}
                </View>
                {productType===4&&<View className={tabIndex===2?"tab active":"tab"} onClick={()=>setTabIndex(2)}>{t("付费内容")}</View>}
                {/* 旧 formState.showTemplateContent：formState 由售后子组件回写后才显示该页签 */}
                {formState.showTemplateContent ? (
                <View
                    className={`tab ${tabIndex == 1 ? "active" : ""}`}
                    onClick={() => {
                        setTabIndex(1);
                    }}
                >
                    {t("售后服务")}
                </View>
                ) : null}
            </View>
            {tabIndex == 0 ? (
                <View className="default">
                    {productType !== 4 && isBuy === 1 ? <DeliveryFiles files={deliveryFiles} /> : null}

                    {descArr.map((item, index) => (
                        <Fragment key={index}>
                            {item.type == "pic" ? (
                                <View className="desc-pic-item">
                                    <Image lazyLoad src={imageFormat(item?.pic || "")} className="slide-image" mode="widthFix" />
                                </View>
                            ) : null}
                            {item.type == "text" ? <RichText className="desc-text-item" nodes={formatRichText(item.html)} /> : null}
                        </Fragment>
                    ))}
                </View>
            ) : null}
            {tabIndex===2&&productType===4&&<PaidReading key={skuId} {...{skuId,isBuy,paidContent,deliveryFiles}}/>}
            {/* 旧 v-show → display 控制 */}
            <View className="default" style={{ display: tabIndex == 1 ? undefined : "none" }}>
                {/* 旧 v-model:form-state → formState + onUpdateFormState 回传合并 */}
                <AfterSaleService id={productId ?? undefined} formState={formState} onUpdateFormState={(val) => setFormState(val)} />
            </View>
        </View>
    );
}
