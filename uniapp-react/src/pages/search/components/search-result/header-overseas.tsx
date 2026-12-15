import Taro from "@tarojs/taro";
import { ScrollView, Text, View } from "@tarojs/components";

import ImageSearchEntry from "@/components/imageSearchEntry";
import { t } from "@/utils/i18n";

import "./header-overseas.scss";

interface Props {
    keyword: string;
    scrollLeft: number;
    // 店铺内搜索时透传给以图搜图
    shopId?: number | string;
    onToSearch?: () => void;
}

/**
 * 海外版搜索头（自 Java search-result/header-overseas.vue 移植）。
 * 由结果页外层 fixed 容器吸顶，组件内不再单独 fixed；返回键在无历史页时回首页。
 */
export default function HeaderOverseas({ keyword, scrollLeft, shopId, onToSearch }: Props) {
    const previousPage = () => {
        const pages = Taro.getCurrentPages();
        if (pages.length > 1) {
            Taro.navigateBack();
            return;
        }
        void Taro.switchTab({ url: "/pages/index/index" });
    };

    return (
        <View className="header-overseas">
            <View className="header acea-row row-center-wrapper">
                <View
                    className="back-icon"
                    onClick={(event) => {
                        event.stopPropagation();
                        previousPage();
                    }}
                >
                    <Text className="iconfont-h5 icon-fanhui" />
                </View>
                <View
                    className="row-between-wrapper input"
                    onClick={(event) => {
                        event.stopPropagation();
                        onToSearch?.();
                    }}
                >
                    <Text className="iconfont-h5 icon-a-34 search-icon" />
                    {!keyword ? (
                        <View className="txt">{t("请输入搜索内容")}</View>
                    ) : (
                        <ScrollView
                            className="keyword-scroll"
                            scrollX
                            enableFlex
                            scrollLeft={scrollLeft}
                            showScrollbar={false}
                        >
                            <View className="keyword-tag">
                                <Text className="keyword-text">{keyword}</Text>
                            </View>
                        </ScrollView>
                    )}
                    <ImageSearchEntry shopId={shopId} color="#1a1a1a" flushRight />
                </View>
            </View>
        </View>
    );
}
