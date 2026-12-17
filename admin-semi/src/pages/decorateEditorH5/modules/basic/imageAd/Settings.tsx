import { useId, useState, type ReactNode } from "react";
import { Switch } from "@douyinfe/semi-ui";
import { IconImageStroked, IconTextStroked, IconMarginStroked, IconRefresh2 } from "@douyinfe/semi-icons";
import { useI18n } from "../../../../../i18n";
import { defaultFrame, defaultTitle } from "../../../contract/sharedDefaults";
import {
    NumberField, PicLinkField, PicListEditorField, PicSelectField,
    SettingRow, SwitchField, TextField
} from "../../../shared/settingWidgets";
import { TemplatePictogram } from "../../../shared/templateIcon";
import AlphaColorInput from "../../../../../components/AlphaColorInput";
import "./Settings.css";

type Data = Record<string, any>;
type Props = { data: Data; onChange: (patch: Data) => void };

const tabs = [
    { label: "图片", icon: IconImageStroked },
    { label: "标题", icon: IconTextStroked },
    { label: "边框与间距", icon: IconMarginStroked }
];

const layouts = [
    { id: 1, name: "单列", icon: "up2end", hint: "建议宽度 750 px，高度自适应" },
    { id: 5, name: "双列", icon: "cuberow" },
    { id: 6, name: "三列", icon: "cuberow2" },
    { id: 7, name: "四列", icon: "cuberow1" },
    { id: 2, name: "轮播海报", icon: "carousel", hint: "手机端建议 750 × 350 px，图片高度保持一致。PC 端建议宽度至少 1500 px。" },
    { id: 3, name: "横滑大图", icon: "big-slide", hint: "单图占屏宽 80%，建议宽度 600 px，高度统一" },
    { id: 4, name: "横滑小图", icon: "small-slide", hint: "单图占屏宽 40%，建议宽度 300 px，高度统一" }
];

function Section({ title, action, children }: { title: string; action?: ReactNode; children?: ReactNode }) {
    const { t } = useI18n();
    return (
        <section className="ad-section">
            <header><h4>{t(title)}</h4>{action}</header>
            {children}
        </section>
    );
}

function Choices({ data, onChange, field, label, options, icons }: Props & {
    field: string; label: string; options: string[]; icons?: string[];
}) {
    const { t } = useI18n();
    return (
        <SettingRow label={label}>
            <div className="ad-choices" role="group" aria-label={t(label)}>
                {options.map((name, i) => (
                    <button key={name} type="button" aria-label={t(name)} title={t(name)}
                        aria-pressed={Number(data[field] ?? 1) === i + 1}
                        onClick={() => onChange({ [field]: i + 1 })}>
                        {icons ? <TemplatePictogram icon={icons[i]} /> : t(name)}
                    </button>
                ))}
            </div>
        </SettingRow>
    );
}

function ColorField({ data, onChange, field, label, resetValue = "" }: Props & {
    field: string; label: string; resetValue?: string;
}) {
    const { t } = useI18n();
    const value = String(data[field] ?? "");
    return (
        <SettingRow label={label}>
            <div className="ad-color">
                <AlphaColorInput value={value} onChange={color => onChange({ [field]: color })} />
                <span>{value || t("默认")}</span>
                <button type="button" className="ad-reset" disabled={value === resetValue}
                    aria-label={t("重置") + t(label)} title={t("重置")} onClick={() => onChange({ [field]: resetValue })}>
                    <IconRefresh2 size="small" />
                </button>
            </div>
        </SettingRow>
    );
}

function Pixels(props: Props & { field: string; label: string }) {
    return <NumberField {...props} max={30} suffix="px" />;
}

function Pictures({ data, onChange }: Props) {
    const { t } = useI18n();
    const layout = layouts.find(item => item.id === Number(data.picType)) ?? layouts[0];
    const props = { data, onChange };
    return (
        <>
            <Section title="图片排版">
                <div className="ad-layouts" role="group" aria-label={t("图片排版")}>
                    {layouts.map(item => (
                        <button type="button" key={item.id} aria-label={t(item.name)} aria-pressed={layout.id === item.id}
                            onClick={() => onChange({ picType: item.id })}>
                            <TemplatePictogram icon={item.icon} />
                            {t(item.name)}
                        </button>
                    ))}
                </div>
                {layout.hint && <p className="ad-hint">{t(layout.hint)}</p>}
            </Section>
            {layout.id === 2 && (
                <Section title="轮播设置">
                    <Choices {...props} field="swiperPreView" label="每屏图片" options={["1 张", "2 张", "3 张"]} />
                    <Choices {...props} field="picPageType" label="指示器" options={["样式一", "样式二", "样式三"]}
                        icons={["indicator-1", "indicator-2", "indicator-3"]} />
                    <ColorField {...props} field="swiperPageColor" label="指示器颜色" />
                </Section>
            )}
            <Section title="广告图片" action={<span className="ad-count">{data.picList?.length ?? 0} / 20</span>}>
                <PicListEditorField {...props} field="picList" label="广告图片" max={20} />
                {!!data.picList?.length && <p className="ad-hint">{t("点击图片编辑内容和链接，拖动可调整顺序")}</p>}
            </Section>
            <Section title="图片样式">
                <Pixels {...props} field="imgPadding" label="图片边距" />
                <Choices {...props} field="picRadioStyle" label="图片边角" options={["直角", "圆角"]} />
                <SwitchField {...props} field="isFluxWidth" label="PC 端通宽排版" />
            </Section>
        </>
    );
}

