import { useContext, useMemo } from "react";
import { View, Image, ScrollView } from "@tarojs/components";
import Taro from "@tarojs/taro";

import ImageSearchEntry from "@/components/imageSearchEntry";
import { HeaderLangEntryContext, showModuleLangEntry } from "@/components/mainHeader/langEntry";
import TigSelectLang from "@/components/tig/tig-select-lang/TigSelectLang";
import { usecatnavStore } from "@/store/catnav";
import { useConfigStore } from "@/store/config";
import { imageFormat } from "@/utils/format";
import { designPxToDevicePx, designPxToRpx } from "@/components/modules";
import { isOverseas } from "@/utils";
import { t } from "@/utils/i18n";

import "../catNav/index.scss";

interface Props {
    module: any;
    scrollTop?: number;
    /** 店铺内分类导航：搜索/以图搜图带上店铺作用域 */
    shopId?: number;
    onChangeCatNav?: (data: any) => void;
    onIsCut?: (val: boolean) => void;
}

/** catNav 吸顶变体（自旧 catNav/sticky.vue 移植）：滚动超过 80px 后固定顶部的联动导航 */
export default function CatNavSticky({ module, scrollTop = 0, shopId = -1, onChangeCatNav, onIsCut }: Props) {
    const navLeft = usecatnavStore((s) => s.navLeft);
    const currentCatnavId = usecatnavStore((s) => s.currentCatnavId);
    const catColor = usecatnavStore((s) => s.catColor);
    const setNavLeft = usecatnavStore((s) => s.setNavLeft);
    const setShowCatNav = usecatnavStore((s) => s.setShowCatNav);
    const setCurrentCatnavId = usecatnavStore((s) => s.setCurrentCatnavId);
    const setCatColor = usecatnavStore((s) => s.setCatColor);
    const navHeight = useConfigStore((s) => s.navHeight);
    const previewId = useConfigStore((s) => s.previewId);
    const capsuleWidth = useConfigStore((s) => s.menuButtonInfo.width);
    // 去重【原版有·v5.8.67】：首页顶部入口占位时模块入口让位；无 Provider 默认 false
    const hasHeaderLangEntry = useContext(HeaderLangEntryContext);
    const showModuleLang = showModuleLangEntry({ overseas: isOverseas(), hasHeaderLangEntry });

    const navItemStyle = useMemo(
        () => ({
            width: `${module.itemWidth ?? 50}%`
        }),
        [module.itemWidth]
    );

    const logoHeight = "height:" + designPxToRpx(module.logoHeight) + ";";
    const searchText = module.searchText ? t(module.searchText) : t("搜索商品");
    const searchFormat = useMemo(
        () => ({
            itemBackgroundColor: "background-color:" + module.itemBackgroundColor + ";",
            searchTextColor: "color:" + module.searchTextColor + ";",
            itemRadius: "border-radius:" + designPxToRpx(module.itemRadius) + ";",
            paddingLeft: "padding-left:" + designPxToRpx(module.boxPadding) + ";"
        }),
        [module]
    );
    const paddingRight = "padding-right:" + designPxToRpx(module.boxPadding) + ";";

    const handleSkip = () => {
        Taro.navigateTo({
            url: shopId > -1 ? `/pages/search/index?shopId=${shopId}` : "/pages/search/index"
        }).catch(() => {});
    };

    const changeCatNav = (e: any, navData?: any) => {
        onIsCut?.(false);
        const { id, categoryid, catcolor, index } = e.currentTarget.dataset;
        const leadingMargin = designPxToDevicePx(10, Taro.getWindowInfo().windowWidth);
        let navLeftNum = (e.currentTarget.offsetLeft ?? 0) - leadingMargin;
        navLeftNum = navLeftNum - navLeftNum / (Number(index) + 1) + leadingMargin;
        const catColorData = catcolor ?? "";
        setCatColor(catColorData);
        setNavLeft(navLeftNum);
        setShowCatNav(id > 0 ? 1 : 0);
        setCurrentCatnavId(Number(id));

        // 原版 dataset.alldata 传对象；Taro H5 dataset 只存字符串，改闭包直传 nav 对象
        const { imgUrl = [], childCatInfo = [], brandInfo = [] } = navData ?? {};

        onChangeCatNav?.({
            id: Number(id),
            imgUrl,
            childCatInfo,
            brandInfo,
            categoryId: Number(categoryid),
            showCatNav: id > 0 ? 1 : 0,
            catColor: catColorData
        });
    };

    const isFixed = module.isGanged == 1 && scrollTop > 80;

    return (
        <View className="module-ad-con module-cat_nav">
            <View
                className={`catNav-warp fixed ${isFixed ? "show" : ""} ${module.isGanged == 1 && scrollTop > 80 && previewId > 0 ? "fixed-top" : ""}`}
            >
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
                            <View className="flex">
                                <Image className="catnav-logo" mode="aspectFit" style={logoHeight} src={imageFormat(module.logoPic?.picUrl || "")} />
                                <View className="search-lang-box" style={`padding-right: ${capsuleWidth}px;`}>
                                    <View className="default-search" style={paddingRight + searchFormat.paddingLeft} onClick={handleSkip}>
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

                            <ScrollView className="item-cat_nav-con" scrollLeft={navLeft} scrollWithAnimation scrollX>
                                <View className="cat-nav-list">
                                    <View className={`nav-item ${currentCatnavId === 0 ? "current" : ""}`} style={navItemStyle as any} data-id={0}>
                                        <View
                                            className="tit"
                                            style={`color: ${module.textColor};`}
                                            data-id={0}
                                            data-categoryid={0}
                                            data-index={0}
                                            onClick={changeCatNav}
                                        >
                                            {t("推荐")}
                                        </View>
                                    </View>
                                    {(module.navList || []).map((nav: any, index: number) => (
                                        <View
                                            key={index}
                                            style={navItemStyle as any}
                                            className={`nav-item ${currentCatnavId === nav.mobileCatNavId ? "current" : ""}`}
                                            data-id={nav.mobileCatNavId}
                                            data-categoryid={nav.categoryId}
                                            data-index={index}
                                            data-catcolor={nav.catColor}
                                            onClick={(e: any) => changeCatNav(e, nav)}
                                        >
                                            <View className="tit" style={`color: ${module.textColor};`}>
                                                {nav.categoryName}
                                            </View>
                                        </View>
                                    ))}
                                </View>
                            </ScrollView>
                        </View>
                    </View>
                </View>
            </View>
        </View>
    );
}
