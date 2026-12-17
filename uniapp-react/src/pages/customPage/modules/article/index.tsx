import { useEffect, useMemo, useState } from "react";
import { Image, Text, View } from "@tarojs/components";

import { formatCommonStyle, designPxToRpx } from "@/components/modules";
import { getArticleList } from "@/api/article/article";
import { redirect } from "@/utils";
import { imageFormat } from "@/utils/format";

import "./index.scss";

interface Props {
    module: any;
    moduleIndex?: number;
    index?: number;
}

// The editor stores either a single category ID or a list. The public API takes one ID per request.
function epochMillis(value: unknown) {
    const time = Number(value);
    return time < 1e12 ? time * 1000 : time;
}

export default function ArticleModule({ module }: Props) {
    const d = useMemo(() => {
        const data = module?.data && typeof module.data === "object" ? module.data : {};
        return { ...module, ...data };
    }, [module]);

    const commonStyle = useMemo(
        () => formatCommonStyle(d.moduleStyle ?? {}, d.contentStyle ?? {}, d.subTitle ?? {}),
        [d]
    );
    const [list, setList] = useState<any[]>([]);

    const style = Number(d.style ?? 1);
    const count = Number(d.articleNum);
    const articleNum = Number.isSafeInteger(count) && count > 0 ? count : 10;
    const raw = d.articleCategoryId;
    const ids = Array.isArray(raw) ? raw : [raw];
    const categoryKey = [...new Set(ids.map(Number).filter(id => Number.isSafeInteger(id) && id > 0))].join(",");

    useEffect(() => {
        let cancelled = false;
        setList([]);
        const categories = categoryKey ? categoryKey.split(",").map(Number) : [undefined];
        const load = async (articleCategoryId?: number) => {
            const res: any = await getArticleList({ page: 1, size: articleNum, categorySn: "", articleCategoryId });
            const records = res?.records ?? res?.data?.records;
            if (!Array.isArray(records)) return [];
            return records.filter(item => item?.articleId && (!articleCategoryId || Number(item.articleCategoryId) === articleCategoryId));
        };
        Promise.all(categories.map(id => load(id).catch(() => []))).then(groups => {
            if (cancelled) return;
            const rows = groups.flat();
            // Match the server order when merging independently filtered categories.
            if (groups.length > 1) rows.sort((a, b) =>
                Number(b.isTop ?? 0) - Number(a.isTop ?? 0) ||
                epochMillis(b.addTime) - epochMillis(a.addTime) || b.articleId - a.articleId);
            setList(rows.slice(0, articleNum));
        });
        return () => { cancelled = true; };
    }, [articleNum, categoryKey]);

    if (!list.length) return null;

    const colors = d.moduleColor || {};
    const viewOf = (r: any) => r.pageView ?? r.viewNum ?? r.viewCount ?? r.clickCount;
    const likeOf = (r: any) => r.likeNum ?? r.likeCount ?? r.likes;
    /** addTime：后端下发 epoch 秒（数字或数字字符串），格式化为 YYYY-MM-DD HH:mm；已格式化字符串原样；0/空不显示 */
    const timeTextOf = (value: any): string => {
        if (value === undefined || value === null || value === "" || value === 0 || value === "0") return "";
        const num = typeof value === "number" ? value : /^\d+$/.test(String(value)) ? Number(value) : NaN;
        if (!Number.isFinite(num)) return String(value);
        const dt = new Date(epochMillis(num));
        if (!Number.isFinite(dt.getTime())) return "";
        const p = (n: number) => String(n).padStart(2, "0");
        return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())} ${p(dt.getHours())}:${p(dt.getMinutes())}`;
    };

    return (
        <View
            className={`module-ad-con module-article article-style__${style}`}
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
                    commonStyle.moduleContentStyle.boxRadius2 +
                    commonStyle.moduleContentStyle.boxShadow +
                    commonStyle.moduleContentStyle.innerPadding
                }
            >
                {list.map((article) => {
                    const timeText = timeTextOf(article.addTime);
                    return (
                        <View
                            key={article.articleId}
                            className="article-item"
                            onClick={() => redirect({ url: `/pages/article/news/detail?id=${article.articleId}` })}
                        >
                            {article.articleThumb ? (
                                <Image className="article-item__thumb" src={imageFormat(article.articleThumb)} mode="aspectFill" style={`border-radius: ${designPxToRpx(d.picRadius || 0)};`} />
                            ) : null}
                            <View className="article-item__main">
                                <Text
                                    className="article-item__title"
                                    style={{ color: colors.articleNameColor || "#333", fontWeight: d.articleNameWeight || 400 }}
                                >
                                    {article.articleTitle}
                                </Text>
                                <View className="article-item__meta">
                                    {Number(d.showTime ?? 1) !== 0 && timeText ? (
                                        <Text style={{ color: colors.articleTimeColor || "#999" }}>{timeText}</Text>
                                    ) : null}
                                    {Number(d.showPageView ?? 1) !== 0 && viewOf(article) !== undefined ? (
                                        <Text style={{ color: colors.articleViewColor || colors.statisticColor || "#999" }}>{viewOf(article)}</Text>
                                    ) : null}
                                    {Number(d.showLike ?? 1) !== 0 ? (
                                        <Text style={{ color: colors.articleLikeColor || colors.statisticColor || "#999" }}>{likeOf(article) ?? 0}</Text>
                                    ) : null}
                                </View>
                            </View>
                        </View>
                    );
                })}
            </View>
        </View>
    );
}
