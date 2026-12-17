import { useMemo, useRef } from "react";
import { Image, ScrollView, View } from "@tarojs/components";
import { useCategoryWidth } from "../categoryNav/useCategoryWidth";

import { designPxToRpx, formatCommonStyle } from "@/components/modules";
import { urlFormat, imageFormat } from "@/utils/format";
import { redirect } from "@/utils";

import "./index.scss";

interface Props {
    module: any;
    moduleIndex?: number;
    index?: number;
}

export default function CategoryNavA3({ module }: Props) {
    // React 版用组件根节点 ref 替代 Vue getCurrentInstance()，供选择器查询圈定范围
    const rootRef = useRef<any>(null);

    const commonStyle = useMemo(() => {
        return formatCommonStyle(module.moduleStyle ?? {}, module.contentStyle ?? {}, module.subTitle ?? {});
    }, [module.moduleStyle, module.contentStyle, module.subTitle]);

    // 原版 Preview 两层：img-box 承接比例/宽度/圆角，内含 imageBackgroundColor 背景层 + 绝对定位图片层
    const imgBoxStyle = useMemo(() => {
        return `padding-top:${module.picPercent}%;width:${module.picPercent}%;border-radius:${designPxToRpx(module.radius)};`;
    }, [module.picPercent, module.radius]);
    const imgStyle = useMemo(() => {
        return `border-radius:${designPxToRpx(module.radius)};background-size:${module.picFillType};`;
    }, [module.radius, module.picFillType]);

    const boxWidthState = useCategoryWidth(rootRef);
    const itemWidth = useMemo(() => {
        let num = 0;
        if (module.rowNum === "custom") {
            num = Number((boxWidthState * module.rowPicPercent * 0.01).toFixed(2));
        } else {
            num = Number((boxWidthState / module.rowNum).toFixed(2));
        }
        return num;
    }, [boxWidthState, module.rowNum, module.rowPicPercent]);

    const itemStyle = useMemo(() => {
        let str = `flex-shrink: 0;`;
        if (itemWidth > 0) {
            str += `width:${itemWidth}px;`;
        }
        return str;
    }, [itemWidth]);

    const slideBoxStyle = useMemo(() => {
        const padding = designPxToRpx(module.categoryPadding);
        return padding ? `transform: translate(${designPxToRpx(-Number(module.categoryPadding))}, 0);` : "";
    }, [module.categoryPadding]);

    const flexWidth = useMemo(() => {
        let num = 0;
        switch (module.listStyleType) {
            case "slide2":
                num = itemWidth * Math.ceil((module.categoryList?.length ?? 0) / 2);
                return num;
            case "slide":
                num = itemWidth * (module.categoryList?.length ?? 0);
                return num;
            default:
                return `auto`;
        }
    }, [itemWidth, module.listStyleType, module.categoryList]);


    const handleLink = (data: any, title?: string) => {
        if (!urlFormat(data, title)) return;
        redirect({
            url: urlFormat(data, title)
        });
    };

    return (
        <View
            ref={rootRef}
            className="module-ad-con decorate-category-nav-a3 module-category-nav"
            style={
                commonStyle.moduleStyle.boxPaddingTop +
                commonStyle.moduleStyle.boxPaddingBottom +
                commonStyle.moduleStyle.boxPadding +
                commonStyle.moduleStyle.backgroundSize +
                commonStyle.moduleStyle.backgroundImage
            }
        >
            <View
                className="module-ad-content"
                style={
                    commonStyle.moduleContentStyle.backgroundImage +
                    commonStyle.moduleContentStyle.backgroundSize +
                    commonStyle.moduleContentStyle.boxRadius +
                    commonStyle.moduleContentStyle.boxShadow +
                    commonStyle.moduleContentStyle.innerPadding +
                    commonStyle.moduleContentStyle.paddingBottom +
                    commonStyle.moduleContentStyle.paddingTop +
                    commonStyle.moduleContentStyle.paddingLeftRight
                }
            >
                <View className="category-nav">
                    <ScrollView scrollX className="scroll-box">
                        <View className={` decorate-slide-box ${module.listStyleType}`} style={`width:${typeof flexWidth === "number" ? flexWidth + "px" : "auto"};${slideBoxStyle}`}>
                            {(module.categoryList ?? []).map((item: any, index: number) => (
                                <View key={index} className="category-nav-item" style={itemStyle} onClick={() => handleLink(item.picLink, item.picTitle)}>
                                    <View
                                        className="custom-page-modules-category-nav-a3-item-box"
                                        style={`padding-left:${designPxToRpx(module.categoryPadding)};`}
                                    >
                                        <View className="img-box" style={imgBoxStyle}>
                                            <View className="img-box-bg" style={`background-color:${module.imageBackgroundColor};`} />
                                            <View className="category-nav-item-img" style={`background-image:url(${imageFormat(item.picUrl)});` + imgStyle} />
                                        </View>
                                        {module.subTitle?.showTitle && (
                                            <View
                                                className="category-nav-item-text line1"
                                                style={commonStyle.moduleSubTitle.textBlod + commonStyle.moduleSubTitle.textColor + commonStyle.moduleSubTitle.textFontSize}
                                            >
                                                {item.picTitle ?? ""}
                                            </View>
                                        )}
                                        <View className="category-nav-item-desc">
                                            {module.logoPic?.picUrl ? <Image className="desc-icon" src={imageFormat(module.logoPic?.picUrl)} /> : null}
                                            <View className="desc-text">{item.picDesc}</View>
                                        </View>
                                    </View>
                                </View>
                            ))}
                        </View>
                    </ScrollView>
                </View>
            </View>
        </View>
    );
}
