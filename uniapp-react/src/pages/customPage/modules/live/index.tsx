import { useEffect, useMemo, useState } from "react";
import { Image, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { designPxToRpx, formatFrame } from "@/components/modules";
import { imageFormat, pickPic } from "@/utils/format";
import type { ModuleFrameType } from "@/types/decorate/decorate.d";
import { t } from "@/utils/i18n";
import { getWechatLiveRoomList } from "@/api/home/home";
import { getProductsList } from "@/api/common";

import "./index.scss";

interface Props {
    module: any;
    moduleIndex?: number;
    index?: number;
}

interface LiveProductItem {
    coverImg?: string;
    picThumb?: string;
    picUrl?: string;
    productThumb?: string;
    productImage?: string;
    image?: string;
}

interface LiveRoomState {
    wechatLiveId?: number;
    roomId?: number | string;
    roomIdStr?: string;
    name?: string;
    wechatLiveTitle?: string;
    coverImg?: string;
    feedsImg?: string;
    shareImg?: string;
    thumbImg?: string;
    liveCardCover?: string;
    backgroundWall?: string;
    anchorName?: string;
    anchorOpenid?: string;
    anchorWechat?: string;
    liveStatus?: number | string;
    liveStatusText?: string;
    productData?: LiveProductItem[];
}

interface LiveDecorateModule {
    titleText?: string;
    displayMode?: "list" | "bigImage";
    sourceType?: "auto" | "manual";
    autoLiveNum?: number;
    selectedLiveList?: LiveRoomState[];
    frame?: ModuleFrameType;
}

const defaultFrame: ModuleFrameType = {
    backgroundColor: "#ffffff",
    innerPadding: 12,
    boxRadius: 8,
    boxPadding: 10,
    boxPaddingTop: 5,
    boxPaddingBottom: 5
};

export default function Live({ module }: Props) {
    const liveModule = module as LiveDecorateModule;
    const sourceType = liveModule.sourceType === "manual" ? "manual" : "auto";
    const configuredAutoLiveNum = Number(liveModule.autoLiveNum);
    const autoLiveNum = Number.isFinite(configuredAutoLiveNum)
        ? Math.min(10, Math.max(1, Math.round(configuredAutoLiveNum)))
        : 10;
    const [autoList, setAutoList] = useState<LiveRoomState[]>([]);

    // 平台边界（对齐原版 uniapp）：原版模板全平台渲染，仅直播插件打开动作
    // （wx.navigateTo plugin-private://…live-player-plugin）为微信专属。
    // 旧移植曾在非 weapp 整模块 return null，导致 H5 商城与编辑器真渲染画布整模块不可见——已按原版口径收口至动作级
    //（同 videoNumber 模块 2026-11-21 对齐口径）。
    const isWeapp = process.env.TARO_ENV === "weapp";

    // 旧 setup 时构建一次（liveStatusTextMap 内含 t() 调用）
    const liveStatusTextMap: Record<number, string> = {
        101: "直播中",
        102: t("未开始"),
        103: t("已结束"),
        104: t("禁播"),
        105: t("暂停"),
        106: t("异常"),
        107: t("已过期")
    };

    const frameFormat = useMemo(() => formatFrame(liveModule.frame ?? defaultFrame), [liveModule.frame]);
    const cardRadiusStyle = useMemo(
        () => `border-radius:${designPxToRpx(Number(liveModule.frame?.boxRadius ?? defaultFrame.boxRadius))};`,
        [liveModule.frame]
    );
    const cardStyle = useMemo(() => {
        const backgroundColor = liveModule.frame?.backgroundColor || defaultFrame.backgroundColor;
        return `${cardRadiusStyle}background-color:${backgroundColor};`;
    }, [cardRadiusStyle, liveModule.frame]);
    const isBigImageMode = useMemo(() => (liveModule.displayMode || "list") === "bigImage", [liveModule.displayMode]);

    const getLiveTitle = (item: LiveRoomState) => item.name || item.wechatLiveTitle;
    const getAnchorName = (item: LiveRoomState) => item.anchorName || item.anchorOpenid || item.anchorWechat;
    const getLiveStatusText = (item: LiveRoomState) => item.liveStatusText || liveStatusTextMap[Number(item.liveStatus)];

    const getLiveStatusClass = (item: LiveRoomState) => {
        const status = Number(item.liveStatus);
        if (status === 101) return "live-card__status-tag--live";
        if (status === 102) return "live-card__status-tag--pending";
        return "live-card__status-tag--ended";
    };

    const normalizeLiveItem = (item: LiveRoomState): LiveRoomState => ({
        ...item,
        roomId: Number(item.roomId || 0),
        roomIdStr: String(item.roomIdStr || item.roomId || ""),
        name: getLiveTitle(item),
        anchorName: getAnchorName(item),
        coverImg: item.coverImg || item.thumbImg || item.shareImg || item.feedsImg || item.liveCardCover || item.backgroundWall || "",
        liveStatusText: getLiveStatusText(item)
    });

    useEffect(() => {
        if (sourceType !== "auto") {
            setAutoList([]);
            return;
        }
        let cancelled = false;
        getWechatLiveRoomList({ page: 1, size: 10, keyword: "" })
            .then(result => {
                if (cancelled) return;
                const records = Array.isArray(result?.records) ? result.records : [];
                setAutoList(
                    records
                        .filter(item => item && typeof item === "object" && Number(item.liveStatus) !== 4)
                        .map(item => normalizeLiveItem(item as LiveRoomState))
                        .slice(0, 10)
                );
            })
            .catch(error => {
                console.error(error);
                if (!cancelled) setAutoList([]);
            });
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sourceType]);

    const liveList = useMemo(() => {
        const source = sourceType === "manual" ? liveModule.selectedLiveList : autoList;
        const items = Array.isArray(source) ? source : [];
        return items
            .filter(item => item && typeof item === "object")
            .map(normalizeLiveItem)
            .slice(0, sourceType === "manual" ? 10 : autoLiveNum);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sourceType, liveModule.selectedLiveList, autoList, autoLiveNum]);

    const productImageIds = useMemo(() => {
        const ids = new Set<number>();
        for (const item of liveList) {
            const productData = Array.isArray(item.productData) ? item.productData : [];
            for (const goods of productData) {
                const id = goods && typeof goods === "object"
                    ? Number((goods as any).productId || 0)
                    : Number(goods || 0);
                if (Number.isSafeInteger(id) && id > 0) ids.add(id);
            }
        }
        return Array.from(ids).slice(0, 30);
    }, [liveList]);
    const productImageKey = productImageIds.join(",");
    const [productImageMap, setProductImageMap] = useState<Record<number, string>>({});

    useEffect(() => {
        if (!productImageKey) {
            setProductImageMap({});
            return;
        }
        let cancelled = false;
        getProductsList({ page: 1, ids: productImageKey, size: productImageIds.length })
            .then((result: any) => {
                if (cancelled) return;
                const next: Record<number, string> = {};
                const records = Array.isArray(result?.records) ? result.records : [];
                for (const product of records) {
                    const pic = product?.picThumb || product?.picUrl || "";
                    const id = Number(product?.productId || 0);
                    if (id > 0 && pic) next[id] = pic;
                }
                setProductImageMap(next);
            })
            .catch(() => {
                if (!cancelled) setProductImageMap({});
            });
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [productImageKey]);

    const getCover = (item: LiveRoomState) => {
        return imageFormat(item.coverImg || item.feedsImg || item.thumbImg || item.shareImg || item.liveCardCover || item.backgroundWall || "");
    };

    const getLiveGoodsImages = (item: LiveRoomState) => {
        const productData = Array.isArray(item.productData) ? item.productData : [];
        return productData
            .map((goods: any) => {
                if (goods && typeof goods === "object") {
                    const embedded = goods.coverImg || pickPic(goods) || goods.productThumb || goods.productImage || goods.image || "";
                    const id = Number(goods.productId || 0);
                    return imageFormat(embedded || productImageMap[id] || "");
                }
                const id = Number(goods || 0);
                return id > 0 ? imageFormat(productImageMap[id] || "") : "";
            })
            .filter((img): img is string => Boolean(img))
            .slice(0, 3);
    };

    const handleOpenLive = (item: LiveRoomState) => {
        // 非 weapp 端原版 wx 全局不存在、点击无可见效果，此处同口径无操作
        if (!isWeapp) return;
        const roomId = Number(item.roomId || 0);
        if (!roomId) {
            Taro.showToast({
                title: t("直播间信息不完整"),
                icon: "none"
            });
            return;
        }

        // 旧 wx.navigateTo（直播小插件 live-player-plugin）→ Taro.navigateTo，仅微信小程序端可用
        Taro.navigateTo({
            url: `plugin-private://wx2b03c6e691cd7370/pages/live-player-plugin?room_id=${roomId}`,
            fail: (error: any) => {
                Taro.showToast({
                    title: error?.errMsg || t("打开直播间失败"),
                    icon: "none"
                });
            }
        });
    };

    // TODO(MIGRATION)：旧 Vue defineOptions({ options: { virtualHost: true } })，Taro React 侧如需去除自定义组件宿主节点，需在编译配置/页面配置中开启 virtualHost
    return (
        <View
            className="module-ad-con module-live"
            style={frameFormat.boxPadding + frameFormat.boxPaddingTop + frameFormat.boxPaddingBottom}
        >
            <View className="module-ad-content" style={frameFormat.backgroundColor + frameFormat.boxRadius}>
                <View className="live-container" style={frameFormat.innerPadding}>
                    {liveList.length > 0 ? (
                        isBigImageMode ? (
                            <View className="live-list live-list--bigImage">
                                {liveList.map((item) => (
                                    <View
                                        key={item.wechatLiveId || item.roomId}
                                        className="live-card live-card--bigImage"
                                        style={cardStyle}
                                        onClick={() => handleOpenLive(item)}
                                    >
                                        <View
                                            className="live-card__cover live-card__cover--full"
                                            style={cardRadiusStyle + (getCover(item) ? "background:none;" : "")}
                                        >
                                            {getCover(item) ? (
                                                <Image className="live-card__cover-image" src={getCover(item)} mode="aspectFill" />
                                            ) : (
                                                <View className="live-card__cover-placeholder">
                                                    <Text className="live-card__cover-placeholder-text">{t("直播预告")}</Text>
                                                </View>
                                            )}
                                            <View className={"live-card__status-tag " + getLiveStatusClass(item)}>
                                                {t(getLiveStatusText(item) || t("直播中"))}
                                            </View>
                                            <View className="live-card__mask">
                                                <View className="live-card__mask-title">{t(item.name || item.wechatLiveTitle || "")}</View>
                                                <View className="live-card__mask-meta">
                                                    <Text>
                                                        {t("主播")}：{item.anchorName || item.anchorOpenid}
                                                    </Text>
                                                    <View className="live-card__action">{t("进入直播间")}</View>
                                                </View>
                                            </View>
                                        </View>
                                    </View>
                                ))}
                            </View>
                        ) : (
                            <View className="live-list live-list--list">
                                {liveList.map((item) => (
                                    <View
                                        key={item.wechatLiveId || item.roomId}
                                        className="live-card live-card--list"
                                        style={cardStyle}
                                        onClick={() => handleOpenLive(item)}
                                    >
                                        <View
                                            className="live-card__cover live-card__cover--list"
                                            style={cardRadiusStyle + (getCover(item) ? "background:none;" : "")}
                                        >
                                            {getCover(item) ? (
                                                <Image className="live-card__cover-image" src={getCover(item)} mode="aspectFill" />
                                            ) : (
                                                <View className="live-card__cover-placeholder">
                                                    <Text className="live-card__cover-placeholder-text">{t("直播预告")}</Text>
                                                </View>
                                            )}
                                            <View className="live-card__badge">{t("小程序直播")}</View>
                                            <View className="live-card__status">{t(item.liveStatusText || "直播中")}</View>
                                        </View>

                                        <View className="live-card__content">
                                            <View className="live-card__title">{t(item.name || item.wechatLiveTitle || "")}</View>
                                            <View className="live-card__goods">
                                                {getLiveGoodsImages(item).length > 0 &&
                                                    getLiveGoodsImages(item).map((goodsImg, goodsIndex) => (
                                                        <Image
                                                            key={`${item.roomId}-${goodsIndex}`}
                                                            className="live-card__goods-item"
                                                            src={goodsImg}
                                                            mode="aspectFill"
                                                        />
                                                    ))}
                                            </View>
                                            <View className="live-card__footer">
                                                <View className="live-card__meta">
                                                    {t("主播")}：{t(item.anchorName || item.anchorOpenid || "官方直播间")}
                                                </View>
                                                <View className="live-card__action">{t("进入直播间")}</View>
                                            </View>
                                        </View>
                                    </View>
                                ))}
                            </View>
                        )
                    ) : (
                        <View className="live-empty" style={cardRadiusStyle}>
                            <View className="live-empty__title">{t("暂无可展示直播间")}</View>
                            <View className="live-empty__desc">{t("请在后台先配置小程序直播内容")}</View>
                        </View>
                    )}
                </View>
            </View>
        </View>
    );
}
