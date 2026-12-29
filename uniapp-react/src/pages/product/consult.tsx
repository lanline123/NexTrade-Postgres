import { useEffect, useRef, useState } from "react";
import { Image, Text, Textarea, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import TigPopup from "@/components/tig/tig-popup/TigPopup";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import FixedPlaceholder from "@/components/tig/tig-fixed-placeholder/FixedPlaceholder";
import { productImage } from "@/utils/format";
import { getProductConsultationList, getProductDetail, publishProductQuestion } from "@/api/product/product";
import type { ProductConsultationItem, ProductItem } from "@/types/product/product";
import { useUserStore } from "@/store/user";
import { handleLogin } from "@/utils/handleLogin";
import { t } from "@/utils/i18n";
import "./consult.scss";

function useDiscussion(productId: number, questionId?: number) {
    const [items, setItems] = useState<ProductConsultationItem[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        let active = true;
        setStatus("loading");
        void getProductConsultationList({ productId, questionId, page, size: 10 }).then(result => {
            if (!active) return;
            setItems(prev => {
                const rows = page === 1 ? result.records : prev.concat(result.records);
                return Array.from(new Map(rows.map(row => [row.id, row])).values());
            });
            setTotal(result.total);
            setStatus("ready");
        }).catch(() => { if (active) setStatus("error"); });
        return () => { active = false; };
    }, [productId, questionId, page, retry]);
    const footer = status === "error" ? <View className="qa-more" onClick={() => setRetry(n => n + 1)}>{t("加载失败，点击重试")}</View>
        : status === "loading" ? <View className="qa-more">{t("加载中")}</View>
        : items.length < total ? <View className="qa-more" onClick={() => setPage(n => n + 1)}>{t("加载更多")}</View> : null;
    return { items, setItems, total, footer, refresh: () => { setPage(1); setRetry(n => n + 1); } };
}

function Answers({ productId, questionId }: { productId: number; questionId: number }) {
    const { items, footer } = useDiscussion(productId, questionId);
    return <View>
        {items.map(item => <View className="qa-answer" key={item.id}>
            <Text className="qa-mark">{t("答")}</Text>
            <View>{item.content}<View className="qa-date">{item.addTime}</View></View>
        </View>)}
        {footer}
    </View>;
}

function requireMember() {
    if (useUserStore.getState().token || Taro.getStorageSync("token")) return true;
    handleLogin();
    return false;
}

export default function ProductConsultPage() {
    const { params } = useRouter();
    const productId = Number(params.id);
    const shopId = Number(params.shopId) || 0;
    const [product, setProduct] = useState<ProductItem>();
    const questions = useDiscussion(productId);
    const [expanded, setExpanded] = useState<number>();
    const [target, setTarget] = useState<ProductConsultationItem | null>();
    const [content, setContent] = useState("");
    const [saving, setSaving] = useState(false);
    const pending = useRef(false);
    useEffect(() => {
        let active = true;
        void getProductDetail({ id: productId, shopId }).then(result => {
            if (active) setProduct(result.item);
        }).catch(() => {});
        return () => { active = false; };
    }, [productId, shopId]);

    const open = (question: ProductConsultationItem | null) => {
        if (!requireMember()) return;
        setContent("");
        setTarget(question);
    };
    const submit = async () => {
        const text = content.trim();
        if (!text || pending.current || target === undefined || !requireMember()) return;
        pending.current = true;
        setSaving(true);
        try {
            await publishProductQuestion({ productId, questionId: target?.id, content: text });
            setTarget(undefined);
            if (target) {
                questions.setItems(rows => rows.map(row => row.id === target.id
                    ? { ...row, answerCount: row.answerCount + 1, latestAnswer: text } : row));
                setExpanded(target.id);
            } else {
                questions.refresh();
                setExpanded(undefined);
                void Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
            }
            Taro.eventCenter?.trigger("productQAChanged", productId);
            Taro.showToast({ title: t("发布成功"), icon: "success" });
        } catch (error: any) {
            Taro.showToast({ title: error?.message || t("发布失败，请重试"), icon: "none" });
        } finally {
            pending.current = false;
            setSaving(false);
        }
    };
    return <TigLayout title={t("问大家")}>
        <View className="product-qa">
            {product && <View className="qa-product"><Image src={productImage(product)} mode="aspectFill" />{product.productName}</View>}
            <View className="qa-heading">{t("全部问题")} ({questions.total})</View>
            {questions.items.map(item => <View className="qa-card" key={item.id}>
                <View className="qa-title"><Text className="qa-mark">{t("问")}</Text><View>{item.content}</View></View>
                {expanded === item.id ? <Answers key={item.answerCount} productId={productId} questionId={item.id} />
                    : item.latestAnswer && <View className="qa-answer"><Text className="qa-mark">{t("答")}</Text><View>{item.latestAnswer}</View></View>}
                <View className="qa-actions">
                    {item.answerCount > 0 ? <Text onClick={() => setExpanded(expanded === item.id ? undefined : item.id)}>
                        {expanded === item.id ? t("收起回答") : t("查看全部") + item.answerCount + t("个回答") + " ›"}
                    </Text> : <Text>{t("暂无回答")}</Text>}
                    <Text className="qa-write" onClick={() => open(item)}>{t("写回答")}</Text>
                </View>
            </View>)}
            {questions.footer || (!questions.items.length && <View className="qa-more">{t("还没有问题，来问第一个吧")}</View>)}
        </View>
        <FixedPlaceholder backgroundColor="#fff">
            <View className="qa-primary" onClick={() => open(null)}>{t("去提问")}</View>
        </FixedPlaceholder>
        <TigPopup position="bottom" visible={target !== undefined} closeable={false} onClose={() => { if (!saving) setTarget(undefined); }}>
            <View className="qa-editor">
                <View className="qa-actions">
                    <Text onClick={() => { if (!saving) setTarget(undefined); }}>{t("取消")}</Text>
                    <Text className="qa-heading">{t(target ? "写回答" : "向大家提问")}</Text>
                    <Text className={content.trim() && !saving ? "qa-submit" : ""} onClick={submit}>{t(saving ? "发布中" : "发布")}</Text>
                </View>
                {target && <View className="qa-context">{target.content}</View>}
                <Textarea focus={target !== undefined} maxlength={200} value={content} disabled={saving}
                    placeholder={t(target ? "分享你的使用体验" : "关于这件商品，你想了解什么？")}
                    onInput={e => setContent(e.detail.value)} />
                <View className="qa-actions"><Text>{t("内容公开可见，请勿填写个人信息")}</Text><Text>{content.length}/200</Text></View>
            </View>
        </TigPopup>
    </TigLayout>;
}
