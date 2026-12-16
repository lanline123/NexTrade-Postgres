import { convertInlineRpx } from "@/utils/inlineRpxH5";
import { Text, View } from "@tarojs/components";

import { t } from "@/utils/i18n";

import "./filter-domestic.scss";

export interface SortTabItem {
    label: string;
    value: string;
    order?: string;
}

interface Props {
    tabList: SortTabItem[];
    tabIndex: string;
    onChangeTab?: (item: SortTabItem) => void;
    onShowDrawer?: () => void;
}

/**
 * 国内版排序/筛选栏（自 Java search-result/filter-domestic.vue 移植）。
 * 默认 / 销量 / 价格 + 右侧筛选入口；激活态与价格升降箭头跟随页面下发的 --search-theme。
 */
export default function FilterDomestic({ tabList, tabIndex, onChangeTab, onShowDrawer }: Props) {
    return (
        <View className="tab-box filter-domestic flex align-center justify-between">
            {tabList.map((item) => {
                const active = tabIndex === item.value;
                const isPrice = item.value === "price";
                return (
                    <View
                        key={item.value}
                        className={`item flex align-center${active ? " active" : ""}`}
                        onClick={() => onChangeTab?.(item)}
                    >
                        <Text>{t(item.label)}</Text>
                        {isPrice ? (
                            <View className="price-ico-box flex flex-column">
                                <Text
                                    className={`iconfont-h5 icon-up${active && item.search-components-search-result-filter-domestic-order === "asc" ? " search-components-search-result-filter-domestic-order" : ""}`}
                                    style={{ fontSize: convertInlineRpx("16rpx") }}
                                />
                                <Text
                                    className={`iconfont-h5 icon-arrowdown${active && item.search-components-search-result-filter-domestic-order === "desc" ? " search-components-search-result-filter-domestic-order" : ""}`}
                                    style={{ fontSize: convertInlineRpx("16rpx") }}
                                />
                            </View>
                        ) : null}
                    </View>
                );
            })}

            <View className="item flex" onClick={() => onShowDrawer?.()}>
                <Text>{t("筛选")}</Text>
                <Text className="iconfont-h5 icon-gengduo1" />
            </View>
        </View>
    );
}
