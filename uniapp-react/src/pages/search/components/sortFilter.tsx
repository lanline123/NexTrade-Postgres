import { useState } from "react";
import { Text, View } from "@tarojs/components";

import { t } from "@/utils/i18n";

import "./sortFilter.scss";

export interface SortRadioOption {
    label: string;
    value: string;
    sort: string;
}

interface Props {
    onSortChange?: (val: SortRadioOption) => void;
}

/**
 * 海外版排序下拉面板（自 Java pages/search/components/sortFilter.vue 移植）。
 * 旧版用 up-radio-group；这里用同名 DOM 结构 + 基础 View 复刻：34rpx 圆框、选中 2px 描边 + 20rpx 黑色实心点。
 */
export default function SortFilter({ onSortChange }: Props) {
    const [radioValue, setRadioValue] = useState("");
    const options: SortRadioOption[] = [
        { label: t("推荐"), value: "", sort: "default" },
        { label: t("价格从高到低"), value: "desc", sort: "price" },
        { label: t("价格从低到高"), value: "asc", sort: "price" }
    ];

    const radioChange = (item: SortRadioOption) => {
        setRadioValue(item.value);
        onSortChange?.(item);
    };

    return (
        <View className="sort-filter-box" onClick={(event) => event.stopPropagation()}>
            <View className="sort-filter-title">{t("排序")}</View>
            <View className="sort-radio-group">
                {options.map((item, index) => {
                    const active = item.value === radioValue;
                    return (
                        <View
                            className={`sort-item${active ? " active" : ""}`}
                            key={index}
                            onClick={() => radioChange(item)}
                        >
                            <View className="sort-radio-icon-wrap">
                                <View className="sort-radio-dot" />
                            </View>
                            <Text className="sort-radio-text">{t(item.label)}</Text>
                        </View>
                    );
                })}
            </View>
        </View>
    );
}
