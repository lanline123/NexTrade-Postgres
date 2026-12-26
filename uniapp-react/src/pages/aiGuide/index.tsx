import { useEffect, useRef, useState, type ReactNode } from "react";
import { Image, Input, ScrollView, Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";

import FormatPrice from "@/components/format-price/FormatPrice";
import {
    createGuideConversation,
    getGuideConversations,
    getGuideMessages,
    getKefuStatus,
    kefuHandoff,
    kefuRefundDecide,
    kefuRefundPrepare,
    stopGuideChat,
    streamGuideChat,
    transcribeVoiceBlob,
    transcribeVoiceFile,
    GUIDE_LOGIN_EXPIRED_MSG,
    type GuideCard,
    type GuideMessage,
    type KefuAgentCard,
    type KefuStatus
} from "@/api/guide";
import { uploadImage } from "@/utils/upload";
import { useUserStore } from "@/store/user";
import { handleLogin } from "@/utils/handleLogin";
import { priceGateCopy } from "@/utils/inquiry";
import { t } from "@/utils/i18n";
import { convertInlineRpx } from "@/utils/inlineRpxH5";

import "./index.scss";

/**
 * AI 导购（我方新增，受限 MVP）：独立入口页，非 IM 会话。
 * - 仅登录买家可用（未登录给登录引导，后端接口本身也在 require_auth 组）；
 *   登录态被后端拒绝（401）时同样切到引导态并带「去登录」入口，不只留一句提示；
 * - 流式回复（SSE），工具产出的商品卡随消息渲染，价格走既有门控口径
 *   （卡数据已由后端按当前买家身份脱敏：priceVisible=false 时显示门控文案，
 *   可见时用 FormatPrice 渲染，与全站列表/详情同一口径）；
 * - 不做图片搜索/比价（评估定版范围外）。
 * - 多形式咨询 + 智能客服入口（原版有 v6.0.1，与 PC 同端点）：
 *   转人工 / 退款代办确认卡 / 语音转写（文字回显输入框可改再发）/
 *   图片咨询（uploadImage 上传后随消息发送）；语音与图片按
 *   GET ai/kefu/status 置灰，无配置不报错。
 */

interface DisplayMsg {
    key: string;
    /** 1 买家 / 2 助手 / 3 商品卡组 */
    role: 1 | 2 | 3;
    content: string;
    cards?: GuideCard[];
    /** 买家带图消息的图片（多形式咨询） */
    imageUrl?: string;
    pending?: boolean;
}

const SAMPLES = ["帮我推荐一款电池", "18650 电池多少钱？", "我的订单到哪了？"];

let seq = 0;
const nextKey = () => `m${Date.now()}-${seq++}`;

function toDisplay(rows: GuideMessage[]): DisplayMsg[] {
    const out: DisplayMsg[] = [];
    for (const r of rows) {
        if (r.role === 1) {
            out.push({
                key: `h${r.msgId}`,
                role: 1,
                content: r.content,
                imageUrl: r.imageUrl || undefined
            });
        } else if (r.role === 2) {
            // 纯工具调用轮（无文本）不单独渲染，其商品卡由随后的工具行呈现
            if (r.content) out.push({ key: `h${r.msgId}`, role: 2, content: r.content });
        } else if (r.role === 3) {
            const cards = r.toolCalls?.cards || [];
            if (cards.length > 0) out.push({ key: `h${r.msgId}`, role: 3, content: "", cards });
        }
    }
    return out;
}

/* ---------- GFM 表格段（导购回复的表格原先随纯文本裸渲染、竖线原样显示错版，
   本批把表格段解析为结构化网格；文本段仍走 <Text> 直出，全量 Markdown 渲染
   仍属既登记的独立立项，不在本批） ---------- */

type GuideAlign = "left" | "center" | "right" | undefined;

type GuideSegment =
    | { type: "text"; text: string }
    | { type: "table"; header: string[]; aligns: GuideAlign[]; rows: string[][] };

/** 拆一行表格为单元格：处理首尾竖线与 \| 转义（与 PC GuideMarkdown 同口径）。 */
function splitTableRow(line: string): string[] {
    let t = line.trim();
    if (t.startsWith("|")) t = t.slice(1);
    if (t.endsWith("|") && !t.endsWith("\\|")) t = t.slice(0, -1);
    const cells: string[] = [];
    let cur = "";
    for (let i = 0; i < t.length; i += 1) {
        if (t[i] === "\\" && t[i + 1] === "|") {
            cur += "|";
            i += 1;
            continue;
        }
        if (t[i] === "|") {
            cells.push(cur.trim());
            cur = "";
            continue;
        }
        cur += t[i];
    }
    cells.push(cur.trim());
    return cells;
}

function parseSepAlign(cell: string): GuideAlign | null {
    const c = cell.trim();
    if (!/^:?-+:?$/.test(c)) return null;
    const left = c.startsWith(":");
    const right = c.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    if (left) return "left";
    return undefined;
}

function isTableSepRow(line: string): boolean {
    if (!line.includes("-")) return false;
    const cells = splitTableRow(line);
    return cells.length > 0 && cells.every((c) => parseSepAlign(c) !== null);
}

function isTableStart(lines: string[], i: number): boolean {
    if (i + 1 >= lines.length) return false;
    if (!lines[i].includes("|")) return false;
    if (!isTableSepRow(lines[i + 1])) return false;
    return splitTableRow(lines[i]).length === splitTableRow(lines[i + 1]).length;
}

/** 把助手回复按行拆为文本段与表格段（表格 = 表头行 + 分隔行 + 数据行）。 */
function splitGuideSegments(content: string): GuideSegment[] {
    const lines = content.replace(/\r\n/g, "\n").split("\n");
    const segs: GuideSegment[] = [];
    let buf: string[] = [];
    const flush = () => {
        const text = buf.join("\n").trim();
        if (text) segs.push({ type: "text", text });
        buf = [];
    };
    let i = 0;
    while (i < lines.length) {
        if (isTableStart(lines, i)) {
            flush();
            const header = splitTableRow(lines[i]);
            const aligns = splitTableRow(lines[i + 1]).map((c) => parseSepAlign(c) ?? undefined);
            const rows: string[][] = [];
            i += 2;
            while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
                const cells = splitTableRow(lines[i]);
                while (cells.length < header.length) cells.push("");
                rows.push(cells.slice(0, header.length));
                i += 1;
            }
            segs.push({ type: "table", header, aligns, rows });
            continue;
        }
        buf.push(lines[i]);
        i += 1;
    }
    flush();
    return segs;
}

