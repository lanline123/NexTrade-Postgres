import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Swiper, SwiperItem, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { designPxToRpx, formatFrame } from "@/components/modules";
import SwiperDots from "@/components/SwiperDots";
import { redirect, getElementRect } from "@/utils";
import { imageFormat, urlFormat } from "@/utils/format";
import { t } from "@/utils/i18n";
import { convertInlineRpx } from "@/utils/inlineRpxH5";

import "./index.scss";

interface Props {
    module: any;
    moduleIndex?: number;
    index?: number;
}

export default function ImageNav({ module }: Props) {
    // 原版 View.vue 口径：渲染前先 mergeDefaultModule 把缺失字段按契约默认值
    // 补齐（navType/navStyle/rowNum/colNum/picList/imgPadding/radioStyle/
    // picPageType/swiperPageColor），其后才裸读。本组件此前未合并：数据缺
    // picList 且 navType≠1 时 getSwiperList 读 picList.length 直接抛错、被模块
    // 错误边界降级为「渲染失败」占位；rowNum/colNum 缺失时 itemNum=0 还会让
    // 分页循环跑飞。合并只补 undefined/null/""（与原版 mergeDefaultModule 同
    // 口径），picList 非数组时一并归一为空数组。
    const mod = useMemo(() => {
        const merged: any = { ...(module ?? {}) };
        const defaults: Record<string, any> = {
            navType: 1,
            navStyle: 1,
            rowNum: 4,
            colNum: 2,
            picList: [],
            imgPadding: 8,
            radioStyle: 1,
            picPageType: 1,
            swiperPageColor: ""
        };
        for (const k of Object.keys(defaults)) {
            if (merged[k] === undefined || merged[k] === null || merged[k] === "") {
                merged[k] = defaults[k];
            }
        }
        merged.picList = Array.isArray(merged.picList) ? merged.picList.filter((item: unknown) => item && typeof item === "object") : [];
        for (const key of ["navType", "navStyle", "rowNum", "colNum", "picPageType"]) {
            const n = Number(merged[key]);
            merged[key] = Number.isSafeInteger(n) && n > 0 ? n : defaults[key];
        }
        return merged;
    }, [module]);
    const { frame } = mod;
    const instanceRef = useRef<any>(null);

    const frameFormat = useMemo(() => {
        return formatFrame(frame ?? {});
    }, [frame]);

    // Taro H5 会在写 style 对象前丢弃未转换的 rpx 值，inlineRpxH5 的全局 setter 兜底
    // 对这条 style-object 链路不生效。这里先显式转成 rem，固定网格 gap 与分页项 padding
    // 才能真实跟随「元素边距」。
    const imageGap = useMemo(() => {
        const rpx = designPxToRpx(mod.imgPadding);
        return process.env.TARO_ENV === "h5" ? convertInlineRpx(rpx) : rpx;
    }, [mod.imgPadding]);

    const selectColor = useMemo(() => {
        return mod.swiperPageColor || "#333";
    }, [mod.swiperPageColor]);

    // 自绘指示点当前页（原 tig-swiper 内部 current，现由 onChange 回写驱动 SwiperDots）
    const [current, setCurrent] = useState(0);

    const swiperList = useMemo(() => {
        if (mod.navType !== 2) return [];
        const pageSize = mod.rowNum * mod.colNum;
        const pages = [];
        for (let i = 0; i < mod.picList.length; i += pageSize) pages.push(mod.picList.slice(i, i + pageSize));
        return pages;
    }, [mod]);
    const layoutKey = [mod.navType, mod.rowNum, mod.colNum, swiperList.length].join("-");
    useEffect(() => setCurrent(0), [layoutKey]);

    const [swiperHeight, setSwiperHeight] = useState(150);
    useEffect(() => {
        if (!swiperList.length) return;
        let disposed = false;
        const root = instanceRef.current;
        // A circular swiper can put a copy of the short last page first in the DOM.
        const measure = async () => {
            const rects = await getElementRect(".swiper-main", root, true);
            const height = Math.ceil(Math.max(0, ...rects.map(rect => rect.height)));
            if (!disposed && height > 0) setSwiperHeight(height);
        };
        const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
        const timer = setTimeout(() => {
            root?.querySelectorAll?.(".swiper-main").forEach((node: Element) => observer?.observe(node));
            void measure();
        }, 0);
        Taro.onWindowResize(measure);
        return () => {
            disposed = true;
            clearTimeout(timer);
            observer?.disconnect();
            Taro.offWindowResize(measure);
        };
    }, [swiperList]);

    if (!(mod.picList && mod.picList.length > 0)) {
        return null;
    }

    return (
        <View
            ref={instanceRef as any}
            className={`module-ad-con module-ad-con- module-image_nav ad-nav_type__${mod.navType} ad-nav_style__${mod.navStyle} ad-row_num__${mod.rowNum} ad-col_num__${mod.colNum} ad-pic_page_type__${mod.picPageType} ad-radio_style__${mod.radioStyle}`}
            style={frameFormat.boxPadding + frameFormat.boxPaddingTop + frameFormat.boxPaddingBottom}
        >
            <View className="module-ad-content" style={frameFormat.innerPadding + frameFormat.backgroundColor + frameFormat.boxRadius}>
                {mod.navType == 2 ? (
                    <View className="image-ad-warp">
                        <View className="image-ad-con swiper-dots-anchor">
                            {/* 旧 tig-swiper（v-model="swiperList"）等价展开：
                                circular、autoplay 默认 true、interval 默认 3000、duration 默认 500、height 为字符串时按原单位使用；
                                指示点改自绘 SwiperDots（picPageType=1 为原版横条式、=3 为胶囊底盒），原生 indicatorDots 在 =1 时消失、=3 时无底盒 */}
                            <Swiper
                                key={layoutKey}
                                className={mod.picPageType == 3 ? "uni-swiper-dot-box" : ""}
                                style={{ height: `${swiperHeight}px`, "--swiper-page-color": selectColor } as Record<string, string | number>}
                                circular={swiperList.length > 1}
                                indicatorDots={false}
                                autoplay={swiperList.length > 1}
                                interval={3000}
                                duration={500}
                                onChange={(e: any) => setCurrent(e.detail.current)}
                            >
                                {swiperList.map((item: any[], index: number) => (
                                    <SwiperItem key={index}>
                                        <View className="swiper-main" style={{ flexWrap: mod.colNum > 1 ? "wrap" : "nowrap" }}>
                                            {item.map((subItem: any, subIndex: number) => (
                                                <View
                                                    key={subIndex}
                                                    className="swiper-item"
                                                    style={{ flexGrow: 0, flexBasis: `${100 / mod.rowNum}%`, padding: imageGap }}
                                                    onClick={() => {
                                                        subItem.picLink && redirect({ url: urlFormat(subItem.picLink, subItem.picTitle) });
                                                    }}
                                                >
                                                    {mod.navStyle !== 3 && (
                                                        <View className="swiper-item-box" style={`background-image: url(${imageFormat(subItem.picUrl)});`} />
                                                    )}
                                                    {subItem.picTitle && mod.navStyle !== 2 && (
                                                        <View className="imagenav-item-text">{t(subItem.picTitle)}</View>
                                                    )}
                                                </View>
                                            ))}
                                        </View>
                                    </SwiperItem>
                                ))}
                            </Swiper>
                            <SwiperDots
                                count={swiperList.length}
                                current={current}
                                picPageType={mod.picPageType}
                                color={mod.picPageType == 3 ? "#fff" : ""}
                                selectColor={selectColor}
                            />
                        </View>
                    </View>
                ) : (
                    <View
                        className="imagenav-main"
                        // 原 scoped 样式中的 v-bind("mod.rowNum") / v-bind("mod.colNum") / v-bind("imageGap") 改为内联样式
                        style={{
                            gridTemplateColumns: `repeat(${mod.rowNum}, 1fr)`,
                            gridTemplateRows: `repeat(${Math.min(mod.colNum, Math.ceil(mod.picList.length / mod.rowNum))}, 1fr)`,
                            gridGap: imageGap
                        }}
                    >
                        {mod.picList.map((item: any, index: number) => (
                            <View
                                key={index}
                                className="imagenav-main-item"
                                onClick={() => {
                                    item.picLink && redirect({ url: urlFormat(item.picLink, item.picTitle) });
                                }}
                            >
                                <View className="item-img-a">
                                    {mod.navStyle == 2 || mod.navStyle == 1 ? (
                                        <Image
                                            className={`imagenav-item-img ${mod.navStyle === 2 ? "img-height" : ""}`}
                                            src={imageFormat(item.picUrl)}
                                            mode="widthFix"
                                        />
                                    ) : null}
                                </View>
                                <View className="item-text-a">
                                    {item.picTitle && mod.navStyle != 2 && (
                                        <View className="imagenav-item-text line1">{t(item.picTitle ?? "")}</View>
                                    )}
                                </View>
                            </View>
                        ))}
                    </View>
                )}
            </View>
        </View>
    );
}
