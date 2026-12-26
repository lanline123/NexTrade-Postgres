import { useState } from "react";
import { IconGridStroked, IconList } from "@douyinfe/semi-icons";
import { Section } from "../../../../../components/decorate/Section";
import { useI18n } from "../../../../../i18n";
import { defaultFrame } from "../../../contract/sharedDefaults";
import { AdPictureList } from "../../../shared/AdPictureList";
import { ColorField, PicSelectField, RadioRowField, RangeField, SegmentedRadio, SettingRow } from "../../../shared/settingWidgets";
import { TemplateOptions } from "../../../shared/templateIcon";
import {
    AnimationSettingsField, ContentStyleSettingsField, ExtensionStyleSettings, ModuleStyleSettingsField,
    PicFillTypeField, SettingsTabs, SubTitleSettingsField
} from "../../../shared/styleEdits";
import "./Settings.css";

export type CategoryProps = { data: Record<string, any>; onChange: (patch: Record<string, any>) => void };
const limit = 30;
const visibility = [{ value: 1, label: "显示" }, { value: 0, label: "不显示" }];

export function CategoryPanel({ variant, ...props }: CategoryProps & { variant: "base" | "A1" | "A2" | "A3" }) {
    const { data, onChange } = props;
    const { t } = useI18n();
    const [grid, setGrid] = useState(true);
    const items = Array.isArray(data.categoryList) ? data.categoryList : [];
    const a2 = variant === "A2";
    const rowNum = data.rowNum ?? (a2 ? "custom" : variant === "base" ? 5 : 4);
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
    return (
        <div className="h5-editor-settings-body category-settings">
            <SettingsTabs tabs={["导航", "样式", "标题", "扩展"]}>
                <Section title="导航内容" action={views}>
                    {grid && items.length > 0 && <p className="ad-hint">{t("点击卡片编辑，拖动排序")}</p>}
                    {!items.length && <p className="ad-hint">{t("添加第一个类目，设置图片、标题和跳转链接")}</p>}
                    <AdPictureList items={items} grid={grid} max={limit} addText="添加类目"
                        options={{ showDesc: variant === "A3" }}
                        onChange={categoryList => onChange({ categoryList })} />
                </Section>
                <>
                    <Section title="导航布局">
                        <TemplateOptions tiles label="列表样式" value={data.listStyleType ?? "list"} onChange={listStyleType => onChange({ listStyleType })} options={[
                            { value: "list", label: "固定", icon: "mode-fixed" },
                            { value: "slide", label: variant === "base" ? "横向滑动" : "单列滑动", icon: "mode-slide" },
                            ...(a2 ? [{ value: "slide2", label: "双排滑动", icon: "mode-slide2" }] : [])
                        ]} />
                        <SettingRow label="每屏数量" block>
                            <SegmentedRadio label="每屏数量" value={rowNum === "custom" ? rowNum : Number(rowNum)}
                                options={[...[2, 3, 4, 5].map(value => ({ value, label: value + "个" })),
                                    a2 ? { value: "custom", label: "自定义" } : { value: 6, label: "6个" }]}
                                onChange={value => onChange({ rowNum: value })} />
                        </SettingRow>
                        {a2 && rowNum === "custom" && <RangeField {...props} field="rowPicPercent" label="单项宽度" max={50} suffix="%" />}
                        <RangeField {...props} field="categoryPadding" label="分类间距" max={30} />
                        {variant === "A1" && <RadioRowField {...props} field="showSplitLine" label="分割线" options={visibility} />}
                    </Section>
                    <Section title="图片样式">
                        {(variant === "A1" || variant === "A3") &&
                            <ColorField {...props} field="imageBackgroundColor" label="图片背景色" resetValue={defaultFrame.backgroundColor} />}
                        <PicFillTypeField {...props} field="picFillType" />
                        <RangeField {...props} field="picPercent" label="图片占比" max={100} suffix="%" />
                        <RangeField {...props} field="radius" label="图片圆角" max={200} />
                        {variant === "A1" && <RadioRowField {...props} field="radiusStyle" label="图片形状"
                            options={[{ value: 1, label: "圆形" }, { value: 2, label: "方形" }]} />}
                        {variant === "A3" && <PicSelectField {...props} field="logoPic" label="图标设置：宽16高16" />}
                    </Section>
                    {a2 && ["slide", "slide2"].includes(data.listStyleType) && (
                        <Section title="底部指示条">
                            <RadioRowField {...props} field="indicatorBar" label="滚动条" options={visibility} />
                            {Number(data.indicatorBar) === 1 && <>
                                <RangeField {...props} field="barWidth" label="指示条宽度" max={100} suffix="%" />
                                <RangeField {...props} field="barHeight" label="指示条高度" max={10} />
                                <RangeField {...props} field="barWidthOn" label="选中指示条宽度" max={60} suffix="%" />
                                <ColorField {...props} field="barColor" label="默认颜色" resetValue="#eeeeee" />
                                <ColorField {...props} field="barColorOn" label="进度颜色" resetValue="#ff6600" />
                            </>}
                        </Section>
                    )}
                    {variant !== "A3" && <AnimationSettingsField {...props} type={variant === "base" ? "categoryA1" : "category_A2"} />}
                </>
                <SubTitleSettingsField {...props} title="分类标题" />
                {a2 ? <>
                    <ModuleStyleSettingsField {...props} />
                    <ContentStyleSettingsField {...props} type="categoryA2" />
                </> : <ExtensionStyleSettings {...props} type="categoryA1" />}
            </SettingsTabs>
        </div>
    );
}

export default function CategoryNavSettings(props: CategoryProps) {
    return <CategoryPanel {...props} variant="base" />;
}
