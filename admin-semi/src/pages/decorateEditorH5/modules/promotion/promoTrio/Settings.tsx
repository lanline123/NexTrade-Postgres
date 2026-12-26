import { SettingsTabs } from "../../../shared/SettingsTabs";
import { ColorField, Pixels } from "../../../shared/InspectorFields";
import { PicLinkField, PicSelectField, RadioRowField, SettingGroup, SettingRow, TextField } from "../../../shared/settingWidgets";
import { defaultAppearance, positions, trioAppearance } from "../../../../../../../shared/promo-trio/model";

type Fields = { data: Record<string, any>; onChange: (patch: Record<string, any>) => void };

function BackgroundSettings({ data, onChange }: Fields) {
    const appearance = trioAppearance(data);
    const fields = { data: appearance, onChange };
    return <>
        <SettingGroup title="模块背景">
            <RadioRowField {...fields} field="backgroundType" label="背景类型"
                options={[{ value: "gradient", label: "渐变色" }, { value: "image", label: "背景图" }]} />
            {appearance.backgroundType === "image" ? <>
                <PicSelectField {...fields} field="backgroundImage" label="上传背景图" />
                <p className="ad-hint">建议尺寸 1200 × 450 像素，图片居中铺满。未选图片时显示渐变色。</p>
            </> : <>
                <ColorField {...fields} field="gradientStart" label="起始颜色" resetValue={defaultAppearance.gradientStart} />
                <ColorField {...fields} field="gradientEnd" label="结束颜色" resetValue={defaultAppearance.gradientEnd} />
                <Pixels {...fields} field="gradientAngle" label="渐变角度" max={360} suffix="°" />
            </>}
        </SettingGroup>
        <SettingGroup title="主活动文字">
            <ColorField {...fields} field="heroTitleColor" label="标题颜色" resetValue={defaultAppearance.heroTitleColor} />
            <ColorField {...fields} field="heroDescColor" label="副标题颜色" resetValue={defaultAppearance.heroDescColor} />
        </SettingGroup>
    </>;
}

export default function Settings({ data, onChange }: Fields) {
    const cards = positions.map(({ key, title, description }) => {
        const card = data[key] ?? {};
        const update = (patch: Record<string, any>) => onChange({ [key]: { ...card, ...patch } });
        return <SettingGroup key={key}>
            <TextField data={card} onChange={update} field="title" label="标题" placeholder={title} />
            <TextField data={card} onChange={update} field="description" label="副标题" placeholder={description} />
            <PicSelectField data={card} onChange={update} field="picture" label="活动图" />
            <SettingRow label="跳转链接" block>
                <PicLinkField value={card.target} onChange={target => update({ target })} />
            </SettingRow>
            <p className="ad-hint">建议使用 {key === "hero" ? "2:1" : "4:3"} 透明背景图。空卡位仅在装修时展示示例，发布后自动隐藏。</p>
        </SettingGroup>;
    });
    return <SettingsTabs tabs={[...positions.map(p => p.label), "背景"]}>
        {[...cards, <BackgroundSettings key="background" data={data} onChange={onChange} />]}
    </SettingsTabs>;
}
