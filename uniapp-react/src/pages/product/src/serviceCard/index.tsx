import { useState } from "react";
import { ScrollView, Text, View } from "@tarojs/components";
import { TigBottomSheet, TIG_POPUP_Z_INDEX } from "@/components/tig/tig-popup/TigPopup";

import type { ServiceList } from "@/types/product/product";
import { t } from "@/utils/i18n";

import "./index.scss";

interface Props {
    serviceList?: ServiceList[];
    separated?: boolean;
    compact?: boolean;
}

export default function ServiceCard({ serviceList = [], separated = false, compact }: Props) {
    const [show, setShow] = useState(false);
    const close = () => setShow(false);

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

            <TigBottomSheet
                className="product-service-sheet"
                visible={show}
                closeable={false}
                zIndex={TIG_POPUP_Z_INDEX.high}
                safeAreaInsetBottom
                onClose={close}
            >
                <View className="product-service-header">
                    {t("服务说明")}
                    <View className="product-service-close" aria-label={t("关闭")} onClick={close}>
                        <View className="product-service-cross" />
                    </View>
                </View>
                <ScrollView className="product-service-scroll" scrollY>
                    <View className="product-service-list">
                        {serviceList.map((item) => (
                            <View key={item.productServiceId} className="product-service-item">
                                <View className="product-service-name">{item.productServiceName}</View>
                                {item.productServiceDesc?.trim() && (
                                    <View className="product-service-desc">{item.productServiceDesc}</View>
                                )}
                            </View>
                        ))}
                    </View>
                </ScrollView>
            </TigBottomSheet>
        </>
    );
}
