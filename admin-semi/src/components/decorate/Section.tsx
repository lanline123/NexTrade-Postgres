/**
 * 设置面板分组卡（inspector 共享座位）：H5 与 PC 编辑器共用。
 * 样式在同目录 inspector.css 的 .ad-section，禁止各端另写分组卡。
 */
import type { ReactNode } from "react";
import { useI18n } from "../../i18n";

export function Section({ title, action, children }: { title: string; action?: ReactNode; children?: ReactNode }) {
    const { t } = useI18n();
    return (
        <section className="ad-section">
            <header><h4>{t(title)}</h4>{action}</header>
            {children}
        </section>
    );
}
