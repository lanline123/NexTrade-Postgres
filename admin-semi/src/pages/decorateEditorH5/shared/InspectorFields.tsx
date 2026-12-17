import { ChoiceGroup } from "./ChoiceGroup";
import { type ReactNode } from "react";
import { InputNumber, Slider, Switch } from "@douyinfe/semi-ui";
import { IconRefresh2 } from "@douyinfe/semi-icons";
import { useI18n } from "../../../i18n";
import { defaultFrame, defaultTitle } from "../contract/sharedDefaults";
import {
    RadioRowField, PicLinkField, PicSelectField,
    SettingRow, TextField
} from "./settingWidgets";
import { TemplatePictogram } from "./templateIcon";
import AlphaColorInput from "../../../components/AlphaColorInput";

type Data = Record<string, any>;
type Props = { data: Data; onChange: (patch: Data) => void };

export function Section({ title, action, children }: { title: string; action?: ReactNode; children?: ReactNode }) {
    const { t } = useI18n();
    return (
        <section className="ad-section">
            <header><h4>{t(title)}</h4>{action}</header>
            {children}
        </section>
    );
}

export function Choices({ data, onChange, field, label, options, icons }: Props & {
    field: string; label: string; options: string[]; icons?: string[];
}) {
    return (
        <SettingRow label={label}>
            <ChoiceGroup label={label} value={data[field] ?? 1} compact={!!icons}
                options={options.map((name, i) => ({ label: name, value: i + 1 }))}
                render={icons ? option => <TemplatePictogram icon={icons[option.value - 1]} /> : undefined}
                onChange={value => onChange({ [field]: value })} />
        </SettingRow>
    );
}

export function ColorField({ data, onChange, field, label, resetValue = "", allowEmpty = true }: Props & {
    field: string; label: string; resetValue?: string; allowEmpty?: boolean;
}) {
    const { t } = useI18n();
    const value = String(data[field] ?? "");
    return (
        <SettingRow label={label}>
            <div className="ad-color">
                <AlphaColorInput value={value} onChange={color => onChange({ [field]: color })} />
                <span>{value || t("默认")}</span>
                {allowEmpty && <button type="button" className="ad-reset" disabled={value === resetValue}
                    aria-label={t("重置") + t(label)} title={t("重置")} onClick={() => onChange({ [field]: resetValue })}>
                    <IconRefresh2 size="small" />
                </button>}
            </div>
        </SettingRow>
    );
}

export function Pixels({ data, onChange, field, label, min = 0, max = 30, step = 1, suffix = "px" }: Props & { field: string; label: string; min?: number; max?: number; step?: number; suffix?: string }) {
    const { t } = useI18n();
    const value = Math.max(min, Math.min(max, Number(data[field]) || 0));
    const change = (next: number) => onChange({ [field]: next });
    return (
        <SettingRow label={label}>
            <div className="ad-pixels">
                <Slider min={min} max={max} step={step} value={value} aria-label={t(label)}
                    onChange={next => { if (typeof next === "number") change(next); }} />
                <InputNumber min={min} max={max} step={step} hideButtons value={value} suffix={suffix}
                    aria-label={t(label)} onNumberChange={change} />
            </div>
        </SettingRow>
    );
}

export function TitleSettingsField({ data, onChange, field = "title", titleType, enableAlignWeight, label }: Props & {
    field?: string; titleType?: string; enableAlignWeight?: boolean; label?: string;
}) {
    const { t } = useI18n();
    const standalone = titleType === "title";
    const title = { ...defaultTitle, ...data[field] };
    const update = (patch: Data) => onChange({ [field]: { ...data[field], ...patch } });
    const props = { data: title, onChange: update };
    const enabled = standalone || Number(title.showTitle) === 1;
    const more = Number(title.showMore) === 1;
    const link = Array.isArray(title.moreLink) ? title.moreLink[0] : title.moreLink;
    return (
        <>
            <Section title={label || (standalone ? "标题内容" : "显示标题栏")} action={!standalone &&
                <Switch aria-label={t("显示标题栏")} checked={enabled} onChange={v => update({ showTitle: Number(v) })} />
            }>
                {enabled ? <>
                    <TextField {...props} field="titleText" label="标题" placeholder="请输入标题" />
                    <TextField {...props} field="descText" label="描述" placeholder="选填" />
                    {!standalone && <PicSelectField {...props} field="titleBackgroundPic" label="标题图片" />}
                </> : <p className="ad-hint">{t("开启后可设置标题、描述和更多链接。")}</p>}
            </Section>
            {enabled && <>
                <Section title="标题样式">
                    <Choices {...props} field="titleStyle" label="标题风格" options={titleType === "product" ? ["常规", "强调描述", "风格三"] : ["常规", "强调描述"]} />
                    {(standalone || enableAlignWeight) && <>
                        <Choices {...props} field="titleAlign" label="标题位置" options={["居左", "居中"]} />
                        <RadioRowField {...props} field="titleWeight" label="标题粗细" options={[
                            { value: "normal", label: "常规" }, { value: "500", label: "中粗" }, { value: "bold", label: "加粗" }
                        ]} />
                    </>}
                    <ColorField {...props} field="titleColor" label="标题颜色" resetValue={defaultTitle.titleColor} />
                    <ColorField {...props} field="descColor" label="描述颜色" resetValue={defaultTitle.descColor} />
                    {!standalone && <>
                        <ColorField {...props} field="titleBackground" label="背景颜色" resetValue={defaultTitle.titleBackground} />
                        <ColorField {...props} field="titleBackground2" label="渐变终点" />
                    </>}
                    <Pixels {...props} field="titleRadius" label="标题圆角" />
                </Section>
                <Section title="更多链接" action={
                    <Switch aria-label={t("更多链接")} checked={more} onChange={v => update({ showMore: Number(v) })} />
                }>
                    {more && <>
                        <SettingRow label="跳转链接">
                            <PicLinkField value={link} onChange={v => update({ moreLink: v })} />
                        </SettingRow>
                        <ColorField {...props} field="moreColor" label="文字颜色" resetValue={defaultTitle.moreColor} />
                    </>}
                </Section>
            </>}
        </>
    );
}

