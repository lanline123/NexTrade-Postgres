/**
 * H5 手机画布（唯一渲染方式：iframe 真实渲染）。
 *
 * - 画布窗 .decorate-page-window：390px、margin 50px auto、无圆角长方形、原版轻阴影。
 * - 内容由 IframeCanvas 嵌入真实前台 decoratePreview 渲染，编辑覆盖层、选中边框、
 *   模块操作条、拖拽排序、落点解析全部由 IframeCanvas 承担。
 * - 画布顶部模块 .modules-item-topbar 是原版手机页面头模拟件；点击进入页面设置。
 * - preview=true 时只展示画布内容，隐藏页面设置浮标与编辑覆盖层。
 * - 悬浮「页面设置」仅在非搜索/非商品详情页提供。
 *
 * 兼容渲染画布已彻底移除：不存在渲染模式状态、切换按钮或本地存储开关，
 * 所有编辑会话始终挂载同一个真实渲染 iframe。
 */
import { useMemo } from "react";
import { IconSetting } from "@douyinfe/semi-icons";
import { editorStore, useEditorState } from "../store/editorStore";
import IframeCanvas from "./IframeCanvas";
import { useI18n } from "../../../i18n";

/** 页面背景（与 view/admin editor/Index.vue format() 口径一致） */
function pageBackgroundStyle(pageModule: Record<string, any>, pageType: number): React.CSSProperties {
    const backgroundRepeat: Record<number, string> = { 1: "no-repeat", 2: "repeat", 3: "repeat-y", 4: "repeat-x", 5: "no-repeat" };
    const backgroundSize: Record<number, string> = { 1: "100% auto", 2: "auto 100%", 3: "100% 100%", 4: "100% auto" };
    let pageBg = pageModule?.backgroundColor as string | undefined;
    if (pageType === 6) {
        // 搜索页无页面设置入口：取搜索结果模块的 backgroundColor（与旧编辑器一致）
        const searchMod = editorStore.getState().moduleList.find((m) => m.type === "mobileSearchResult");
        pageBg = (searchMod?.module as { backgroundColor?: string } | undefined)?.backgroundColor || pageBg || "#f5f5f5";
    }
    const style: Record<string, string> = {
        backgroundColor: pageBg ? "background-color:" + pageBg + ";" : "",
        backgroundImage: pageModule?.backgroundImage?.picUrl ? "background-image: url(" + pageModule.backgroundImage.picUrl + ");" : "",
        backgroundRepeat: "background-repeat:" + (backgroundRepeat[pageModule?.backgroundRepeat as number] ?? "") + ";",
        backgroundSize: "background-size:" + (backgroundSize[pageModule?.backgroundSize as number] ?? "") + ";"
    };
    const out: Record<string, string> = {};
    for (const decl of Object.values(style).join("").split(";")) {
        const idx = decl.indexOf(":");
        if (idx === -1) continue;
        const key = decl.slice(0, idx).trim();
        const value = decl.slice(idx + 1).trim();
        if (!key || !value) continue;
        out[key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = value;
    }
    return out as React.CSSProperties;
}

/**
 * 会员中心顶部背景参数校验（解析口径与 H5 pages/member/topBackground.ts 镜像）。
 * 仅用于判断页面头模拟件是否应透明透出顶部背景；真实背景由 iframe 内会员页绘制。
 */
function hasMemberTopBackground(pageModule: Record<string, any>): boolean {
    const tb = pageModule?.topBackground;
    if (!tb || typeof tb !== "object") return false;
    const type = Number(tb.type ?? 0);
    if (type === 1) return typeof tb.color === "string" && !!tb.color.trim();
    if (type === 2) return true;
    if (type === 3) {
        const raw = tb.image;
        const url = typeof raw === "string" ? raw : raw && typeof raw === "object" ? raw.picUrl || "" : "";
        return !!url;
    }
    return false;
}

/** 页面头模拟件（原版 src/modules/src/commonPage/View.vue，经 MobilePageHeaderPreview 包装） */
function PageHeaderPreview({ preview }: { preview?: boolean }) {
    const s = useEditorState();
    // 原版 Index.vue：pageType 6（搜索）/8（商品详情）不渲染页面头
    if (s.pageType === 6 || s.pageType === 8) return null;
    const immersive = s.pageType === 2 && !!s.pageModule.immersive;
    // 会员中心顶部背景启用时标题栏透出顶部背景层（与 H5 会员页口径一致），不再铺标题栏背景色
    const topBgActive = s.pageType === 2 && hasMemberTopBackground(s.pageModule as Record<string, any>);
    const transparent = !immersive && Number((s.pageModule as Record<string, any>).headerStyle) === 2;
    const isActive = s.editMode === "page" && !preview;
    const classes = [
        "modules-item",
        "modules-item-topbar",
        isActive ? "module-item-active" : "",
        immersive ? "modules-item-topbar--immersive" : "",
        transparent ? "modules-item-topbar--transparent" : ""
    ]
        .filter(Boolean)
        .join(" ");
    return (
        <div
            className={classes}
            onClick={() => {
                if (!preview) editorStore.selectPage();
            }}
        >
            <div
                className="module-ad-con module-topbar-warp"
                style={s.pageModule.titleBackgroundColor && !topBgActive ? { backgroundColor: s.pageModule.titleBackgroundColor } : undefined}
            >
                <div className="module-topbar-con">
                    <div className="module-topbar-title-con">
                        <div className="title-item" style={s.pageModule.titleColor ? { color: s.pageModule.titleColor } : undefined}>
                            {s.pageModule.title || "页面标题"}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function Canvas({ preview = false }: { preview?: boolean }) {
    const { t } = useI18n();
    const s = useEditorState();
    const windowStyle = useMemo(() => pageBackgroundStyle(s.pageModule as Record<string, any>, s.pageType), [s.pageModule, s.pageType]);
    const showPageConfig = !preview && s.pageType !== 6 && s.pageType !== 8;

    return (
        <>
            <div className="decorate-page-window" style={windowStyle}>
                <PageHeaderPreview preview={preview} />
                <IframeCanvas preview={preview} bare />
            </div>
            {showPageConfig ? (
                <div className="decorate-page-config-warp">
                    <div className={`page-config-item${s.editMode === "page" ? " current" : ""}`} onClick={() => editorStore.selectPage()}>
                        <span className="page-config-icon">
                            <IconSetting />
                        </span>
                        {t("页面设置")}
                    </div>
                </div>
            ) : null}
        </>
    );
}
