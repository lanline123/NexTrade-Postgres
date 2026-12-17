import { useMemo } from "react";
import { Text, View } from "@tarojs/components";

import { designPxToRpx, formatFrame } from "@/components/modules";
import { redirect } from "@/utils";
import { urlFormat } from "@/utils/format";
import { t } from "@/utils/i18n";

import "./index.scss";

interface Props {
    module: any;
    moduleIndex?: number;
    index?: number;
}

export default function TitleAd({ module }: Props) {
    const { frame } = module;

    const frameFormat = useMemo(() => {
        return formatFrame(frame ?? {});
    }, [frame]);
    // Java titleAd：moreLink 由 SelectLink 存成链接对象（默认为空数组），
    // 统一走 urlFormat 取地址；此前 React 直接取 moreLink[0] 会把对象当 url 传入。
    const side = designPxToRpx(frame?.leftAndRightPadding ?? 0);
    const radius = designPxToRpx(module.title?.titleRadius ?? 0);
    const topRadius = Number(module.title?.titleRadius) > 0
        ? `border-top-left-radius:${radius};border-top-right-radius:${radius};` : "";
    const link = module.title?.moreLink;
    const moreUrl = urlFormat(Array.isArray(link) ? link[0] : link);

    const allFormat = useMemo(() => {
        return {
            descColor: `color: ${module?.title?.descColor};`,
            moreColor: `color: ${module?.title?.moreColor};`,
            titleColor: `color: ${module?.title?.titleColor};font-weight: ${module?.title?.titleWeight || "normal"};`
        };
    }, [module?.title]);

    return (
        <View
            className={`module-ad-con  module-title_ad  ad-title_align__${module?.title?.titleAlign ?? 1}`}
            style={frameFormat.boxPadding + frameFormat.boxPaddingTop + frameFormat.boxPaddingBottom}
        >
            <View className="module-ad-content" style={frameFormat.backgroundColor + " " + frameFormat.boxRadius + topRadius + frameFormat.innerPadding}>
                <View className="title-ad-warp" style={`padding-left:${side};padding-right:${side};`}>
                    <View className="title-ad-con">
                        <View className="title-ad-item">
                            <View className="item-content">
                                <View className={`image-ad-title ad-title_style__${module?.title?.titleStyle ?? 1}${module.title?.showMore == 1 ? " has-more" : ""}`}>
                                    <View className="image-ad-title-l">
                                        <View className="image-ad-title-h" style={allFormat.titleColor}>
                                            {t(module.title?.titleText ?? "")}
                                        </View>
                                        <View className="image-ad-title-d" style={allFormat.descColor}>
                                            {t(module.title?.descText ?? "")}
                                        </View>
                                    </View>
                                    {module.title?.showMore == 1 && (
                                        <View className="image-ad-title-r">
                                            {/* 旧版为 navigator :url="module.title.moreLink[0]"，React 端按项目惯例改为点击跳转 */}
                                            <View
                                                className="more-link"
                                                style={allFormat.moreColor}
                                                onClick={() => {
                                                    moreUrl && redirect({ url: moreUrl });
                                                }}
                                            >
                                                <View className="flex align-center">
                                                    <Text>{t("查看更多")}</Text>
                                                    <Text className="iconfont-h5 icon-youjiantou" />
                                                </View>
                                            </View>
                                        </View>
                                    )}
                                </View>
                            </View>
                        </View>
                    </View>
                </View>
            </View>
        </View>
    );
}
