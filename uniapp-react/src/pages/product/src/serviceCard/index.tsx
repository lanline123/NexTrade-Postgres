import { convertInlineRpx } from "@/utils/inlineRpxH5";
import { useState } from "react";
import { Image, ScrollView, Text, View } from "@tarojs/components";
import TigPopup from "@/components/tig/tig-popup/TigPopup";

import type { ServiceList } from "@/types/product/product";
import { staticResource } from "@/utils";
import { t } from "@/utils/i18n";

import "./index.scss";

interface Props {
    serviceList?: ServiceList[];
    separated?: boolean;
    compact?: boolean;
}

/**
 * 服务保障卡片（自旧 pages/product/src/serviceCard.vue 移植）
 * - 列表展示商品服务名，点击弹窗展示服务详情
 * - 旧 tig-popup → TigPopup 共享座位（bottom + 10px 圆角）
 */
export default function ServiceCard({ serviceList = [], separated = false, compact }: Props) {
    const [show, setShow] = useState(false);

    return (
        <>
            {compact ? <View className="pd-section pd-line pd-services" onClick={() => setShow(true)}>
                <Text>{t("服务")}</Text>
                <View className="pd-service-list">
                    {serviceList.map(item => (
                        <View className="pd-service-item" key={item.productServiceId}>
                            <Text>{item.productServiceName}</Text>
                        </View>
                    ))}
                </View>
                <Text>›</Text>
            </View> : <View className={`service-card-box ${separated ? "service-card-box--separated" : ""}`}>
                <View className="service-card" onClick={() => setShow(true)}>
                    {serviceList.map((item) => (
                        <View key={item.productServiceId} className="service-card-item">
                            <Text className="item-text line1">{item.productServiceName}</Text>
                            <Text className="iconfont-h5 icon-a-gengduo20" />
                        </View>
                    ))}
                </View>
            </View>}

            {/* 旧 <tig-popup v-model:show="show" :show-close="false" background-color="#fff"> → NutUI Popup（bottom + 10px 圆角） */}
            <TigPopup
                visible={show}
                position="bottom"
                closeable={false}
                onClose={() => {
                    setShow(false);
                }}
                style={{ background: "#fff", borderRadius: convertInlineRpx("12rpx 12rpx 0 0") }}
            >
                <View className="service-popup">
                    <View className="popup-title-box">
                        <View className="product-service-card-title">{t("服务保障")}</View>
                        <View
                            className="close-icon"
                            onClick={() => {
                                setShow(false);
                            }}
                        >
                            <Image className="close-icon-img" src={staticResource("order/close.png")} />
                        </View>
                    </View>

                    {/* 旧 <scroll-view scroll-y class="product-service-card-popup-content"> → ScrollView */}
                    <ScrollView className="product-service-card-popup-content" scrollY>
                        {serviceList.map((item) => (
                            <View key={item.productServiceId} className="content-item">
                                <View className="item-title">{item.productServiceName}</View>
                                {item.productServiceDesc ? <View className="item-content">{item.productServiceDesc}</View> : null}
                            </View>
                        ))}
                    </ScrollView>
                </View>
            </TigPopup>
        </>
    );
}
