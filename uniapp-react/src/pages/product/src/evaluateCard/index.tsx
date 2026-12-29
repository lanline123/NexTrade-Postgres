import { useEffect, useMemo, useState } from "react";
import { Image, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { imageFormat } from "@/utils/format";
import CommentItem from "../commentItem";
import { getComment, getCommentList } from "@/api/product/product";
import type { CommentDetail, CommentItem as CommentItemType } from "@/types/product/product";
import { staticResource } from "@/utils";
import { t } from "@/utils/i18n";

import "./index.scss";

interface Props {
    productId: number;
    overseas?: boolean;
    gallery?: boolean;
}

/**
 * 评价卡（自旧 pages/product/src/evaluateCard.vue 移植）
 * - 评分星级 + 好评率 + 最新两条评价
 * - 旧 uni-rate → 星形字符只读渲染（保持原颜色 #e0e1e5 / #ffb21c）
 * - 原 :deep(.comment-con .con-text) 选择器去 deep 平铺
 */
export default function EvaluateCard({ productId, overseas = false, gallery }: Props) {
    const [commentInfo, setCommentInfo] = useState<CommentDetail>({ total: 0 });
    const [commentList, setCommentList] = useState<CommentItemType[]>([]);

    const hasComment = Number(commentInfo.total) > 0;
    const score = useMemo(() => {
        const value = Math.max(0, Math.min(100, Number(commentInfo.goodPercent) || 0)) / 20;
        return Number(value.toFixed(1));
    }, [commentInfo.goodPercent]);

    const [status, setStatus] = useState("loading");
    useEffect(() => {
        let active = true;
        setCommentInfo({ total: 0 });
        setCommentList([]);
        setStatus("loading");
        if (productId) {
            void getComment(productId).then(info => {
                if (active) { setCommentInfo(info); setStatus("ready"); }
            }).catch(() => { if (active) setStatus("error"); });
            void getCommentList(productId, { type: 1, page: 1 }).then(result => {
                if (active) setCommentList(result.records.slice(0, gallery ? 10 : 2));
            }).catch(() => {});
        }
        return () => { active = false; };
    }, [productId, gallery]);

    const handleToComment = (isHasComment: boolean) => {
        if (isHasComment) {
            Taro.navigateTo({ url: `/pages/product/comment?id=${productId}` });
        }
    };

    /* 原 <uni-rate :readonly="true" :value="score" size="16" color="#e0e1e5" active-color="#ffb21c" /> → 星形字符只读渲染 */
    const renderRate = (value: number) => (
        <View className="uni-rate-inline" style={{ fontSize: "16px", lineHeight: 1, color: "#e0e1e5" }}>
            {[1, 2, 3, 4, 5].map((star) => (
                <Text key={star} style={{ color: star <= Math.round(value) ? "#ffb21c" : "#e0e1e5" }}>
                    ★
                </Text>
            ))}
        </View>
    );

    if (gallery && !hasComment) {
        return <View className="pd-section pd-gallery"><View className="pd-line">
            <Text>{t("商品评价")}</Text><Text>{t(status === "ready" ? "暂无评价" : status === "error" ? "评价加载失败" : "加载中")}</Text>
        </View></View>;
    }
    if (gallery) {
        const photos = commentList.flatMap(item => Array.isArray(item.showPics) ? item.showPics : [])
            .map(pic => imageFormat(typeof pic === "string" ? pic : pic?.picThumb || pic?.picUrl || "")).filter(Boolean).slice(0, 4);
        const tags = Array.from(new Set(commentList.flatMap(item => Array.isArray(item.commentTag) ? item.commentTag : [])
            .filter((tag): tag is string => typeof tag === "string" && !!tag))).slice(0, 4);
        return <View className="pd-section pd-gallery" onClick={() => handleToComment(true)}>
            <View className="pd-line"><Text>{t(photos.length ? "买家秀" : "商品评价")}</Text><Text>{t("共")}{commentInfo.total}{t("条评论")} ›</Text></View>
            {tags.length > 0 && <View className="pd-tags">{tags.map(tag => <Text key={tag}>{tag}</Text>)}</View>}
            {photos.length ? <View className="pd-photos">{photos.map((src, i) => <Image key={i} src={src} mode="aspectFill" />)}</View>
                : <View className="line1">{commentList[0]?.content}</View>}
        </View>;
    }
    return (
        <View className={`evaluate-card-box ${overseas ? "evaluate-card-box--overseas" : ""}`} onClick={() => handleToComment(hasComment)}>
            <View className="evaluate-card">
                <View className={`evaluate-card-header ${!hasComment ? "product-evaluate-card-empty" : ""}`}>
                    <View className="evaluate-title">
                        <View className="title-left">
                            <View className="title-text">{t("评价")}</View>
                            <View className="title-desc">
                                <Image className="title-desc-img" src={staticResource("common/safety.png")} />
                                <Text className="title-desc-text line1">{t("真实用户评价")}</Text>
                            </View>
                        </View>
                        <View
                            className="evaluate-title-right"
                            onClick={(e) => {
                                e.stopPropagation();
                                handleToComment(hasComment);
                            }}
                        >
                            <Text className="title-right-text">{t(hasComment ? "全部" : "暂时无评论")}</Text>
                            {hasComment ? <Text className="iconfont-h5 icon-a-gengduo20" /> : null}
                        </View>
                    </View>
                    {hasComment ? (
                        <View className="evaluate-score-box">
                            <View className="evaluate-score">
                                {renderRate(score)}
                                <View className="score-num">{score}</View>
                                <View className="comment-total">({Number(commentInfo.total) || 0} {t("条评价")})</View>
                            </View>
                        </View>
                    ) : null}
                </View>
                {hasComment && commentList.length > 0 ? (
                    <View className="evaluate-items">
                        {commentList.map((item, index) => (
                            <CommentItem key={index} className="evaluate-item" item={item} />
                        ))}
                    </View>
                ) : null}
            </View>
        </View>
    );
}
