import { Button, Input, InputNumber, Slider, Switch } from "@douyinfe/semi-ui";
import { IconClose, IconPlus, IconRefresh2 } from "@douyinfe/semi-icons";
import { PicSelectBox } from "../../../shared/settingWidgets";
import { ChoiceGroup } from "../../../shared/ChoiceGroup";
import { SettingsTabs } from "../../../shared/SettingsTabs";
import ProductsSourceField from "../../../shared/ProductsSourceField";
import ColorField from "../../../../../components/ColorField";
import AlphaColorInput from "../../../../../components/AlphaColorInput";
import { background, cardColors, colorLabels, defaults, gradientPresets, gradientStops, nextStop, presetGradient } from "../../../../../../../shared/product-a2/feed";
import "./Settings.css";

type Data = Record<string, any>;
export default function Settings({ data, onChange }: { data: Data; onChange: (patch: Data) => void }) {
    const d: Data = { ...defaults, ...data };
    const stops = gradientStops(d);
    const updateStop = (index: number, patch: Data) =>
        onChange({ colorStops: stops.map((s, i) => i === index ? { ...s, ...patch } : s) });
    const toggle = (field: string, label: string) => (
        <div className="a2-row">
            <span>{label}</span>
            <Switch aria-label={label} size="small" checked={!!Number(d[field])} onChange={v => onChange({ [field]: Number(v) })} />
        </div>
    );
    return <div className="a2-inspector">
        <SettingsTabs tabs={["商品内容", "卡片样式", "模块背景", "你可能在找"]}>
            <>
                <section>
                    <h4>商品来源</h4>
                    <ProductsSourceField pagedFeed data={d} onChange={onChange} />
                    <h5>展示顺序</h5>
                    <ChoiceGroup label="商品排序" value={d.sortMode} onChange={v => onChange({ sortMode: v })} options={[
                        { value: "smart", label: "智能推荐" }, { value: "sales", label: "销量优先" }, { value: "source", label: "原始顺序" }
                    ]} />
                    {d.sortMode === "smart" && <p>有货商品优先，再按推荐标记、新品、热度和销量排序。</p>}
                </section>
                <section>
                    <h4>模块标题</h4>
                    <Input value={d.title} placeholder="留空隐藏标题" showClear onChange={title => onChange({ title })} />
                </section>
                <section>
                    {toggle("showCover", "首位图片")}
                    <div className="a2-cover">
                        {Number(d.showCover) === 1 && <PicSelectBox pic={d.cover} onSelect={cover => onChange({ cover })}
                            onReset={() => onChange({ cover: { ...defaults.cover } })} />}
                        <div><div className="a2-position" aria-hidden="true"><i /><i /><i /><i /></div>
                            <p>图片占左上角第一个商品位。隐藏或未上传时，商品自动补位。</p>
                        </div>
                    </div>
                </section>
            </>
            <>
                <section>
                    <h4>双列布局</h4>
                    <div className="a2-layouts">
                        {["等高网格", "瀑布流"].map((label, i) => <button type="button" key={label}
                            aria-pressed={Number(d.waterfall) === i} onClick={() => onChange({ waterfall: i })}>
                            <span className="a2-glyph" aria-hidden="true"><i /><i /><i /><i /></span>{label}
                        </button>)}
                    </div>
                    <h5>商品图比例</h5>
                    <ChoiceGroup label="商品图比例" value={d.portrait} onChange={v => onChange({ portrait: v })}
                        options={[{ value: 0, label: "方图 1:1" }, { value: 1, label: "竖图 3:4" }]} />
                </section>
                <section>
                    <h4>商品信息</h4>
                    {toggle("showBadge", "新品、热销与精选标记")}
                    {toggle("showBrief", "商品简介")}
                    {toggle("showMarketPrice", "划线价")}
                    {toggle("showPromotions", "自动匹配优惠")}
                    {toggle("showSavings", "无活动时显示差价")}
                    <p>商品名最多两行，简介最多一行。多张可用券只显示最高优惠金额。</p>
                </section>
                <section>
                    <h4>卡片配色<Button size="small" theme="borderless" icon={<IconRefresh2 />} onClick={() => onChange({ ...cardColors })}>恢复默认</Button></h4>
                    {(Object.keys(cardColors) as (keyof typeof cardColors)[]).map(field =>
                        <div key={field} className="a2-row"><span>{colorLabels[field]}</span>
                            <ColorField label={colorLabels[field]} value={d[field]} resetValue={cardColors[field]} onChange={value => onChange({ [field]: value })} />
                        </div>)}
                </section>
            </>
            <>
                <section>
                    <h4>背景类型</h4>
                    <ChoiceGroup label="背景类型" value={d.gradient} onChange={gradient => onChange({ gradient })}
                        options={[{ value: 0, label: "纯色" }, { value: 1, label: "多色渐变" }]} />
                    {Number(d.gradient) ? <>
                        <h5>预设方案</h5>
                        <div className="a2-themes">{gradientPresets.map(g => <button type="button" key={g.label}
                            aria-pressed={background(d) === background(presetGradient(g))} onClick={() => onChange(presetGradient(g))}>
                            <span style={{ background: background({ ...g, angle: 110, gradient: 1 }) }} />
                            {g.label.split(" · ")[0]}<small>{g.colorStops.length} 色</small>
                        </button>)}</div>
                    </> : <div className="a2-row">背景色<ColorField label="背景色" value={d.backgroundColor}
                        resetValue={defaults.backgroundColor} onChange={backgroundColor => onChange({ backgroundColor })} /></div>}
                </section>
                {Number(d.gradient) === 1 && <section>
                    <h4>渐变色标<Button size="small" theme="borderless" icon={<IconPlus />} onClick={() => onChange({ colorStops: [...stops, nextStop(stops)] })}>添加色标</Button></h4>
                    <div className="a2-strip" style={{ background: background({ ...d, angle: 90 }) }}>
                        {stops.map((s, i) => <i key={i} style={{ left: s.position + "%", background: s.color }} />)}
                    </div>
                    {stops.map((s, i) => <div className="a2-stop" key={i}>
                        <AlphaColorInput value={s.color} onChange={color => updateStop(i, { color })} />
                        <Slider min={0} max={100} value={s.position} aria-label={`色标 ${i + 1} 位置`} onChange={position => updateStop(i, { position })} />
                        <InputNumber aria-label={`色标 ${i + 1} 百分比`} min={0} max={100} hideButtons suffix="%" value={s.position} onNumberChange={position => updateStop(i, { position })} />
                        <Button theme="borderless" type="tertiary" size="small" aria-label={`删除色标 ${i + 1}`} icon={<IconClose />} disabled={stops.length <= 2}
                            onClick={() => onChange({ colorStops: stops.filter((_, j) => j !== i) })} />
                    </div>)}
                    <h5>渐变方向</h5>
                    <div className="a2-angle"><i style={{ transform: `rotate(${d.angle}deg)` }}>↑</i>
                        <Slider min={0} max={360} value={d.angle} aria-label="渐变方向" onChange={angle => onChange({ angle })} />
                        <InputNumber min={0} max={360} hideButtons suffix="°" value={d.angle} aria-label="渐变角度" onNumberChange={angle => onChange({ angle })} />
                    </div>
                </section>}
            </>
            <section>
                {toggle("showSuggestions", "你可能在找")}
                <p>首页展示前四件商品，点击整张卡片进入独立的双列商品页。少于四件时隐藏入口。</p>
                {!!Number(d.showSuggestions) && <>
                    <div className="a2-row">
                        <span>插入到第几件商品后</span>
                        <InputNumber aria-label="插入到第几件商品后" min={0} precision={0} value={d.suggestionAfter}
                            onNumberChange={suggestionAfter => onChange({ suggestionAfter })} />
                    </div>
                    <p>填 0 放在商品前，超过商品数量时放在末尾。首位图片不计入数量。</p>
                    <h4>推荐商品来源</h4>
                    <ProductsSourceField pagedFeed field="suggestionProducts" data={d} onChange={onChange} />
                </>}
            </section>
        </SettingsTabs>
    </div>;
}
