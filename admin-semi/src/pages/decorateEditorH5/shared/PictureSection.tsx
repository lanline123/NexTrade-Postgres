import { useState } from "react";
import { IconGridStroked, IconList } from "@douyinfe/semi-icons";
import { Section } from "../../../components/decorate/Section";
import { useI18n } from "../../../i18n";
import { AdPictureList, MAX_PICTURES } from "./AdPictureList";
import type { PictureOptions } from "./AdPictureDialog";
import "./PictureSection.css";

export function PictureSection({ title, data, onChange, field = "picList", max: limit = MAX_PICTURES,
    options, addText, initialGrid = true }: {
        title: string;
        data: Record<string, any>;
        onChange: (patch: Record<string, any>) => void;
        field?: string;
        max?: number;
        options?: PictureOptions;
        addText?: string;
        initialGrid?: boolean;
    }) {
    const { t } = useI18n();
    const [grid, setGrid] = useState(initialGrid);
    const items = Array.isArray(data[field]) ? data[field] : [];
    const views = (
        <div className="category-tools">
            <span className="ad-count">{items.length} / {limit}</span>
            <div role="group" aria-label={t("显示方式")}>
                <button type="button" title={t("网格视图")} aria-label={t("网格视图")} aria-pressed={grid}
                    onClick={() => setGrid(true)}><IconGridStroked /></button>
                <button type="button" title={t("列表视图")} aria-label={t("列表视图")} aria-pressed={!grid}
                    onClick={() => setGrid(false)}><IconList /></button>
            </div>
        </div>
    );
    return <Section title={title} action={views}>
        <div className="h5-picture-section">
            {grid && items.length > 0 && <p className="ad-hint">{t("点击卡片编辑，拖动排序")}</p>}
            <AdPictureList items={items} grid={grid} max={limit} addText={addText} options={options}
                onChange={next => onChange({ [field]: next })} />
        </div>
    </Section>;
}
