/**
 * 标准设置面板外壳（2026-11-17 抽取，Step 2）
 *
 * 结构对齐 PC 编辑器现行 .pc-module-settings：灰底面板（.dec-settings-scope）
 * + 白底标题区（标题 17px/650 + 可选说明）+ 可选胶囊页签 + 内容区。
 * 内容区由调用方放入 .dec-settings-body 白卡（或各端过渡期别名类），
 * 字段行/分组标题带等原语样式全部来自 editor-shell.css，勿另写。
 */
import type { ReactNode } from "react";
import { IconGridStroked, IconImageStroked, IconMarginStroked, IconSettingStroked, IconTextStroked } from "@douyinfe/semi-icons";
import { useI18n } from "../../i18n";
import "./editor-shell.css";
import "./inspector.css";

/** 页签 icon 口径（H5 SettingsTabs 与 PC DecSettingsPanel 共用一份，禁止两套）：
 *  标题=文字、图片=图片、边距/扩展=边距、样式/设置/外观=齿轮，其余=网格。 */
export function settingsTabIcon(label: string) {
    if (label.includes("标题")) return IconTextStroked;
    if (label.includes("图片")) return IconImageStroked;
    if (/边距|边框|间距|扩展/.test(label)) return IconMarginStroked;
    return /样式|设置|外观/.test(label) ? IconSettingStroked : IconGridStroked;
}

export interface DecSettingsTab {
    key: string;
    label: ReactNode;
}

export interface DecSettingsPanelProps {
    title: ReactNode;
    desc?: ReactNode;
    tabs?: DecSettingsTab[];
    activeTab?: string;
    onTabChange?: (key: string) => void;
    /** 标题行右侧附加内容（如 PC 公告模块的「全局重置」按钮），可选 */
    extra?: ReactNode;
    className?: string;
    children: ReactNode;
}

export default function DecSettingsPanel({
    title,
    desc,
    tabs,
    activeTab,
    onTabChange,
    extra,
    className,
    children
}: DecSettingsPanelProps) {
    const { t } = useI18n();
    return (
        <div className={`dec-settings-scope dec-settings-panel${className ? ` ${className}` : ""}`}>
            <div
                className="dec-edit-title"
                style={extra ? { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 } : undefined}
            >
                <div>
                    <h3>{title}</h3>
                    {desc ? <div className="dec-edit-desc">{desc}</div> : null}
                </div>
                {extra}
            </div>
            {tabs && tabs.length > 0 ? (
                <div className="ad-tabs settings-tabs-nav" role="tablist" aria-label={typeof title === "string" ? title : undefined}>
                    {tabs.map((tab, index) => (
                        <button
                            type="button"
                            role="tab"
                            key={tab.key}
                            className={`settings-tabs-item${tab.key === activeTab ? " active" : ""}`}
                            aria-selected={tab.key === activeTab}
                            tabIndex={tab.key === activeTab ? 0 : -1}
                            onClick={(e) => {
                                onTabChange?.(tab.key);
                                // 与 H5 SettingsTabs 同口径：切页签回滚右栏顶部
                                e.currentTarget.closest(".dec-shell__props")?.scrollTo({ top: 0 });
                            }}
                            onKeyDown={(e) => {
                                let next = index;
                                if (e.key === "ArrowRight") next = (index + 1) % tabs.length;
                                else if (e.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
                                else if (e.key === "Home") next = 0;
                                else if (e.key === "End") next = tabs.length - 1;
                                else return;
                                e.preventDefault();
                                onTabChange?.(tabs[next].key);
                                window.requestAnimationFrame(() => {
                                    const group = e.currentTarget.parentElement;
                                    (group?.children[next] as HTMLElement | undefined)?.focus();
                                });
                            }}
                        >
                            {typeof tab.label === "string" ? (() => {
                                // 与 H5 同呈现：去掉「设置」后缀（内容设置→内容），
                                // 页签数 <=3 时带 icon，选中蓝字+主题蓝下划线走 inspector.css。
                                const Icon = settingsTabIcon(tab.label);
                                const text = tab.label.replace(/设置$/, "") || tab.label;
                                return <>{tabs.length <= 3 && <Icon />}{t(text)}</>;
                            })() : tab.label}
                        </button>
                    ))}
                </div>
            ) : null}
            {children}
        </div>
    );
}