/** 单元格行内格式：仅 **加粗** 与 `代码` 两类（导购表格内的实际用法），其余原文。 */
function renderGuideInline(text: string, keyPrefix: string): ReactNode[] {
    const parts = text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).filter((p) => p !== "");
    return parts.map((p, idx) => {
        if (p.startsWith("**") && p.endsWith("**") && p.length > 4) {
            return (
                <Text key={`${keyPrefix}-${idx}`} className="guide-md-bold">
                    {p.slice(2, -2)}
                </Text>
            );
        }
        if (p.startsWith("`") && p.endsWith("`") && p.length > 2) {
            return (
                <Text key={`${keyPrefix}-${idx}`} className="guide-md-code">
                    {p.slice(1, -1)}
                </Text>
            );
        }
        return <Text key={`${keyPrefix}-${idx}`}>{p}</Text>;
    });
}

/** 列宽估算：全角字按 1 单位、半角按 0.55 单位，24rpx 字号下约 25rpx/单位，夹在 120~440rpx。 */
function guideCellUnits(s: string): number {
    let u = 0;
    for (const ch of s) u += /[^\x00-\xff]/.test(ch) ? 1 : 0.55;
    return u;
}

function GuideTable({ seg }: { seg: Extract<GuideSegment, { type: "table" }> }) {
    const widths = seg.header.map((h, j) => {
        const maxU = Math.max(guideCellUnits(h), ...seg.rows.map((r) => guideCellUnits(r[j] || "")));
        return Math.min(440, Math.max(120, Math.ceil(maxU * 25) + 28));
    });
    const total = widths.reduce((a, b) => a + b, 0);
    const renderRow = (cells: string[], rowIdx: number, isHead: boolean) => (
        <View key={rowIdx} className={`guide-table__row${isHead ? " guide-table__row--head" : ""}`}>
            {cells.map((c, j) => (
                        <View key={j} className="guide-table__cell" style={{ width: convertInlineRpx(`${widths[j]}rpx`) }}>
                    <Text
                        className={`guide-table__celltext${isHead ? " guide-table__celltext--head" : ""}`}
                        style={{ textAlign: seg.aligns[j] || "left" }}
                    >
                        {renderGuideInline(c, `r${rowIdx}c${j}`)}
                    </Text>
                </View>
            ))}
        </View>
    );
    return (
        <ScrollView className="guide-tablewrap" scrollX>
                    <View className="guide-table" style={{ width: convertInlineRpx(`${total}rpx`) }}>
                {renderRow(seg.header, -1, true)}
                {seg.rows.map((r, i) => renderRow(r, i, false))}
            </View>
        </ScrollView>
    );
}

