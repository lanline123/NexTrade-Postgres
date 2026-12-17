import { useMemo } from "react";
import { View } from "@tarojs/components";
import { formatFrame } from "@/components/modules";
import CommonTitle from "@/pages/customPage/modules/commonTitle/index";
import AdPictures from "../imageAd/AdPictures";

import "./index.scss";

interface Props {
    module: any;
    moduleIndex?: number;
    index?: number;
}

export default function ImageAd2({ module }: Props) {
    const frameFormat = useMemo(() => {
        return formatFrame(module.frame ?? {});
    }, [module.frame]);

    const pictures = Array.isArray(module.picList) ? module.picList.filter((item: any) => item?.picUrl) : [];
    if (!pictures.length) return null;

    return (
        <View
            className={`module-ad-con decorate-image-ad2 module-image_ad  ad-pic_type__${module.picType || 1} ad-pic_page_type__${module.picPageType} ad-radio_style__${module.picRadioStyle} `}
            style={frameFormat.boxPadding + frameFormat.boxPaddingTop + frameFormat.boxPaddingBottom + frameFormat.backgroundColor}
        >
            <View className="module-ad-content" style={frameFormat.boxRadius}>
                {module.title?.showTitle == 1 && <CommonTitle module={module.title} />}
                <AdPictures module={module} variant={2} pictures={pictures} innerPadding={frameFormat.innerPadding} />
            </View>
        </View>
    );
}
