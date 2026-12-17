import { useMemo } from "react";
import { View } from "@tarojs/components";

import ImageSearchEntry from "@/components/imageSearchEntry";
import { designPxToRpx, formatFrame } from "@/components/modules";
import { useImageSearchStore } from "@/store/imageSearch";
import { t } from "@/utils/i18n";
import { redirect } from "@/utils";

import "./index.scss";

interface Props {
    module: any;
}

/** 跨境风搜索栏模块（自旧 modules/searchBar2/index.vue 移植） */
export default function SearchBar2({ module }: Props) {
    // 以图搜图可用性：原版 computed = store.isAvailable(shopId > -1)；本移植无 shopId 入参（全站口径），等价 isAvailable(false)
    const hasImageSearch = useImageSearchStore((s) => s.isAvailable(false));
    const frame = module?.frame;
    const frameFormat = useMemo(() => formatFrame(frame ?? {}), [frame]);
    const allFormat = useMemo(
        () => ({
            itemBackgroundColor: `background-color: ${module?.frame?.itemBackgroundColor};`,
            itemHeight: `height: ${designPxToRpx(frame?.itemHeight ?? 35)};`,
            itemBorderRadius: `border-radius: ${designPxToRpx(frame?.itemRadius ?? 0)};`
        }),
        [module]
    );

    return (
        <View
            className="module-ad-con decorate-search-bar2 module-search_bar"
            style={frameFormat.boxPadding + frameFormat.boxPaddingTop + frameFormat.boxPaddingBottom + frameFormat.backgroundColor}
        >
            <View className="module-ad-content" style={allFormat.itemBackgroundColor + allFormat.itemBorderRadius}>
                <View className="oversea-sousuo-box" onClick={() => redirect({ url: "/pages/search/index" })}>
                    <View className="oversea-sousuo" style={allFormat.itemHeight + allFormat.itemBorderRadius}>
                        {/* 有相机入口时放大镜移到左侧，相机占右侧 */}
                        {hasImageSearch && <View className="iconfont-h5 icon-sousuo2 search-icon-left" />}
                        <View className="placeholder-text" style={{ color: frame?.textColor || "#9c9ea6" }}>{t(module?.text ?? "搜索商品")}</View>
                        <View className="sousuo-icon">
                            <ImageSearchEntry color="#1a1a1a" flushRight />
                            {!hasImageSearch && <View className="iconfont-h5 icon-sousuo2" />}
                        </View>
                    </View>
                </View>
            </View>
        </View>
    );
}
