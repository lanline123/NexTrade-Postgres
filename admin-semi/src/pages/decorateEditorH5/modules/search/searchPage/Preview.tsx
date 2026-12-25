/**
 * 搜索页 预览【我方新增】：按参考图（小米搜索页）静态呈现整页——
 * 橙框搜索框（返回 + 占位热词 / Ai 搜索开关 + 搜索钮）→ 搜索历史（示例词）→
 * 猜你想搜（前 4 词 + 角标，刷新/眼睛图标）→ 横幅（已配图用首图，未配走
 * 示例横幅占位）→ 榜单页签 + 榜单行（演示 10 条：1–3 彩色徽标 + 浅色底，
 * 4–10 灰色徽标；manual 页签已选商品时用快照）→ 底部 AI 钮。
 * 无数据接口，纯静态；配置经 normalizeSearchPageConfig 归一后呈现。
 */
import { useEffect, useState, type CSSProperties } from "react";
import { imageFormat } from "../../../shared/format";
import { normalizeSearchPageConfig } from "../../../../../../../shared/search-page/model";
import { useI18n } from "../../../../../i18n";
import "./Preview.css";

const DEMO_HISTORY = ["手机支架", "空调", "智能电视"];
const DEMO_RANK: Array<{ name: string; badge?: string }> = [
    { name: "无线耳机 Pro 热卖开售", badge: "新品" },
    { name: "新品平板电脑", badge: "新品" },
    { name: "智能手机旗舰版", badge: "新品" },
    { name: "桌面打印机爆款热销", badge: "热" },
    { name: "智能手表", badge: "新品" },
    { name: "智能眼镜 Pro", badge: "新品" },
    { name: "智能手环", badge: "新品" },
    { name: "智能音箱 2 Pro", badge: "新品" },
    { name: "空气净化器 Ultra", badge: "新品" },
    { name: "新品电热毯", badge: "热" }
];