function Title({ data, onChange }: Props) {
    const { t } = useI18n();
    const title = { ...defaultTitle, ...data.title };
    const update = (patch: Data) => onChange({ title: { ...data.title, ...patch } });
    const props = { data: title, onChange: update };
    const enabled = Number(title.showTitle) === 1;
    const more = Number(title.showMore) === 1;
    const link = Array.isArray(title.moreLink) ? undefined : title.moreLink;
    return (
        <>
            <Section title="显示标题栏" action={
                <Switch aria-label={t("显示标题栏")} checked={enabled} onChange={v => update({ showTitle: Number(v) })} />
            }>
                {enabled ? <>
                    <TextField {...props} field="titleText" label="标题" placeholder="请输入标题" />
                    <TextField {...props} field="descText" label="描述" placeholder="选填" />
                    <PicSelectField {...props} field="titleBackgroundPic" label="标题图片" />
                </> : <p className="ad-hint">{t("开启后可在图片上方添加标题、描述和更多链接。")}</p>}
            </Section>
            {enabled && <>
                <Section title="标题样式">
                    <Choices {...props} field="titleStyle" label="标题风格" options={["常规", "强调描述"]} />
                    <ColorField {...props} field="titleColor" label="标题颜色" resetValue={defaultTitle.titleColor} />
                    <ColorField {...props} field="descColor" label="描述颜色" resetValue={defaultTitle.descColor} />
                    <ColorField {...props} field="titleBackground" label="背景颜色" resetValue={defaultTitle.titleBackground} />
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

function Frame({ data, onChange }: Props) {
    const { t } = useI18n();
    const frame = { ...defaultFrame, ...data.frame };
    const update = (patch: Data) => onChange({ frame: { ...data.frame, ...patch } });
    const props = { data: frame, onChange: update };
    const spacing = { boxPadding: defaultFrame.boxPadding, boxPaddingTop: defaultFrame.boxPaddingTop,
        boxPaddingBottom: defaultFrame.boxPaddingBottom, innerPadding: defaultFrame.innerPadding };
    return (
        <>
            <Section title="模块外观">
                <ColorField {...props} field="backgroundColor" label="背景颜色" resetValue={defaultFrame.backgroundColor} />
                <Pixels {...props} field="boxRadius" label="模块圆角" />
            </Section>
            <Section title="内外间距" action={
                <button type="button" className="ad-reset" aria-label={t("重置间距")} onClick={() => update(spacing)}>
                    <IconRefresh2 size="small" />{t("重置间距")}
                </button>
            }>
                <div className="ad-diagram" aria-hidden="true">
                    <span>{frame.boxPaddingTop}</span>
                    <div><span>{frame.boxPadding}</span>
                        <div style={{ borderRadius: frame.boxRadius }}>{t("内边距")} {frame.innerPadding} px</div>
                    <span>{frame.boxPadding}</span></div>
                    <span>{frame.boxPaddingBottom}</span>
                </div>
                <Pixels {...props} field="innerPadding" label="内边距" />
                <Pixels {...props} field="boxPadding" label="左右外边距" />
                <Pixels {...props} field="boxPaddingTop" label="上外边距" />
                <Pixels {...props} field="boxPaddingBottom" label="下外边距" />
            </Section>
        </>
    );
}

export default function ImageAdSettings(props: Props & { moduleIndex: number }) {
    return <Inspector key={props.moduleIndex} {...props} />;
}

function Inspector({ data, onChange }: Props) {
    const { t } = useI18n();
    const [active, setActive] = useState(0);
    const id = useId();
    const Panel = [Pictures, Title, Frame][active];
    function select(index: number, button: HTMLButtonElement) {
        setActive(index);
        button.closest(".dec-shell__props")?.scrollTo({ top: 0 });
        button.focus({ preventScroll: true });
    }
    return (
        <div className="ad-inspector">
            <div className="ad-tabs" role="tablist" aria-label={t("图片广告设置")}>
                {tabs.map(({ label, icon: Icon }, i) => (
                    <button type="button" role="tab" aria-label={t(label)} key={label} id={id + i} aria-controls={id}
                        aria-selected={active === i} tabIndex={active === i ? 0 : -1}
                        onClick={e => select(i, e.currentTarget)}
                        onKeyDown={e => {
                            const keys: Record<string, number> = {
                                ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length,
                                Home: 0, End: tabs.length - 1
                            };
                            if (!Number.isInteger(keys[e.key])) return;
                            e.preventDefault();
                            const next = keys[e.key];
                            select(next, e.currentTarget.parentElement!.children[next] as HTMLButtonElement);
                        }}>
                        <Icon />{t(label)}
                    </button>
                ))}
            </div>
            <div className="ad-content" role="tabpanel" id={id} aria-labelledby={id + active}>
                <Panel data={data} onChange={onChange} />
            </div>
        </div>
    );
}
