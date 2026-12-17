import { useMemo } from "react";
import { View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import ImageSearchEntry from "@/components/imageSearchEntry";
import { designPxToRpx, formatFrame } from "@/components/modules";
import { t } from "@/utils/i18n";

import "./index.scss";

interface Props {
    module: any;
    /** 店铺/门店内搜索：由店铺分发器传入，> -1 时搜索结果按该店铺收口 */
    shopId?: number;
    /** 首页频道 key：配送频道（delivery）下搜索默认搜门店 */
    channelKey?: string;
}

/** 搜索栏模块（自旧 modules/searchBar/index.vue 移植） */
export default function SearchBar({ module, shopId = -1, channelKey }: Props) {
    const frame = module?.frame;
    const frameFormat = useMemo(() => formatFrame(frame ?? {}), [frame]);
    const allFormat = useMemo(
        () => ({
            itemBackgroundColor: `background-color: ${module?.frame?.itemBackgroundColor};`,
            itemHeight: `height: ${designPxToRpx(frame?.itemHeight ?? 35)};`,
            itemBorderRadius: `border-radius: ${designPxToRpx(frame?.itemRadius ?? 0)};`,
            textColor: `color: ${module?.frame?.textColor};`
        }),
        [module]
    );

    // Java useDecorateChannel：仅首页分频道时由分发器下发 channelKey；配送频道默认搜门店。
    const isStoreSearch = channelKey === "delivery";

    const search = () => {
        if (shopId > -1) {
            Taro.navigateTo({
                url: `/pages/search/index?shopId=${shopId}`
            }).catch(() => {});
            return;
        }
        Taro.navigateTo({
            url: isStoreSearch ? "/pages/search/index?searchType=store" : "/pages/search/index"
        }).catch(() => {});
    };

    return (
        <View
            className="module-ad-con decorate-search-bar module-search_bar"
            style={frameFormat.boxPadding + frameFormat.boxPaddingTop + frameFormat.boxPaddingBottom}
        >
            <View className="module-ad-content" style={frameFormat.backgroundColor + " " + allFormat.itemBorderRadius}>
                <View className="searchBar-warp">
                    <View className="searchBar-con">
                        <View className="searchBar-item">
                            <View className="item-content">
                                <View className="item-search-con">
                                    <View
                                        className="item-search-form"
                                        style={allFormat.itemBackgroundColor + allFormat.itemBorderRadius + allFormat.itemHeight + allFormat.textColor}
                                        onClick={search}
                                    >
                                        <View className="iconfont-h5 icon-sousuo" />
                                        <View className="item-search-input">{t(module?.text ?? "搜索商品")}</View>
                                        {/* Java v-if="!isStoreSearch"：配送频道搜门店时不显示以图搜图 */}
                                        {!isStoreSearch && <ImageSearchEntry shopId={shopId} />}
                                    </View>
                                </View>
                            </View>
                        </View>
                    </View>
                </View>
            </View>
        </View>
    );
}
