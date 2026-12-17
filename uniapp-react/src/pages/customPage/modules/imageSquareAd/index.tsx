import { useMemo } from "react";
import { View } from "@tarojs/components";

import { designPxToRpx, formatFrame } from "@/components/modules";
import TigImage from "@/components/tig/tig-image/TigImage";
import CommonTitle from "@/pages/customPage/modules/commonTitle/index";
import { redirect } from "@/utils";
import { urlFormat } from "@/utils/format";

import ImageBox from "./src/imageBox";
import "./index.scss";

interface Props {
    module: any;
    moduleIndex?: number;
    index?: number;
}

export default function ImageSquareAd({ module }: Props) {
    const { frame } = module;
    const frameFormat = useMemo(() => {
        return formatFrame(frame ?? {});
    }, [frame]);
    const format = useMemo(() => {
        return {
            imgPadding: "padding:" + designPxToRpx(module.imgPadding) + ";",
            imgRadiusVar: "--img-radius:" + designPxToRpx(module.imgRadius ?? 0) + ";"
        };
    }, [module]);

    const type = Number(module.picType) || 1;
    const pictures = Array.isArray(module.picList) ? module.picList : [];
    // Keep empty cells in place so editing one slot never moves another slot's link.
    const cell = (index: number) => {
        const pic = pictures[index];
        const open = () => {
            const url = pic?.picLink && urlFormat(pic.picLink);
            if (url && pic.picUrl) redirect({ url });
        };
        return (
            <View className="image-ad-item" key={index}>
                <View className="item-content" style={format.imgPadding} onClick={open}>
                    {!pic?.picUrl ? <View className="square-empty-cell" /> : type >= 5 ? (
                        <ImageBox src={pic.picUrl} />
                    ) : (
                        <View className="square-item-img-a">
                            <View className="item-img">
                                <TigImage src={pic.picUrl} mode="widthFix" />
                            </View>
                        </View>
                    )}
                </View>
            </View>
        );
    };

    const layout = () => {
        if (type === 6) {
            return (
                <View className="image-square-layout image-square-layout3 image-square-layout-height2">
                    {cell(0)}
                    <View className="grid-layout-2">
                        {cell(1)}
                        <View className="grid-layout-3">{cell(2)}{cell(3)}</View>
                    </View>
                </View>
            );
        }
        if (type === 5 || type === 7) {
            return (
                <View className={type === 5 ? "image-square-layout image-square-layout-height2" : "image-square-layout2"}>
                    {cell(0)}
                    <View className="grid-layout-2">{cell(1)}{cell(2)}</View>
                </View>
            );
        }
        const count = [0, 2, 3, 4, 4][type] ?? pictures.length;
        return (
            <View className={`image-square-layout-${type} image-square-layout-height1`}>
                {Array.from({ length: count }, (_, i) => cell(i))}
            </View>
        );
    };

    return (
        <View
            className={`module-ad-con decorate-image-square-ad module-image_ad  ad-pic_type__ ad-pic_page_type__${module.picPageType} ad-radio_style__${module.picRadioStyle} `}
            style={frameFormat.boxPadding + frameFormat.boxPaddingTop + frameFormat.boxPaddingBottom + format.imgRadiusVar}
        >
            <View className="module-ad-content" style={frameFormat.backgroundColor + " " + frameFormat.boxRadius}>
                {module.title?.showTitle == 1 && <CommonTitle module={module.title} />}
                {pictures.length > 0 && (
                    <View className="image-ad-warp" style={frameFormat.innerPadding}>
                        <View className="image-ad-con">{layout()}</View>
                    </View>
                )}
            </View>
        </View>
    );
}
