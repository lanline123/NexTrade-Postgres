import { useState } from "react";
import { Check, ChevronDown, ImagePlus, CircleSlash, RotateCcw, SlidersHorizontal, Type } from "lucide-react";
import { useI18n } from "../../../../../i18n";
import { Section } from "../../../../../components/decorate/Section";
import { SettingsTabs } from "../../../shared/SettingsTabs";
import { ColorField } from "../../../shared/InspectorFields";
import { imageFormat } from "../../../shared/format";
import { PicLinkField, PicSelectField, SettingRow, TextField } from "../../../shared/settingWidgets";
import { colors, examples, isEmptyPick, newPick } from "../../../../../../../shared/star-picks/model";
import newBadge from "../../../../../../../shared/star-picks/new.png";
import hotBadge from "../../../../../../../shared/star-picks/hot.png";
import "./Settings.css";

type Fields = { data: Record<string, any>; onChange: (patch: Record<string, any>) => void };

// 只保存实际色值，让旧页面、撤销重做和手动调色都能自动匹配预设。
const presets = [
    { name: "冰川晨雾", palette: colors },
    { name: "晴空海岸", palette: { gradientStart: "#edf7ff", gradientEnd: "#c9dfff", accent: "#2456b8" } },
    { name: "薄荷青柠", palette: { gradientStart: "#eefbf5", gradientEnd: "#c6ebdb", accent: "#087357" } },
    { name: "暮光鸢尾", palette: { gradientStart: "#f6f2ff", gradientEnd: "#dfd4fa", accent: "#6942b4" } },
    { name: "玫瑰云霞", palette: { gradientStart: "#fff2f5", gradientEnd: "#fad5df", accent: "#af315a" } },
    { name: "暖杏日落", palette: { gradientStart: "#fff8ea", gradientEnd: "#f9deb9", accent: "#a34b0d" } }
];
const colorFields = [
    ["gradientStart", "渐变起点"], ["gradientEnd", "渐变终点"], ["accent", "卖点颜色"]
] as const;

function PaletteSettings({ data, onChange }: Fields) {
    const { t } = useI18n();
    const current = presets.find(({ palette }) => colorFields.every(([key]) =>
        String(data[key] || colors[key]).toLowerCase() === palette[key]));
    return <Section title="橱窗配色" action={
        <button type="button" className="sp-reset" disabled={current === presets[0]} onClick={() => onChange({ ...colors })}>
            <RotateCcw size={13} />{t("恢复默认")}
        </button>
    }>
        <div className="sp-options" role="group" aria-label={t("配色预设")}>
            {presets.map(preset => {
                const { name, palette } = preset;
                const selected = current === preset;
                return <button type="button" key={name} aria-pressed={selected}
                    onClick={() => !selected && onChange({ ...palette })}>
                    <span className="sp-swatch" aria-hidden="true"
                        style={{ background: `linear-gradient(180deg, ${palette.gradientStart}, ${palette.gradientEnd})` }}>
                        <i style={{ background: palette.accent }} />
                    </span>
                    <span>{t(name)}</span>
                    {selected && <span className="sp-check"><Check size={12} /></span>}
                </button>;
            })}
        </div>
        <details className="sp-custom">
            <summary><SlidersHorizontal size={15} />{t("自定义配色")}
                <span aria-live="polite">{t(current?.name ?? "已自定义")}</span><ChevronDown size={15} />
            </summary>
            {colorFields.map(([field, label]) => <ColorField key={field} data={{ [field]: data[field] || colors[field] }}
                onChange={onChange} field={field} label={label} resetValue={colors[field]} />)}
        </details>
    </Section>;
}

