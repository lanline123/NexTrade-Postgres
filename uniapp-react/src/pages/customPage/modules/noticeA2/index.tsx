import { useMemo, useState } from "react";
import { Image, Text, View } from "@tarojs/components";

import { formatCommonStyle } from "@/components/modules";
import { redirect } from "@/utils";
import { imageFormat, urlFormat } from "@/utils/format";
import { t } from "@/utils/i18n";

import "./index.scss";

interface Props {
    module: any;
    moduleIndex?: number;
    index?: number;
}

export default function NoticeA2({ module }: Props) {
    const [show, setShow] = useState(true);

    const commonStyle = useMemo(() => {
        return formatCommonStyle(
            module.moduleStyle ?? {
                boxMarginTop: 5,
                boxMarginBottom: 0,
                boxMargin: 10,
                backgroundColor: "",
                backgroundPic: {
                    picUrl: "",
                    picThumb: ""
                },
                backgroundPicFillType: "cover"
            },
            module.contentStyle ?? {
                paddingTop: 0,
                paddingBottom: 0,
                paddingLeftRight: 0,
                padding: 0,
                boxRadiusTop: 0,
                boxRadiusBottom: 0,
                gradientType: "upDown",
                gradientColorA: "#ffffff",
                gradientColorB: "#ffffff",
                backgroundPic: {
                    picUrl: "",
                    picThumb: ""
                },
                backgroundPicFillType: "cover",
                boxShadow: 0
            },
            module.subTitle ?? {}
        );
    }, [module]);

    const onClickNotice = () => {
        const url = urlFormat(module.nociceLink);
        if (url) redirect({ url });
    };

    if (!show || !module.noticeContent) {
        return null;
    }

    return (
        <View
            className="module-ad-con decorate-notice-a2"
            style={commonStyle.moduleStyle.boxPaddingTopBottom + commonStyle.moduleStyle.boxPadding + commonStyle.moduleStyle.backgroundColor}
        >
            <View
                className="module-ad-content"
                style={
                    commonStyle.moduleContentStyle.backgroundColor +
                    commonStyle.moduleContentStyle.backgroundImage +
                    commonStyle.moduleContentStyle.backgroundSize +
                    commonStyle.moduleContentStyle.boxRadius2 +
                    commonStyle.moduleContentStyle.boxShadow +
                    commonStyle.moduleContentStyle.paddingTopBottom +
                    commonStyle.moduleContentStyle.paddingLeftRight
                }
            >
                <View className="noticea2-main">
                    <View className="headlines" style="width: calc(100% + 0px)">
                        {module.noticeIconType !== "hide" && (
                            <View className="headlines-icon">
                                <Image
                                    className={`headlines-iconImg ${module.noticeIconType === "default" ? "default-icon" : ""}`}
                                    src={imageFormat(module.iconPic?.picUrl)}
                                    mode={(module.noticeIconType === "default" ? "" : "heightFix") as any}
                                />
                            </View>
                        )}

                        <View className="headlines-container" onClick={onClickNotice}>
                            {module.nociceEffect === "scroll" ? (
                                <View className="headlines-text" style={`color:${module.contentColor};animation-duration:${module.scrollSpeed}s;`}>
                                    <View className="headlines-item">{t(module.noticeContent)}</View>
                                    <View className="headlines-item" aria-hidden="true">{t(module.noticeContent)}</View>
                                </View>
                            ) : (
                                <View className="headlines-still" style={`justify-content:${module.textAlignment};color:${module.contentColor};`}>
                                    <View className="line1">{t(module.noticeContent)}</View>
                                </View>
                            )}
                        </View>
                        {Number(module.closeIcon) === 1 && (
                            <View className="cross" onClick={e => { e.stopPropagation(); setShow(false); }}>
                                <Text className="iconfont-h5 icon-chacha" style={`color:${module.contentColor};`} />
                            </View>
                        )}
                    </View>
                </View>
            </View>
        </View>
    );
}
