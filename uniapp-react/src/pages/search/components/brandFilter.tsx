import { convertInlineRpx } from "@/utils/inlineRpxH5";
import { Text, View } from "@tarojs/components";

import TigButton2 from "@/components/tig/tig-button2/TigButton2";
import type { Brand } from "@/types/search/search";
import { t } from "@/utils/i18n";

import { toggleBrandId } from "../composables";

import "./filterPanel.scss";

interface Props {
    brandList?: Brand[];
    /** v-model:brandIds */
    brandIds?: number[];
    onBrandIdsChange?: (next: number[]) => void;
    total?: number;
    isLoading?: boolean;
    onChange?: () => void;
    onBrandReset?: () => void;
    onClose?: () => void;
}

/**
 * 海外版品牌下拉面板（自 Java pages/search/components/brandFilter.vue 移植）。
 * 受控组件：点击只回传新数组，接口刷新与选中态的 ref 镜像由结果页统一维护。
 */
export default function BrandFilter({
    brandList = [],
    brandIds = [],
    total = 0,
    isLoading = false,
    onBrandIdsChange,
    onChange,
    onBrandReset,
    onClose
}: Props) {
    const onChangeBrand = (item: Brand) => {
        onBrandIdsChange?.(toggleBrandId(brandIds, item.brandId));
        onChange?.();
    };

    return (
        <View className="brand-box" onClick={(event) => event.stopPropagation()}>
            <View className="brand-box-content">
                <View className="brand-title">{t("品牌")}</View>
                <View className="brand-list">
                    {brandList.map((item, index) => {
                        const active = brandIds.includes(item.brandId);
                        return (
                            <View
                                className={`brand-item${active ? " active" : ""}`}
                                key={item.brandId || index}
                                onClick={() => onChangeBrand(item)}
                            >
                                <Text className="line1">{item.brandName}</Text>
                            </View>
                        );
                    })}
                </View>
            </View>

            <View className="brand-btn">
                <TigButton2 className="btn" style={{ height: convertInlineRpx("63rpx") }} loading={isLoading} onClick={() => onBrandReset?.()}>
                    {t("重置")}
                </TigButton2>
                <TigButton2 className="btn" style={{ height: convertInlineRpx("63rpx") }} theme onClick={() => onClose?.()}>
                    <Text>
                        {t("显示")} {Number(total) || 0} {t("个结果")}
                    </Text>
                </TigButton2>
            </View>
        </View>
    );
}
