import { useContext, useMemo } from "react";
import { View, Image } from "@tarojs/components";
import CategoryTabs from "./CategoryTabs";
import Taro from "@tarojs/taro";

import ImageSearchEntry from "@/components/imageSearchEntry";
import { HeaderLangEntryContext, showModuleLangEntry } from "@/components/mainHeader/langEntry";
import TigSelectLang from "@/components/tig/tig-select-lang/TigSelectLang";
import { usecatnavStore } from "@/store/catnav";
import { useConfigStore } from "@/store/config";
import { imageFormat } from "@/utils/format";
import { designPxToRpx } from "@/components/modules";
import { isOverseas } from "@/utils";
import { t } from "@/utils/i18n";

import "./index.scss";

interface Props {
    module: any;
    scrollTop?: number;
    /** 店铺内分类导航：搜索/以图搜图带上店铺作用域 */
    shopId?: number;
    onChangeCatNav?: (data: any) => void;
    onIsCut?: (val: boolean) => void;
}

/** 分类导航（自旧 catNav/index.vue 移植，含搜索框入口/语言切换/横滑分类） */
export default function CatNav({ module, shopId = -1, onChangeCatNav, onIsCut }: Props) {
    const catColor = usecatnavStore((s) => s.catColor);
    const navHeight = useConfigStore((s) => s.navHeight);
    // 去重【原版有·v5.8.67】：首页顶部入口占位时模块入口让位；无 Provider 默认 false
    const hasHeaderLangEntry = useContext(HeaderLangEntryContext);
    const showModuleLang = showModuleLangEntry({ overseas: isOverseas(), hasHeaderLangEntry });

    const logoHeight = "height:" + designPxToRpx(module.logoHeight) + ";";
    const searchText = module.searchText ? t(module.searchText) : t("搜索商品");
    const searchFormat = useMemo(
        () => ({
            itemBackgroundColor: "background-color:" + module.itemBackgroundColor + ";",
            searchTextColor: "color:" + module.searchTextColor + ";",
            itemRadius: "border-radius:" + designPxToRpx(module.itemRadius) + ";",
            paddingRight: "padding-right:" + designPxToRpx(module.boxPadding) + ";",
            paddingLeft: "padding-left:" + designPxToRpx(module.boxPadding) + ";"
        }),
        [module]
    );

    const handleSkip = () => {
        Taro.navigateTo({
            url: shopId > -1 ? `/pages/search/index?shopId=${shopId}` : "/pages/search/index"
        }).catch(() => {});
    };

    return (
        <View className="module-ad-con module-cat_nav">
            <View className="catNav-warp">
                <View
                    className="catNav-con"
                    style={`background-color: ${module.backgroundColor};padding-top:${designPxToRpx(module.boxPaddingTop)};padding-bottom:${designPxToRpx(
                        module.boxPaddingBottom
                    )};background-image: url(${imageFormat(module.navBackgroundPic?.picUrl || "")});background-position: center bottom;background-size: 100% auto;${
                        catColor !== "" ? `background:${catColor}` : ""
                    }`}
                >
                    <View className="catnav-item" style={`padding-top:${navHeight - 110}rpx;`}>
                        <View className="item-content">
                            <View>
                                <Image
                                    className="catnav-logo"
                                    mode="aspectFit"
                                    style={logoHeight}
                                    src={imageFormat(module.logoPic?.picUrl || "")}
                                />
                                <View className="search-lang-box">
                                    <View className="default-search" style={searchFormat.paddingRight + searchFormat.paddingLeft} onClick={handleSkip}>
                                        <View className="default-search-config catnav-search" style={searchFormat.itemBackgroundColor + searchFormat.itemRadius}>
                                            <View className="iconfont-h5 icon-sousuo" />
                                            <View className="catnav-search-text" style={searchFormat.searchTextColor}>
                                                {searchText}
                                            </View>
                            <ImageSearchEntry shopId={shopId} />
                                        </View>
                                    </View>
                                    {showModuleLang && <TigSelectLang />}
                                </View>
                            </View>

                            <CategoryTabs module={module} onChangeCatNav={onChangeCatNav} onIsCut={onIsCut} />
                        </View>
                    </View>
                </View>
            </View>
        </View>
    );
}