function ChevronLeft() {
    return (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" className="spg-icon">
            <polyline points="15 4.5 7.5 12 15 19.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function ChevronDown() {
    return (
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" className="spg-icon">
            <polyline points="5 9 12 16 19 9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function TrashIcon() {
    return (
        <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" className="spg-icon">
            <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0-1 13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1L6 7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function RefreshIcon() {
    return (
        <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" className="spg-icon">
            <path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v4h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function EyeIcon() {
    return (
        <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" className="spg-icon">
            <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" fill="none" stroke="currentColor" strokeWidth="1.7" />
            <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.7" />
        </svg>
    );
}

/** 角标配色：新品深棕底白字 / 荐绿描边 / 热橙描边 / 自定义灰描边（参考图口径） */
function badgeClass(badge: string): string {
    if (badge === "新品") return "spg-badge spg-badge-new";
    if (badge === "荐") return "spg-badge spg-badge-rec";
    if (badge === "热") return "spg-badge spg-badge-hot";
    return "spg-badge spg-badge-custom";
}

export default function Preview({ data }: { data: Record<string, any> }) {
    const { t } = useI18n();
    const config = normalizeSearchPageConfig(data);
    const accent = config.accentColor || "var(--general, #ff6900)";
    const rootStyle = {
        backgroundColor: config.backgroundColor,
        "--spg-accent": accent
    } as CSSProperties;

    const [slide, setSlide] = useState(0);
    const count = config.banners.length;
    const current = slide < count ? slide : 0;
    const banner = config.banners[current];
    useEffect(() => {
        if (!config.showBanner || !config.bannerAutoplay || count < 2) return;
        const timer = window.setInterval(() => setSlide(i => (i + 1) % count), config.bannerInterval * 1000);
        return () => window.clearInterval(timer);
    }, [count, config.showBanner, config.bannerAutoplay, config.bannerInterval]);
    const activeTab = config.rankTabs[0];
    const manualProducts = activeTab?.source === "manual" ? activeTab.products ?? [] : [];
    const rankRows = (manualProducts.length
        ? manualProducts.map((p) => ({ name: p.productName, badge: p.badge, pic: p.picThumb || p.picUrl || "" }))
        : DEMO_RANK.map((d) => ({ name: d.name, badge: d.badge, pic: "" }))
    ).slice(0, Math.max(config.rankCount, 1));
    // rankCount 超过演示池时补示例行，预览条数与配置一致（默认 10 条）
    while (rankRows.length < config.rankCount) {
        rankRows.push({ name: `${t("示例商品")} ${rankRows.length + 1}`, badge: undefined, pic: "" });
    }

    return (
        <div className="spg-root" style={rootStyle}>
            {/* 搜索框 */}
            <div className="spg-searchbox">
                <div className="spg-searchbox-top">
                    <span className="spg-back"><ChevronLeft /></span>
                    <span className="spg-placeholder">{config.placeholder}</span>
                </div>
                <div className="spg-searchbox-bottom">
                    {config.showAiToggle && <span className="spg-ai-toggle">
                        <span className="spg-ai-mark">Ai</span>
                        <span>{t("搜索")}</span>
                        <span className={`spg-switch${config.aiDefaultOn ? " spg-switch-on" : ""}`}>
                            <span className="spg-switch-dot" />
                        </span>
                    </span>}
                    <span className="spg-search-btn" style={{marginLeft:"auto"}}>{t(config.submitLabel)}</span>
                </div>
            </div>

            {/* 搜索历史（示例词） */}
            {config.showHistory && (
                <div className="spg-section">
                    <div className="spg-section-head">
                        <span className="spg-section-title">{t("搜索历史")}</span>
                        <span className="spg-section-tools"><TrashIcon /></span>
                    </div>
                    <div className="spg-chips">
                        {DEMO_HISTORY.slice(0, config.historyCount).map((word) => (
                            <span key={word} className="spg-chip">{t(word)}</span>
                        ))}
                        <span className="spg-chip spg-chip-round"><ChevronDown /></span>
                    </div>
                </div>
            )}

            {/* 猜你想搜（每批 4 词） */}
            {config.showGuess && config.guessWords.length > 0 && (
                <div className="spg-section">
                    <div className="spg-section-head">
                        <span className="spg-section-title">{t("猜你想搜")}</span>
                        <span className="spg-section-tools">
                            <RefreshIcon />
                            <span className="spg-tools-divider" />
                            <EyeIcon />
                        </span>
                    </div>
                    <div className="spg-chips">
                        {config.guessWords.slice(0, config.guessCount).map((word, i) => (
                            <span key={`${word.text}-${i}`} className="spg-chip">
                                {word.text}
                                {word.badge && <span className={badgeClass(word.badge)}>{word.badge}</span>}
                            </span>
                        ))}
                    </div>
                </div>
            )}

            {/* 横幅 */}
            {config.showBanner && (
                banner ? (
                    <div className="spg-banner" style={{borderRadius: config.bannerRadius / 2}}>
                        <img style={{ aspectRatio: "710 / " + config.bannerHeight }} src={imageFormat(banner.picUrl)} alt={banner.picTitle || ""} />
                        {config.bannerDots && count > 1 && (
                            <span className="spg-banner-dots">
                                {config.banners.map((_, i) => (
                                    <span key={i} className={`spg-banner-dot${i === current ? " spg-banner-dot-on" : ""}`} />
                                ))}
                            </span>
                        )}
                    </div>
                ) : (
                    <div className="spg-banner spg-banner-demo">
                        <span className="spg-banner-demo-tag">{t("新品上新")}</span>
                        <span className="spg-banner-demo-title">{t("示例横幅")}</span>
                        <span className="spg-banner-demo-sub">{t("在设置中添加横幅图片")} &gt;</span>
                    </div>
                )
            )}

            {/* 榜单 */}
            {config.showRank && config.rankTabs.length > 0 && (
                <div className="spg-section spg-rank">
                    <div className="spg-rank-tabs">
                        {config.rankTabs.map((tab, i) => (
                            <span key={`${tab.title}-${i}`} className={`spg-rank-tab${i === 0 ? " spg-rank-tab-on" : ""}`}>
                                {tab.title}
                            </span>
                        ))}
                    </div>
                    <div className="spg-rank-list">
                        {rankRows.map((row, i) => (
                            <div key={i} className={`spg-rank-row${i < 3 ? ` spg-rank-top spg-rank-top-${i + 1}` : ""}`}>
                                <span className={`spg-rank-no${i < 3 ? ` spg-rank-no-${i + 1}` : ""}`}>{i + 1}</span>
                                {row.pic ? (
                                    <img className="spg-rank-pic" src={imageFormat(row.pic)} alt="" />
                                ) : (
                                    <span className="spg-rank-pic spg-rank-pic-demo">{row.name.slice(0, 1)}</span>
                                )}
                                <span className="spg-rank-name">{row.name}</span>
                                {row.badge && <span className={badgeClass(row.badge)}>{row.badge}</span>}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* 底部 AI 钮 */}
            {config.showAiButton && (
                <div className="spg-ai-button-wrap">
                    <span className="spg-ai-button">
                        <span className="spg-ai-button-mark">Ai</span>
                        {t(config.aiLabel)}
                    </span>
                </div>
            )}
        </div>
    );
}
