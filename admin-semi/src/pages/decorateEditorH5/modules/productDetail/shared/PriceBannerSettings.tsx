import { SettingsTabs } from "../../../shared/SettingsTabs";
import { Switch } from "@douyinfe/semi-ui";
import { useI18n } from "../../../../../i18n";
import { ColorField, PicLinkField, RangeField, SelectField, SettingGroup, SettingRow, TextField } from "../../../shared/settingWidgets";
import { activityEnabled, activityKinds, bannerStyle, pricePresets, regularKinds, type ActivityKind, type BannerStyle, type PriceBanners } from "../../../../../../../shared/product-detail/priceBanner";
import "./priceBannerSettings.css";

function localInput(time?: number) {
    if (!time || !Number.isFinite(new Date(time).getTime())) return "";
    const date = new Date(time);
    return new Date(time - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

interface Props {
    value?: PriceBanners;
    onChange: (value: PriceBanners) => void;
}

const scenes = ["normal", ...activityKinds] as const;
const tabs = scenes.map(key => key === "normal" ? "普通商品" : pricePresets[key].name);

export default function PriceBannerSettings(props: Props) {
    return <SettingGroup title="价格栏样式">
        <div className="pd-banner-scenes"><SettingsTabs inline label="价格栏样式" tabs={tabs}>
            {scenes.map(scene => <PriceScene key={scene} scene={scene} {...props} />)}
        </SettingsTabs></div>
    </SettingGroup>;
}

function PriceScene({ value = {}, onChange, scene }: Props & { scene: ActivityKind | "normal" }) {
    const { t } = useI18n();
    const standard = scene === "normal";
    const selected = standard ? value.regular ?? "plain" : scene;
    const kind = selected !== "plain" && Object.prototype.hasOwnProperty.call(pricePresets, selected) ? selected : undefined;
    const presale = scene === "fullPresale" || scene === "depositPresale";
    const enabled = standard || activityEnabled(value, scene);
    const style = kind && bannerStyle(kind, value);
    const apply = (patch: Partial<BannerStyle>) => {
        if (kind) onChange({ ...value, styles: { ...value.styles, [kind]: { ...value.styles?.[kind], ...patch } } });
    };
    const fields = style && { data: style, onChange: apply };
    return <>
        {standard ? <div className="pd-banner-options">
            {(["plain", ...regularKinds] as const).map(key => {
                const sample = key !== "plain" ? bannerStyle(key, value) : undefined;
                return <button type="button" key={key} aria-pressed={selected === key} data-preset={key}
                    onClick={() => onChange({ ...value, regular: key })}>
                    <span style={sample ? { background: `linear-gradient(110deg,${sample.start},${sample.end})`, color: sample.color } : undefined}>
                        ¥<b>299</b>{sample && <i style={{ background: sample.button }} />}</span>
                    {t(key === "plain" ? "原有样式" : pricePresets[key].name)}
                </button>;
            })}
        </div> : <>
            <SettingRow label={t("使用活动横幅")}>
                <Switch aria-label={t("使用活动横幅")} checked={enabled} onChange={checked =>
                    onChange({ ...value, enabled: { ...value.enabled, [scene]: checked } })} />
            </SettingRow>
            <p className="pd-banner-hint">{t(presale ? "仅用于对应的预售商品。下图为示例，实际金额和发货安排跟随商品设置。" : "仅对应活动商品生效，价格和时间跟随所选规格。下图为样式示例。")}</p>
            {style && <div className="pd-banner-demo" style={{ background: `linear-gradient(110deg,${style.start},${style.end})`, color: style.color }}>
                <div><span>{style.label}{scene === "group" ? " · " + t("3人团") : ""}</span>
                    <div>¥<strong style={{ fontSize: style.fontSize }}>{scene === "group" ? "259" : "279"}</strong> {style.showOriginal && <s>¥299</s>}</div>
                </div>
                {scene === "depositPresale" && <div className="pd-banner-parts" style={{ background: style.button, color: style.accent }}>
                    <span>{t("定金")}<strong>¥55.80</strong></span>+<span>{t("尾款")}<strong>¥223.20</strong></span>
                </div>}
                {scene === "fullPresale" && <div><b style={{ background: style.button, color: style.accent }}>{t("下单付全款")}</b><div>{t("付全款2天后发货")}</div></div>}
                {!presale && style.showTimer && <div>{t("距结束")}<div>{["08", "35", "16"].map(n => <b key={n} style={{ color: style.accent, background: style.button }}>{n}</b>)}</div></div>}
            </div>}
        </>}
        {kind && style && fields && enabled && <>
            <SettingRow label={t("适用商品")}>
                <select className="pd-banner-select" value={style.limited ? "some" : "all"} onChange={e => apply({ limited: e.target.value === "some" })}>
                    <option value="all">{t(standard ? "全部普通商品" : "全部对应活动商品")}</option>
                    <option value="some">{t("指定商品")}</option>
                </select>
            </SettingRow>
            {style.limited && <TextField {...fields} field="productIds" label={t("商品 ID")} placeholder="多个 ID 用逗号分隔" />}
            {kind === "launch" && <>
                <SettingRow label={t("开售时间")}>
                    <input aria-label={t("开售时间")} className="pd-banner-select" type="datetime-local" value={localInput(style.launchAt)}
                        onChange={e => apply({ launchAt: Date.parse(e.target.value) || 0 })} />
                </SettingRow>
                <p className="pd-banner-hint">{t("按本地时间填写，仅作预告，不改变开售规则。未填写或已到时显示原有价格。")}</p>
            </>}
            {standard && kind !== "launch" && <SelectField {...fields} field="action" label={t("右侧内容")}
                options={[{ value: "label", label: "文字标签" }, { value: "sku", label: "打开商品规格" },
                    { value: "coupon", label: "查看优惠" }, { value: "link", label: "跳转链接" }, { value: "none", label: "不显示" }]} />}
            {style.action !== "none" && <TextField {...fields} field="label" label={t(standard ? "标签文字" : "活动名称")} />}
            {style.action === "link" && <SettingRow label={t("目标链接")}><PicLinkField value={style.target} onChange={target => apply({ target })} /></SettingRow>}
            {style.action === "coupon" && <p className="pd-banner-hint">{t("商品无可展示的优惠时自动隐藏入口。")}</p>}
            <TextField {...fields} field="note" label={t("下方说明")} placeholder="选填，按实际活动填写" />
            {!standard && !presale && <SettingRow label={t("活动倒计时")}><Switch checked={style.showTimer} onChange={showTimer => apply({ showTimer })} /></SettingRow>}
            <SettingRow label={t("显示划线价")}><Switch checked={style.showOriginal} onChange={showOriginal => apply({ showOriginal })} /></SettingRow>
            <RangeField {...fields} field="fontSize" label={t("价格字号")} min={18} max={34} suffix="px" />
            {(["start", "end", "color", "button", "accent"] as const).map((field, i) => <ColorField key={field} {...fields} field={field}
                label={t(["渐变起色", "渐变终色", "价格文字", "标签底色", "标签与说明"][i])} allowEmpty={false} resetValue={bannerStyle(kind)[field]} />)}
            <button type="button" className="pd-banner-reset" onClick={() => onChange({ ...value, styles: { ...value.styles, [kind]: {} } })}>{t("重置当前款式")}</button>
        </>}
    </>;
}
