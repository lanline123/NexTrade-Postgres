import { View } from "@tarojs/components";

import TigImage from "@/components/tig/tig-image/TigImage";
import { redirect } from "@/utils";
import { pickPic, productImage } from "@/utils/format";
import { useFrameVars, type ModuleDataWithFrame } from "@/utils/decorateFrame";
import { memberLinkUrl } from "@/pages/member/decorateConfig";

import "./index.scss";

interface PicItem {
    picUrl?: string;
    picThumb?: string;
}

interface PicLink {
    link?: string;
    name?: string;
}

interface AdImageData extends ModuleDataWithFrame {
    pic?: PicItem | string;
    picLink?: PicLink;
}

/** 广告图模块（自旧 pages/member/components/decorate/adImage/index.vue 移植） */
export default function MemberAdImage({ data = {} }: { data: AdImageData }) {
    const cssVars = useFrameVars(data, {
        backgroundColor: "",
        boxRadius: 12,
        innerPadding: 0,
        boxPadding: 5,
        boxPaddingTop: 10,
        boxPaddingBottom: 0
    });

    const pic = typeof data.pic === "string" ? { picUrl: data.pic, picThumb: data.pic } : data.pic;
    const handleClick = () => {
        const url = memberLinkUrl(data.picLink);
        if (url) redirect({ url });
    };

    if (!pickPic(pic)) return null;

    return (
        <View className="dec-ad-image" style={cssVars}>
            <View className="dec-ad-image__wrapper" onClick={handleClick}>
                <View className="dec-ad-image__img">
                    <TigImage src={productImage(pic)} mode="widthFix" />
                </View>
            </View>
        </View>
    );
}