function GuideProductCard({ card }: { card: GuideCard }) {
    const gated = card.priceVisible === false;
    const gate = priceGateCopy(card.priceGate);
    return (
        <View
            className="guide-card"
            onClick={() => Taro.navigateTo({ url: `/pages/product/index?id=${card.productId}` }).catch(() => {})}
        >
            <Image className="guide-card__img" src={card.picThumb || card.picUrl || ""} mode="aspectFill" />
            <View className="guide-card__name">{card.productName}</View>
            {gated ? (
                <Text className="guide-card__gate">{gate.text}</Text>
            ) : (
                <View className="guide-card__price">
                    <FormatPrice displayPrice priceData={card.productPrice} />
                </View>
            )}
        </View>
    );
}

export default function AiGuide() {
    const router = useRouter();
    // 搜索页 AI 搜索提交带入的词（?q=）：进页自动发送一次；未登录先走登录引导、
    // q 保留不丢弃，登录成功（token 出现）后仍自动发送。
    const rawQuery = typeof router.params.q === "string" ? router.params.q.trim() : "";
    // H5 的 useRouter 保留 URL 编码。仅解码一次，兼容直接输入含百分号的链接。
    let initialQuery = rawQuery;
    if (process.env.TARO_ENV === "h5") {
        try {
            initialQuery = decodeURIComponent(rawQuery).trim();
        } catch {
            initialQuery = rawQuery;
        }
    }
    const autoSentRef = useRef(false);
    const token = useUserStore((s) => s.token);
    // 本地有令牌但被后端拒绝（401）：与未登录同形态切引导态，文案用过期提示
    const [authExpired, setAuthExpired] = useState(false);
    const [convId, setConvId] = useState<number | null>(null);
    const [messages, setMessages] = useState<DisplayMsg[]>([]);
    const [input, setInput] = useState(initialQuery);
    const [sending, setSending] = useState(false);
    const [scrollInto, setScrollInto] = useState("");
    // 智能客服 + 多形式咨询（status 置灰依据；拉取失败按不可用处理不阻塞导购）
    const [kefuStatus, setKefuStatus] = useState<KefuStatus | null>(null);
    const [handoffBusy, setHandoffBusy] = useState(false);
    const [refundOrderId, setRefundOrderId] = useState("");
    const [refundCard, setRefundCard] = useState<KefuAgentCard | null>(null);
    const [refundBusy, setRefundBusy] = useState(false);
    const [pendingImage, setPendingImage] = useState("");
    const [recording, setRecording] = useState(false);
    const [transcribing, setTranscribing] = useState(false);
    const recordRef = useRef<{
        stop: () => void;
        startedAt: number;
        timer: ReturnType<typeof setTimeout>;
    } | null>(null);
    const streamRef = useRef<{ abort: () => void } | null>(null);
    const currentAssistantKey = useRef<string>("");
    const convIdRef = useRef<number | null>(null);

    const setConv = (id: number | null) => {
        convIdRef.current = id;
        setConvId(id);
    };

    // 进页续接最近会话（无则等首条消息由后端建会话）
    useEffect(() => {
        // 令牌变化（重新登录/退出）时复位过期态，避免引导态残留
        setAuthExpired(false);
        if (!token) return;
        let cancelled = false;
        (async () => {
            try {
                const status = await getKefuStatus();
                if (!cancelled && status) setKefuStatus(status);
            } catch {
                // status 拉取失败：语音/图片入口保持置灰，导购本身不受影响
            }
            // 带 q 进页是新一轮 AI 搜索：不续接旧会话，避免历史消息覆盖自动发送的那条
            if (initialQuery) return;
            try {
                const { list } = await getGuideConversations();
                if (cancelled || !list || list.length === 0) return;
                const latest = list[0];
                setConv(latest.convId);
                const res = await getGuideMessages(latest.convId);
                if (!cancelled && res?.list) setMessages(toDisplay(res.list));
            } catch {
                // 续接失败不阻塞：按新会话开始
            }
        })();
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token]);

    useEffect(() => {
        if (messages.length > 0) {
            setScrollInto(`anchor-${messages[messages.length - 1].key}`);
        }
    }, [messages]);

    const patchAssistant = (fn: (m: DisplayMsg) => DisplayMsg) => {
        const key = currentAssistantKey.current;
        setMessages((prev) => prev.map((m) => (m.key === key ? fn(m) : m)));
    };

    const send = (raw?: string) => {
        const content = (raw ?? input).trim();
        const imageUrl = raw === undefined ? pendingImage : "";
        if ((!content && !imageUrl) || sending) return;
        setInput("");
        setPendingImage("");
        const userMsg: DisplayMsg = {
            key: nextKey(),
            role: 1,
            content,
            imageUrl: imageUrl || undefined
        };
        const assistantMsg: DisplayMsg = { key: nextKey(), role: 2, content: "", pending: true };
        currentAssistantKey.current = assistantMsg.key;
        setMessages((prev) => [...prev, userMsg, assistantMsg]);
        setSending(true);
        streamRef.current = streamGuideChat(
            {
                convId: convIdRef.current ?? undefined,
                content,
                imageUrl: imageUrl || undefined
            },
            {
                onAssistant: (_msgId, newConvId) => {
                    if (newConvId) setConv(newConvId);
                },
                onDelta: (delta) => {
                    patchAssistant((m) => ({ ...m, content: m.content + delta }));
                },
                onTool: (_name, status, cards) => {
                    if (status === "done" && cards.length > 0) {
                        const cardMsg: DisplayMsg = { key: nextKey(), role: 3, content: "", cards };
                        setMessages((prev) => [...prev, cardMsg]);
                    }
                },
                onError: (message) => {
                    patchAssistant((m) => (m.content ? m : { ...m, content: message }));
                    Taro.showToast({ title: message, icon: "none" }).catch(() => {});
                    // 令牌被拒：切到带「去登录」入口的引导态（与未登录同形态）
                    if (message === GUIDE_LOGIN_EXPIRED_MSG) setAuthExpired(true);
                },
                onDone: () => {
                    patchAssistant((m) => ({ ...m, pending: false }));
                    setSending(false);
                }
            }
        );
    };

    // q 自动发送一次：已登录立即发；未登录等 token 出现（登录引导返回后）再发；
    // 令牌过期被拒时复位标记，重新登录后补发。语音能力现状不动。
    useEffect(() => {
        if (!initialQuery) return;
        if (authExpired) {
            autoSentRef.current = false;
            return;
        }
        if (!token || autoSentRef.current) return;
        autoSentRef.current = true;
        send(initialQuery);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token, authExpired, initialQuery]);

    const stop = async () => {
        streamRef.current?.abort();
        if (convIdRef.current) {
            try {
                await stopGuideChat(convIdRef.current);
            } catch {
                // 停止请求失败不阻塞本地收口
            }
        }
        patchAssistant((m) => ({ ...m, pending: false }));
        setSending(false);
    };

    const newChat = async () => {
        if (sending) return;
        try {
            const { convId: id } = await createGuideConversation();
            setConv(id);
            setMessages([]);
        } catch {
            Taro.showToast({ title: t("新建会话失败"), icon: "none" }).catch(() => {});
        }
    };

    const toast = (title: string) => {
        Taro.showToast({ title, icon: "none" }).catch(() => {});
    };

    /** 转人工（与 PC 同口径：带最近 6 条摘要，落既有 IM 会话）。 */
    const handoff = async () => {
        if (handoffBusy) return;
        setHandoffBusy(true);
        try {
            const summary = messages
                .filter((m) => m.content)
                .slice(-6)
                .map((m) => `${m.role === 1 ? "买家" : "AI"}：${m.content}`)
                .join("\n");
            const result = await kefuHandoff(0, summary || undefined);
            const text =
                result.reception === "human"
                    ? "已为您转接人工客服，请在客服窗口继续沟通。"
                    : result.reception === "queue"
                      ? "已进入人工客服待接入队列，客服接入后会回复您。"
                      : "当前无客服在线，已为您留言，客服上线后会回复您。";
            setMessages((prev) => [...prev, { key: nextKey(), role: 2, content: t(text) }]);
        } catch (e) {
            toast(e instanceof Error ? e.message : t("转人工失败"));
        } finally {
            setHandoffBusy(false);
        }
    };

    const prepareRefund = async () => {
        const orderId = Number(refundOrderId);
        if (!orderId || refundBusy) return;
        setRefundBusy(true);
        try {
            const { card } = await kefuRefundPrepare(0, orderId);
            setRefundCard(card);
        } catch (e) {
            toast(e instanceof Error ? e.message : t("该订单暂无可申请退款的商品"));
        } finally {
            setRefundBusy(false);
        }
    };

    const decideRefund = async (decision: "confirm" | "dismiss") => {
        if (!refundCard || refundBusy) return;
        setRefundBusy(true);
        try {
            const { card } = await kefuRefundDecide(refundCard.confirmId, decision);
            setRefundCard(card);
            setMessages((prev) => [...prev, { key: nextKey(), role: 2, content: card.text }]);
            if (card.status !== "pending") setRefundOrderId("");
        } catch (e) {
            toast(e instanceof Error ? e.message : t("提交失败"));
        } finally {
            setRefundBusy(false);
        }
    };

    /** 图片咨询：选图（大小按 status 上限校验）→ 既有 uploadImage → 待发送预览。 */
    const pickImage = () => {
        if (!kefuStatus?.imageUnderstand) {
            toast(t("当前 AI 暂不支持看图，可点转人工由人工客服查看"));
            return;
        }
        if (sending) return;
        Taro.chooseImage({
            count: 1,
            sizeType: ["compressed"],
            sourceType: ["album", "camera"],
            success: async (res) => {
                const file = res.tempFiles?.[0] as { path?: string; size?: number } | undefined;
                const path = file?.path || res.tempFilePaths?.[0] || "";
                if (!path) return;
                const maxBytes = kefuStatus.imageMaxBytes || 10 * 1024 * 1024;
                if (file?.size && file.size > maxBytes) {
                    toast(t("图片太大了，请压缩后重试"));
                    return;
                }
                try {
                    const url = await uploadImage(path);
                    if (url) setPendingImage(url);
                } catch {
                    // uploadImage 已 toast
                }
            },
            fail: () => {}
        }).catch(() => {});
    };

    /**
     * 语音咨询：点按开始/结束录音（最长按 status.voiceMaxSeconds，
     * v6 同值 60 秒），整段上传转写，文字回显输入框可改再发，
     * 不直接进对话。H5 走 MediaRecorder（webm/m4a），小程序走
     * RecorderManager（aac）。
     */
    const toggleRecord = async () => {
        if (recording) {
            recordRef.current?.stop();
            return;
        }
        if (!kefuStatus?.voiceInput) {
            toast(t("语音输入暂不可用"));
            return;
        }
        if (sending || transcribing) return;
        const maxMs = (kefuStatus.voiceMaxSeconds || 60) * 1000;
        const finish = async (run: () => Promise<{ text: string }>) => {
            setRecording(false);
            recordRef.current = null;
            setTranscribing(true);
            try {
                const { text } = await run();
                if (text) setInput((prev) => (prev ? `${prev}${text}` : text));
            } catch (e) {
                toast(e instanceof Error ? e.message : t("识别失败，请用键盘输入"));
            } finally {
                setTranscribing(false);
            }
        };
        const nav = typeof navigator !== "undefined" ? (navigator as any) : null;
        if (nav?.mediaDevices?.getUserMedia && typeof window !== "undefined" && typeof (window as any).MediaRecorder !== "undefined") {
            try {
                const stream = await nav.mediaDevices.getUserMedia({ audio: true });
                const recorder = new (window as any).MediaRecorder(stream);
                const chunks: Blob[] = [];
                const startedAt = Date.now();
                recorder.ondataavailable = (e: any) => {
                    if (e.data?.size) chunks.push(e.data);
                };
                recorder.onstop = () => {
                    stream.getTracks().forEach((track: any) => track.stop());
                    const type = recorder.mimeType || "audio/webm";
                    const format = type.includes("mp4") || type.includes("aac") ? "m4a" : "webm";
                    void finish(() =>
                        transcribeVoiceBlob(
                            new Blob(chunks, { type }),
                            Date.now() - startedAt,
                            format
                        )
                    );
                };
                recorder.start();
                setRecording(true);
                const timer = setTimeout(() => recorder.stop(), maxMs);
                recordRef.current = {
                    startedAt,
                    timer,
                    stop: () => {
                        clearTimeout(timer);
                        if (recorder.state !== "inactive") recorder.stop();
                    }
                };
            } catch {
                toast(t("无法使用麦克风，请检查浏览器权限"));
            }
            return;
        }
        const manager = (Taro as any).getRecorderManager?.();
        if (!manager) {
            toast(t("当前环境不支持语音输入"));
            return;
        }
        const startedAt = Date.now();
        manager.onStop((res: { tempFilePath?: string; duration?: number }) => {
            if (!res.tempFilePath) {
                setRecording(false);
                recordRef.current = null;
                return;
            }
            void finish(() =>
                transcribeVoiceFile(
                    res.tempFilePath as string,
                    res.duration || Date.now() - startedAt,
                    "aac"
                )
            );
        });
        manager.onError(() => {
            setRecording(false);
            recordRef.current = null;
            toast(t("录音失败，请用键盘输入"));
        });
        manager.start({ duration: maxMs, sampleRate: 16000, numberOfChannels: 1, format: "aac" });
        setRecording(true);
        const timer = setTimeout(() => manager.stop(), maxMs);
        recordRef.current = {
            startedAt,
            timer,
            stop: () => {
                clearTimeout(timer);
                manager.stop();
            }
        };
    };

    if (!token || authExpired) {
        return (
            <View className="guide-login">
                <Text className="guide-login__title">{t("AI 导购")}</Text>
                <Text className="guide-login__desc">
                    {t(authExpired ? GUIDE_LOGIN_EXPIRED_MSG : "登录后可使用导购：帮你挑商品、查订单")}
                </Text>
                {initialQuery ? (
                    <Text className="guide-login__desc">
                        {t("登录后将自动发送：")}
                        {initialQuery}
                    </Text>
                ) : null}
                <View className="guide-login__btn" onClick={handleLogin}>
                    {t("去登录")}
                </View>
            </View>
        );
    }

    return (
        <View className="guide-page">
            <View className="guide-toolbar">
                <Text className="guide-toolbar__hint">{t("平台导购 · 价格以商品页为准")}</Text>
                <View className="guide-toolbar__actions">
                    <View
                        className={`guide-toolbar__new${handoffBusy ? " guide-toolbar__new--disabled" : ""}`}
                        onClick={handoff}
                    >
                        {t("转人工")}
                    </View>
                    <View className="guide-toolbar__new" onClick={newChat}>
                        {t("新会话")}
                    </View>
                </View>
            </View>
            <ScrollView className="guide-scroll" scrollY scrollIntoView={scrollInto} scrollWithAnimation>
                {messages.length === 0 && (
                    <View className="guide-empty">
                        <Text className="guide-empty__title">{t("你好，我是 AI 导购")}</Text>
                        <Text className="guide-empty__desc">{t("说说你想买什么，或问我价格、订单进度")}</Text>
                        <View className="guide-samples">
                            {SAMPLES.map((s) => (
                                <View key={s} className="guide-sample" onClick={() => send(s)}>
                                    {t(s)}
                                </View>
                            ))}
                        </View>
                    </View>
                )}
                {messages.map((m) => (
                    <View key={m.key} id={`anchor-${m.key}`}>
                        {m.role === 1 && (
                            <View className="guide-row guide-row--user">
                                <View className="guide-bubble guide-bubble--user">
                                    {m.imageUrl ? (
                                        <Image
                                            className="guide-bubble__image"
                                            src={m.imageUrl}
                                            mode="widthFix"
                                            onClick={() =>
                                                Taro.previewImage({
                                                    urls: [m.imageUrl as string]
                                                }).catch(() => {})
                                            }
                                        />
                                    ) : null}
                                    {m.content ? <Text>{m.content}</Text> : null}
                                </View>
                            </View>
                        )}
                        {m.role === 2 && (
                            <View className="guide-row guide-row--assistant">
                                <View className="guide-bubble guide-bubble--assistant">
                                    {m.content ? (
                                        splitGuideSegments(m.content).map((seg, si) =>
                                            seg.type === "text" ? (
                                                <Text key={si}>{seg.text}</Text>
                                            ) : (
                                                <GuideTable key={si} seg={seg} />
                                            ),
                                        )
                                    ) : (
                                        <Text className="guide-thinking">{t("正在为你查找…")}</Text>
                                    )}
                                </View>
                            </View>
                        )}
                        {m.role === 3 && m.cards && (
                            <ScrollView className="guide-cards" scrollX>
                                <View className="guide-cards__inner">
                                    {m.cards.map((c) => (
                                        <GuideProductCard key={c.productId} card={c} />
                                    ))}
                                </View>
                            </ScrollView>
                        )}
                    </View>
                ))}
            </ScrollView>
            <View className="guide-refundbar">
                <Input
                    className="guide-refundbar__input"
                    value={refundOrderId}
                    type="number"
                    placeholder={t("退款代办：输入订单ID")}
                    placeholderStyle="color:#bbb"
                    onInput={(e) => setRefundOrderId(e.detail.value.replace(/[^0-9]/g, ""))}
                    onConfirm={prepareRefund}
                />
                <View
                    className={`guide-refundbar__btn${refundOrderId && !refundBusy ? "" : " guide-refundbar__btn--disabled"}`}
                    onClick={prepareRefund}
                >
                    {t("申请退款")}
                </View>
            </View>
            {refundCard && refundCard.status === "pending" ? (
                <View className="guide-refundcard">
                    <Text className="guide-refundcard__text">{refundCard.text}</Text>
                    {refundCard.refundAmount ? (
                        <Text className="guide-refundcard__amount">
                            {t("预估可退")} <FormatPrice base showText={false} priceData={refundCard.refundAmount} />
                        </Text>
                    ) : null}
                    <View className="guide-refundcard__actions">
                        <View
                            className="guide-refundcard__btn"
                            onClick={() => decideRefund("dismiss")}
                        >
                            {t("再想想")}
                        </View>
                        <View
                            className="guide-refundcard__btn guide-refundcard__btn--primary"
                            onClick={() => decideRefund("confirm")}
                        >
                            {t(refundCard.confirmText || "确认申请")}
                        </View>
                    </View>
                </View>
            ) : null}
            {pendingImage ? (
                <View className="guide-pendingimage">
                    <Image className="guide-pendingimage__img" src={pendingImage} mode="aspectFill" />
                    <Text className="guide-pendingimage__hint">
                        {t("已附图片，可补充说明后发送")}
                    </Text>
                    <View className="guide-pendingimage__remove" onClick={() => setPendingImage("")}>
                        {t("移除")}
                    </View>
                </View>
            ) : null}
            <View className="guide-inputbar">
                <View
                    className={`guide-toolbtn${kefuStatus?.voiceInput ? "" : " guide-toolbtn--disabled"}${recording ? " guide-toolbtn--recording" : ""}`}
                    onClick={toggleRecord}
                >
                    {t(transcribing ? "识别中" : recording ? "结束" : "语音")}
                </View>
                <View
                    className={`guide-toolbtn${kefuStatus?.imageUnderstand ? "" : " guide-toolbtn--disabled"}`}
                    onClick={pickImage}
                >
                    {t("图片")}
                </View>
                <Input
                    className="guide-input"
                    value={input}
                    placeholder={t("想买什么？问我")}
                    placeholderStyle="color:#bbb"
                    confirmType="send"
                    onInput={(e) => setInput(e.detail.value)}
                    onConfirm={() => send()}
                />
                {sending ? (
                    <View className="guide-send guide-send--stop" onClick={stop}>
                        {t("停止")}
                    </View>
                ) : (
                    <View className={`guide-send${input.trim() || pendingImage ? "" : " guide-send--disabled"}`} onClick={() => send()}>
                        {t("发送")}
                    </View>
                )}
            </View>
        </View>
    );
}
