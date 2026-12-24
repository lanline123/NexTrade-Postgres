import { useState } from "react";
import { Button } from "@douyinfe/semi-ui";
import { ColorField, PicSelectField, RadioRowField, RangeField, SettingGroup, TextField } from "../../../shared/settingWidgets";
import ProductsSourceField from "../../../shared/ProductsSourceField";
import { background, cardColors, colorLabels, defaults, gradientPresets, gradientStops, nextStop, presetGradient } from "../../../../../../../shared/product-a2/feed";

type Data = Record<string, any>;
export default function Settings({ data, onChange }: { data: Data; onChange: (patch: Data) => void }) {
    const props = { data: { ...defaults, ...data }, onChange };
    const stops = gradientStops(props.data);
    const [selected, select] = useState(0);
    const active = Math.min(selected, stops.length - 1);
    const stopProps = {
        data: stops[active],
        onChange: (patch: Data) => onChange({ colorStops: stops.map((s, i) => i === active ? { ...s, ...patch } : s) })
    };
    const toggle = (field: string, label: string) => (
        <RadioRowField {...props} field={field} label={label} options={[{ value: 1, label: "开启" }, { value: 0, label: "关闭" }]} />
    );
    return <>
        <SettingGroup title="内容设置">
            <TextField {...props} field="title" label="标题" placeholder="留空隐藏标题" />
            {toggle("showCover", "首位图片")}
            <small>图片占左上角第一个商品位，隐藏后商品自动补位。</small>
            {Number(props.data.showCover) === 1 && <PicSelectField {...props} field="cover" label="上传首图" />}
            <ProductsSourceField {...props} />
            <RadioRowField {...props} field="sortMode" label="商品排序" options={[
                { value: "smart", label: "智能推荐" }, { value: "sales", label: "销量优先" }, { value: "source", label: "原始顺序" }
            ]} />
            {props.data.sortMode === "smart" && <small>在本次选取的商品中，优先展示有货商品，综合推荐、热销、新品标记与销量排序。</small>}
        </SettingGroup>
        <SettingGroup title="双列卡片">
            {toggle("waterfall", "瀑布流")}
            <RadioRowField {...props} field="portrait" label="商品图比例" options={[
                { value: 0, label: "方图 1:1" }, { value: 1, label: "竖图 3:4" }
            ]} />
            {toggle("showBadge", "商品标签")}
            {toggle("showBrief", "商品简介")}
            {toggle("showPromotions", "自动匹配优惠")}
            {toggle("showSavings", "无活动时显示差价")}
            <small>优先展示公开优惠券、限赠和折扣活动。领券资格与最终优惠以结算为准。</small>
            {toggle("showMarketPrice", "划线价")}
        </SettingGroup>
        <SettingGroup title="卡片配色">
            {(Object.keys(cardColors) as (keyof typeof cardColors)[]).map(field => (
                <ColorField key={field} {...props} field={field} label={colorLabels[field]} allowEmpty={false} resetValue={cardColors[field]} />
            ))}
            <Button size="small" onClick={() => onChange({ ...cardColors })}>恢复默认配色</Button>
        </SettingGroup>
        <SettingGroup title="模块背景">
            {toggle("gradient", "渐变背景")}
            {Number(props.data.gradient) ? <>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                    {gradientPresets.map(preset => (
                        <Button key={preset.label} size="small" onClick={() => {
                            onChange(presetGradient(preset));
                            select(0);
                        }}>
                            <span style={{ display: "inline-block", width: 28, height: 14, marginRight: 5, borderRadius: 4,
                                border: "1px solid var(--semi-color-border)", background: background({ ...preset, gradient: 1, angle: 90 }) }} />
                            {preset.label}
                        </Button>
                    ))}
                </div>
                <div style={{ height: 28, borderRadius: 6, border: "1px solid var(--semi-color-border)", background: background({ ...props.data, angle: 90 }) }} />
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "10px 0" }}>
                    {stops.map((s, i) => (
                        <Button key={i} size="small" theme={i === active ? "solid" : "light"} onClick={() => select(i)}
                            aria-label={`色标 ${i + 1}`} aria-pressed={i === active}>
                            <span style={{ display: "inline-block", background: s.color, width: 12, height: 12, borderRadius: 6, border: "1px solid #aaa", marginRight: 4 }} />
                            {s.position}%
                        </Button>
                    ))}
                </div>
                <ColorField {...stopProps} field="color" label="色标颜色" allowEmpty={false} resetValue="#ffffff" />
                <RangeField {...stopProps} field="position" label="色标位置" min={0} max={100} suffix="%" />
                <div style={{ display: "flex", gap: 8 }}>
                    <Button size="small" onClick={() => {
                        onChange({ colorStops: [...stops, nextStop(stops)] });
                        select(stops.length);
                    }}>添加色标</Button>
                    <Button size="small" type="danger" disabled={stops.length <= 2} onClick={() => {
                        onChange({ colorStops: stops.filter((_, i) => i !== active) });
                        select(Math.max(0, active - 1));
                    }}>删除当前色标</Button>
                </div>
                <RangeField {...props} field="angle" label="渐变角度" min={0} max={360} suffix="°" />
            </> : <ColorField {...props} field="backgroundColor" label="背景色" resetValue={defaults.backgroundColor} />}
        </SettingGroup>
    </>;
}
