import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Button } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import {
    emptyFormValues,
    getFulfillLink,
    normalizeFormValues,
    parseFormSchema,
    submitFulfillLink,
    upstreamStatusKind,
    validateUpstreamForm,
    type FulfillLinkData,
    type UpstreamFormValues
} from "@/api/upstream";
import UpstreamForm from "@/components/upstream/UpstreamForm";
import { t } from "@/utils/i18n";
import "./index.scss";

/**
 * 履约链接页（我方新增，buff link 模式）：匿名凭 token 打开，只展示
 * 商品名 / 额度账 / 填单表单 / 工作台时间线——不显示价格与任何其他订单信息。
 * 每 10 秒轮询拉最新状态；剩余额度为 0 时表单关闭、只看进度。
 */

function fmtTime(value: number | string | null | undefined): string {
    if (value === null || value === undefined || value === "") return "-";
    const num = Number(value);
    if (Number.isFinite(num) && num > 0) {
        const ms = num > 1e12 ? num : num * 1000;
        const d = new Date(ms);
        const pad = (n: number) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    }
    return String(value);
}

function valuesText(values?: UpstreamFormValues | null): string {
    if (!values) return "";
    const flat = (row: Record<string, any>) =>
        Object.entries(row)
            .map(([key, value]) => `${key}：${String(value ?? "")}`)
            .join("，");
    if (Array.isArray((values as any).rows)) {
        return ((values as any).rows as Array<Record<string, any>>).map(flat).join("；");
    }
    return flat(values);
}

export default function FulfillPage() {
    const router = useRouter();
    const token = String(router.params?.token || "");
    const [data, setData] = useState<FulfillLinkData | null>(null);
    const [loadError, setLoadError] = useState("");
    const [values, setValues] = useState<UpstreamFormValues>({});
    const [submitting, setSubmitting] = useState(false);
    const schemaKeyRef = useRef("");

    const load = useCallback(async () => {
        if (!token) {
            setLoadError(t("链接无效"));
            return;
        }
        try {
            const result = await getFulfillLink(token);
            setData(result);
            setLoadError("");
            // 表单初值：schema 首次到达（或变化）时才重置，避免轮询冲掉正在填的内容
            const schema = parseFormSchema(result.formSchema);
            const schemaKey = schema ? JSON.stringify(schema) : "";
            if (schema && schemaKey !== schemaKeyRef.current) {
                schemaKeyRef.current = schemaKey;
                setValues(emptyFormValues(schema));
            }
        } catch (error: any) {
            setLoadError(error?.message || t("链接加载失败"));
        }
    }, [token]);

    useEffect(() => {
        void load();
        const timer = setInterval(() => {
            void load();
        }, 10000);
        return () => clearInterval(timer);
    }, [load]);

    if (loadError && !data) {
        return (
            <View className="fulfill-page">
                <View className="fulfill-empty">
                    <Text>{loadError}</Text>
                    <Button className="fulfill-retry" onClick={() => void load()}>
                        {t("重试")}
                    </Button>
                </View>
            </View>
        );
    }
    if (!data) {
        return (
            <View className="fulfill-page">
                <View className="fulfill-empty">
                    <Text>{t("加载中...")}</Text>
                </View>
            </View>
        );
    }

    const schema = parseFormSchema(data.formSchema);
    const quota = data.quota || { total: 0, used: 0, remaining: 0, progressPct: 0 };
    const formClosed = Boolean(data.closed) || Number(quota.remaining) <= 0;
    const progressPct = Math.max(
        0,
        Math.min(100, Number(quota.progressPct) || (Number(quota.total) > 0 ? Math.round((Number(quota.used) / Number(quota.total)) * 100) : 0))
    );

    const submit = async () => {
        if (!schema || submitting) return;
        const error = validateUpstreamForm(values, schema);
        if (error) {
            Taro.showToast({ title: error, icon: "none" });
            return;
        }
        setSubmitting(true);
        try {
            const result = await submitFulfillLink(token, normalizeFormValues(values, schema));
            Taro.showToast({ title: t("提交成功，剩余 {n} 次额度", { n: result.remaining }), icon: "none" });
            setValues(emptyFormValues(schema));
            await load();
        } catch (error: any) {
            Taro.showToast({ title: error?.message || t("提交失败"), icon: "none" });
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <View className="fulfill-page">
            <Text className="fulfill-title">{data.productName}</Text>
            <Text className="fulfill-desc">
                {t("凭链接填单消耗额度，每提交一单消耗相应额度，处理进度会在下方实时更新。")}
                {data.expiresAt ? ` ${t("链接有效期至")} ${fmtTime(data.expiresAt)}` : ""}
            </Text>

            {/* 额度账 */}
            <View className="fulfill-card">
                <View className="fulfill-quota-nums">
                    <Text>
                        {t("额度总数")}：{quota.total}
                    </Text>
                    <Text>
                        {t("已用")}：{quota.used}
                    </Text>
                    <Text>
                        {t("剩余")}：{quota.remaining}
                    </Text>
                </View>
                <View className="fulfill-progress">
                    <View className="fulfill-progress__bar" style={{ width: `${progressPct}%` }} />
                </View>
                <Text className="fulfill-progress__pct">{progressPct}%</Text>
            </View>

            {/* 填单表单 */}
            {schema ? (
                formClosed ? (
                    <View className="fulfill-card fulfill-closed">
                        <Text>{data.closed ? t("该链接已关闭，不能再提交。") : t("额度已用完，表单已关闭，以下为处理进度。")}</Text>
                    </View>
                ) : (
                    <View className="fulfill-card">
                        <UpstreamForm schema={schema} values={values} onChange={setValues} />
                        <Button className="fulfill-submit" loading={submitting} onClick={() => void submit()}>
                            {t("提交")}
                        </Button>
                    </View>
                )
            ) : null}

            {/* 工作台时间线 */}
            <Text className="fulfill-subtitle">{t("处理进度")}</Text>
            {(data.submissions || []).length ? (
                (data.submissions || []).map((sub) => {
                    const kind = upstreamStatusKind(sub.status, sub);
                    const statusText = kind === "done" ? t("已完成") : kind === "failed" ? t("处理失败") : t("处理中");
                    return (
                        <View className={`fulfill-sub is-${kind}`} key={sub.id}>
                            <View className="fulfill-sub__head">
                                <Text className="fulfill-sub__status">{statusText}</Text>
                                {sub.quotaUsed ? (
                                    <Text className="fulfill-sub__quota">
                                        {t("消耗额度")} {sub.quotaUsed}
                                    </Text>
                                ) : null}
                            </View>
                            {valuesText(sub.values) ? <Text className="fulfill-sub__values">{valuesText(sub.values)}</Text> : null}
                            <View className="fulfill-sub__times">
                                <Text>
                                    {t("提交时间")}：{fmtTime(sub.submittedAt)}
                                </Text>
                                <Text>
                                    {t("开始处理")}：{fmtTime(sub.startedAt)}
                                </Text>
                                <Text>
                                    {t("完成时间")}：{fmtTime(sub.finishedAt)}
                                </Text>
                            </View>
                            {kind === "done" && sub.resultText ? <Text className="fulfill-sub__result">{sub.resultText}</Text> : null}
                            {kind === "failed" && sub.errorZh ? <Text className="fulfill-sub__error">{sub.errorZh}</Text> : null}
                        </View>
                    );
                })
            ) : (
                <Text className="fulfill-none">{t("暂无提交记录")}</Text>
            )}
        </View>
    );
}