export function FrameSettingsField({
    data, onChange, field = "frame", frameType, hideBg, hidePadding, hideBoxRadius, hideBoxPadding,
    splitInnerPadding, variant, radiusMax = 30, backgroundReset = defaultFrame.backgroundColor
}: Props & {
    field?: string; frameType?: string; hideBg?: boolean; hidePadding?: boolean; hideBoxRadius?: boolean;
    hideBoxPadding?: boolean; radiusMax?: number; backgroundReset?: string; splitInnerPadding?: boolean; variant?: "notice" | "searchBar";
    label?: string; hideHead?: boolean;
}) {
    const { t } = useI18n();
    const frame = { ...defaultFrame, ...(field ? data[field] : data) };
    const update = (patch: Data) => onChange(field ? { [field]: { ...data[field], ...patch } } : patch);
    const props = { data: frame, onChange: update };
    const outer = !hideBoxPadding;
    const inner = !hidePadding && !variant && frameType !== "line";
    const radius = !hideBoxRadius && !variant && frameType !== "line";
    const spacing = {
        ...(outer && { boxPadding: defaultFrame.boxPadding, boxPaddingTop: defaultFrame.boxPaddingTop, boxPaddingBottom: defaultFrame.boxPaddingBottom }),
        ...(inner && (splitInnerPadding ? { innerPaddingLeftRight: 0, innerPaddingTopBottom: 0 } : { innerPadding: defaultFrame.innerPadding })),
        ...(frameType === "titleAd" && { leftAndRightPadding: 0 })
    };
    return (
        <>
            {variant && <Section title="组件样式">
                <ColorField {...props} field="textColor" label="文字颜色" />
                <ColorField {...props} field="itemBackgroundColor" label="组件背景" />
                <Pixels {...props} field="itemRadius" label="组件圆角" max={50} />
                <Pixels {...props} field="itemHeight" label="组件高度" max={50} />
            </Section>}
            {(!hideBg || radius) && <Section title="模块外观">
                {!hideBg && <ColorField {...props} field="backgroundColor" label="背景颜色" resetValue={backgroundReset} />}
                {radius && <Pixels {...props} field="boxRadius" label="模块圆角" max={radiusMax} />}
            </Section>}
            {(inner || outer) && <Section title="内外间距" action={
                <button type="button" className="ad-reset" aria-label={t("重置间距")} onClick={() => update(spacing)}>
                    <IconRefresh2 size="small" />{t("重置间距")}
                </button>
            }>
                {inner && outer && !splitInnerPadding && <div className="ad-diagram" aria-hidden="true">
                    <span>{frame.boxPaddingTop}</span>
                    <div><span>{frame.boxPadding}</span>
                        <div style={{ borderRadius: frame.boxRadius }}>{t("内边距")} {frame.innerPadding} px</div>
                    <span>{frame.boxPadding}</span></div>
                    <span>{frame.boxPaddingBottom}</span>
                </div>}
                {inner && (splitInnerPadding ? <>
                    <Pixels {...props} field="innerPaddingLeftRight" label="左右内边距" />
                    <Pixels {...props} field="innerPaddingTopBottom" label="上下内边距" />
                </> : <Pixels {...props} field="innerPadding" label="内边距" />)}
                {frameType === "titleAd" && <Pixels {...props} field="leftAndRightPadding" label="左右内边距" />}
                {outer && <>
                <Pixels {...props} field="boxPadding" label="左右外边距" />
                <Pixels {...props} field="boxPaddingTop" label="上外边距" />
                <Pixels {...props} field="boxPaddingBottom" label="下外边距" />
                </>}
            </Section>}
        </>
    );
}
