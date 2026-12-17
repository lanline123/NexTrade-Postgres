/**
 * 内外间距示意图 + 重置间距按钮（inspector 共享座位）：H5 与 PC 编辑器共用。
 * 样式在同目录 inspector.css 的 .ad-diagram/.ad-reset，禁止各端另写示意图。
 */
import { IconRefresh2 } from "@douyinfe/semi-icons";
import { useI18n } from "../../i18n";

export function ResetSpacingButton({ onClick }: { onClick: () => void }) {
    const { t } = useI18n();
    return (
        <button type="button" className="ad-reset" aria-label={t("重置间距")} onClick={onClick}>
            <IconRefresh2 size="small" />{t("重置间距")}
        </button>
    );
}

export function SpacingDiagram({ top, leftRight, bottom, inner, radius }: {
    top: number; leftRight: number; bottom: number; inner: number; radius?: number;
}) {
    const { t } = useI18n();
    return (
        <div className="ad-diagram" aria-hidden="true">
            <span>{top}</span>
            <div><span>{leftRight}</span>
                <div style={{ borderRadius: radius }}>{t("内边距")} {inner} px</div>
            <span>{leftRight}</span></div>
            <span>{bottom}</span>
        </div>
    );
}
