import { convertInlineRpx } from "@/utils/inlineRpxH5";
import { Text, View } from "@tarojs/components";

import TigButton2 from "@/components/tig/tig-button2/TigButton2";
import type { attrsListData } from "@/types/search/search";
import { t } from "@/utils/i18n";

import { getAttrOptionText } from "../composables";

import "./filterPanel.scss";

interface Props {
    attrItem?: attrsListData;
    /** 当前属性已选中的值 */
    selectedValues?: string[];
    total?: number;
    isLoading?: boolean;
    onChange?: (value: string) => void;
    onAttrReset?: () => void;
    onClose?: () => void;
}

/**
 * 海外版属性下拉面板（自 Java pages/search/components/attrFilter.vue 移植）。
 * 选中态由父级 filterParams.attrs / selectedValues 决定；点击回传选项文本，父级负责切换与刷新。
 */
export default function AttrFilter({
    attrItem = { name: "", values: [] },
    selectedValues = [],
    total = 0,
    isLoading = false,
    onChange,
    onAttrReset,
    onClose
}: Props) {
    const values = attrItem?.values ?? [];

    return (
        <View className="brand-box" onClick={(event) => event.stopPropagation()}>
            <View className="brand-box-content">
                <View className="brand-title">{t(attrItem?.name ?? "")}</View>
                <View className="brand-list">
                    {values.map((item, index) => {
                        const optionText = getAttrOptionText(item);
                        const active = selectedValues.includes(optionText);
                        return (
                            <View
                                className={`brand-item${active ? " active" : ""}`}
                                key={index}
                                onClick={() => onChange?.(optionText)}
                            >
                                <Text className="line1">{optionText}</Text>
                            </View>
                        );
                    })}
                </View>
            </View>

            <View className="brand-btn">
                <TigButton2 className="btn" style={{ height: convertInlineRpx("63rpx") }} loading={isLoading} onClick={() => onAttrReset?.()}>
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