function CardSettings({ data, onChange, featured }: Fields & { featured: boolean }) {
    const { t } = useI18n();
    const start = featured ? 0 : 2;
    const [index, select] = useState(start);
    const labels = featured ? ["左侧主推", "右侧主推"] : ["左侧", "中间", "右侧"];
    const cards = examples.map((_, i) => data.cards?.[i] ?? newPick());
    const positions = cards.slice(start, start + labels.length);
    const card = cards[index];
    const sample = examples[index];
    const update = (patch: Record<string, any>) => onChange({
        cards: cards.map((item, i) => i === index ? { ...item, ...(featured ? { badge } : {}), ...patch } : item)
    });
    const badge = card.badge || (isEmptyPick(card) ? sample.badge : "none");
    const fields = { data: { ...card, badge }, onChange: update };
    const highlight = card.highlight?.trim();
    return <>
        <Section title="商品位置" action={<span className="ad-count">{t("已配置")} {positions.filter(item => !isEmptyPick(item)).length} / {labels.length}</span>}>
            <div className="sp-options sp-positions" role="group" aria-label={t("商品位置")}>
                {positions.map((item, i) => {
                    const src = item.picture?.picThumb || item.picture?.picUrl;
                    const selected = start + i === index;
                    return <button type="button" key={i} aria-pressed={selected} onClick={() => select(start + i)}>
                        {src ? <img alt="" src={imageFormat(src)} /> : isEmptyPick(item) ? <ImagePlus size={19} /> : <Type size={19} />}
                        <span>{t(labels[i])}</span>
                        <small>{item.title?.trim() || t(isEmptyPick(item) ? "待配置" : "已配置")}</small>
                        {selected && <span className="sp-check"><Check size={12} /></span>}
                    </button>;
                })}
            </div>
            <p className="ad-hint">{t("空位仅在编辑时显示示例，发布后自动隐藏。")}</p>
        </Section>
        <Section key={index} title="商品信息">
            <PicSelectField {...fields} field="picture" label="商品图" />
            <p className="ad-hint">{t("建议使用 4:5 透明背景图。")}</p>
            {featured && <SettingRow label="商品徽章" block>
                <div className="sp-options sp-badges" role="group" aria-label={t("商品徽章")}>
                    {([["none", "无", ""], ["new", "新品", newBadge], ["hot", "热销", hotBadge]] as const).map(([value, label, src]) =>
                        <button type="button" key={value} aria-pressed={badge === value} onClick={() => update({ badge: value })}>
                            {src ? <img alt="" width={28} height={28} src={src} /> : <CircleSlash size={22} />}
                            {t(label)}
                        </button>)}
                </div>
            </SettingRow>}
            <TextField {...fields} field="title" label="商品名称" placeholder={sample.title} />
            <TextField {...fields} field="highlight" label="标红文字" placeholder="输入名称中的文字" />
            {highlight && !(card.title?.trim() || (isEmptyPick(card) ? sample.title : "")).includes(highlight) &&
                <p className="ad-hint" role="status">{t("商品名称中没有这段文字，暂时无法标红。")}</p>}
            <TextField {...fields} field="sellingPoint" label="商品卖点" placeholder={sample.sellingPoint} />
            <TextField {...fields} field="offer" label="优惠说明" placeholder={sample.offer} />
            <SettingRow label="跳转链接" block>
                <PicLinkField value={card.target} onChange={target => update({ target })} />
            </SettingRow>
        </Section>
    </>;
}

export default function Settings(props: Fields) {
    const { data, onChange } = props;
    const { t } = useI18n();
    return <SettingsTabs tabs={["栏目设置", "主推商品", "精选商品"]}>
        <>
            <Section title="栏目内容">
                <TextField {...props} field="heading" label="栏目标题" placeholder="人气手机" />
                <SettingRow label="更多链接" block>
                    <PicLinkField value={data.moreLink} onChange={moreLink => onChange({ moreLink })} />
                </SettingRow>
                <p className="ad-hint">{t("设置链接后，发布页才会显示「更多」。")}</p>
            </Section>
            <PaletteSettings {...props} />
        </>
        <CardSettings key="featured" {...props} featured />
        <CardSettings key="selected" {...props} featured={false} />
    </SettingsTabs>;
}
