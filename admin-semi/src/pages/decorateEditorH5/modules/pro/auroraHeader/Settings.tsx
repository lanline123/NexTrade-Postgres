import { useState } from "react";
import { Button, Input, Popconfirm, Slider, Switch, TextArea } from "@douyinfe/semi-ui";
import { IconGallery, IconPlus } from "@douyinfe/semi-icons";
import ColorField from "../../../../../components/ColorField";
import GalleryPickerModal from "../../../../../components/GalleryPickerModal";
import { SettingsTabs } from "../../../shared/SettingsTabs";
import { ChoiceGroup } from "../../../shared/ChoiceGroup";
import { PicLinkField } from "../../../shared/settingWidgets";
import { imageFormat } from "../../../shared/format";
import { defaults, labels, middle, normalize, selectedIndex, newSlide, newWord, type Header } from "../../../../../../../shared/aurora-header/model";
import "./Settings.css";

type Data = Record<string, any>;
type Patch = (patch: Data) => void;
const initial = defaults();

function Media({ label, value, change, wide }: { label: string; value: string; change: (url: string) => void; wide?: boolean }) {
    const [open, setOpen] = useState(false);
    return <div className={wide ? "ah-media ah-wide" : "ah-media"}>
        <button type="button" aria-label={label} onClick={() => setOpen(true)}>
            {value ? <img alt={label} src={imageFormat(value)} /> : <IconGallery />}
        </button>
        <div><strong>{label}</strong><div>
            <Button size="small" theme="borderless" onClick={() => setOpen(true)}>{value ? "替换" : "选择素材"}</Button>
            {value && <Button type="tertiary" theme="borderless" size="small" onClick={() => change("")}>移除</Button>}
        </div></div>
        {open && <GalleryPickerModal visible multiple={false} limit={1} onCancel={() => setOpen(false)}
            onConfirm={urls => { if (urls[0]) change(urls[0]); setOpen(false); }} />}
    </div>;
}

function fields(d: Data, patch: Patch) {
    const write = (key: string) => (v: unknown) => patch({ [key]: v });
    return {
        toggle: (key: string, label: string) => <div className="ah-row">{label}
            <Switch size="small" aria-label={label} checked={!!d[key]} onChange={write(key)} /></div>,
        range: (key: string, label: string, min: number, max: number, suffix = "px") =>
            <div className="ah-range"><span>{label}</span><Slider min={min} max={max} step={1} value={d[key]} onChange={write(key)} />
                <span>{d[key]} {suffix}</span></div>,
        color: (key: string, label: string, reset = "") => <div className="ah-row">{label}
            <ColorField label={label} value={d[key]} resetValue={reset} onChange={write(key)} /></div>,
        media: (key: string, label: string, wide = false) => <Media label={label} value={d[key]} wide={wide} change={write(key)} />,
        text: (key: string, label: string, placeholder = "") => <><h5>{label}</h5>
            <Input aria-label={label} value={d[key]} placeholder={placeholder} showClear onChange={write(key)} /></>,
        link: (key: string, label: string) => <><h5>{label}</h5><PicLinkField value={d[key]} onChange={write(key)} /></>,
        tone: (key: string) => <ChoiceGroup label="导航前景色" value={d[key] ? 1 : 0}
            options={[{ value: 0, label: "黑字 · 浅底" }, { value: 1, label: "白字 · 深底" }]}
            onChange={v => write(key)(v === 1)} />
    };
}

function Navigation({ config, onChange }: { config: Header; onChange: Patch }) {
    const [index, setIndex] = useState(1);
    const [active, setActive] = useState(false);
    const item = config.entries[index];
    const center = middle.includes(index);
    const patch = (change: Data) => {
        const entries = config.entries.map((e, i) => i === index ? { ...e, ...change } : e);
        const selected = selectedIndex({ ...config, entries }, config.selected);
        onChange({ entries, selected: selected < 0 ? 1 : selected });
    };
    const f = fields(item, patch);
    const mode = active ? item.activeType : item.type;
    const showImage = mode === "image" || (mode === "inherit" && item.type === "image");
    const options = [{ value: "text", label: "文字" }, { value: "image", label: "图片 / GIF" }];
    if (active) options.unshift({ value: "inherit", label: "沿用默认" });
    if (index === 5) options.push({ value: "message", label: "消息图标" });
    return <>
        <section>
            <h4>顶部入口</h4>
            <div className="ah-picker">{labels.map((label, i) =>
                <button type="button" key={label} aria-pressed={i === index} onClick={() => { setIndex(i); setActive(false); }}>
                    <span>{label}</span><strong>{!config.entries[i].enabled ? "已关闭" :
                        config.entries[i].type === "image" && config.entries[i].image
                            ? <img src={imageFormat(config.entries[i].image)} alt="" /> : config.entries[i].text || "未设置"}</strong>
                </button>)}</div>
            {f.toggle("enabled", "显示" + labels[index])}
            {center && item.enabled && <div className="ah-row">初始选中
                <Button size="small" disabled={selectedIndex(config, config.selected) === index}
                    onClick={() => onChange({ selected: index })}>{selectedIndex(config, config.selected) === index ? "已默认选中" : "设为默认"}</Button>
            </div>}
        </section>
        {item.enabled && <section key={index}>
            {center ? <ChoiceGroup label="编辑状态" value={Number(active)} options={[
                { value: 0, label: "默认状态" }, { value: 1, label: "选中状态" }
            ]} onChange={v => setActive(!!v)} /> : <h4>{labels[index]}</h4>}
            <h5>展示方式</h5>
            <ChoiceGroup compact render={option => option.label} label="展示方式" value={mode} options={options}
                onChange={v => patch({ [active ? "activeType" : "type"]: v })} />
            {mode === "image" && <>
                {f.media(active ? "activeImage" : "image", active ? "选中图片" : "入口图片")}
                {f.media(active ? "activeDarkImage" : "darkImage", "深底替换图（可选）")}
                <p>支持 PNG、GIF、SVG、JPG 和 WebP。未传深底图时沿用原图。</p>
            </>}
            {showImage ? <>
                {f.range("width", "图片宽度", 12, 66)}
                {f.range("height", "图片高度", 12, 40)}
            </> : <>
                {mode === "text" && (index === 0 ? <><h5>入口文字</h5>
                    <TextArea rows={2} value={item.text} placeholder="支持两行文字" onChange={text => patch({ text })} /></>
                    : f.text(active ? "activeText" : "text", "入口文字", active ? "留空沿用默认文字" : ""))}
                {mode !== "message" && <>
                    {f.range(active ? "activeSize" : "size", "文字大小", 10, 24)}
                    {f.toggle(active ? "activeBold" : "bold", "文字加粗")}
                </>}
                {f.color(active ? "activeColor" : "color", "前景颜色")}
                <p>重置为默认后，随轮播图和吸顶状态切换黑白。</p>
            </>}
            {active && <>
                {f.toggle("underline", "选中下划线")}
                {item.underline && <>
                    {f.color("lineColor", "下划线颜色")}
                    {f.range("lineWidth", "线条宽度", 4, 54)}
                    {f.range("lineHeight", "线条高度", 1, 6)}
                    {f.range("lineRadius", "线条圆角", 0, 6)}
                </>}
            </>}
            {f.link("target", "入口链接")}
        </section>}
    </>;
}

function ListEditor({ config, onChange, slides = false }: { config: Header; onChange: Patch; slides?: boolean }) {
    const [selected, select] = useState(0);
    const key = slides ? "slides" : "words";
    const name = slides ? "轮播图" : "热词";
    const list: Data[] = config[key];
    const index = Math.min(selected, list.length - 1);
    const f = fields(list[index], patch => onChange({ [key]: list.map((it, i) => i === index ? { ...it, ...patch } : it) }));
    const move = (delta: number) => {
        const next = [...list];
        next.splice(index + delta, 0, ...next.splice(index, 1));
        onChange({ [key]: next });
        select(index + delta);
    };
    return <section>
        <h4>{name}管理<Button size="small" theme="borderless" icon={<IconPlus />} onClick={() => {
            onChange({ [key]: [...list, slides ? newSlide() : newWord()] }); select(list.length);
        }}>添加{name}</Button></h4>
        <div className="ah-picker ah-list">{list.map((it, i) =>
            <button type="button" key={i} aria-pressed={index === i} onClick={() => select(i)}>
                {slides && it.image ? <img alt="" src={imageFormat(it.image)} /> : <strong>{slides ? "待选图" : it.text || "待填写"}</strong>}
                <span>{slides ? `${i + 1} · ${it.lightText ? "白字" : "黑字"}` : `热词 ${i + 1}`}</span>
            </button>)}</div>
        <div className="ah-actions">
            <Button size="small" disabled={!index} onClick={() => move(-1)}>前移</Button>
            <Button size="small" disabled={index === list.length - 1} onClick={() => move(1)}>后移</Button>
            {list.length > 1 && <Popconfirm title={`删除当前${name}？`} onConfirm={() => {
                onChange({ [key]: list.filter((_, i) => i !== index) });
                select(Math.min(index, list.length - 2));
            }}><Button type="danger" size="small" theme="borderless">删除</Button></Popconfirm>}
        </div>
        <div key={index}>{slides ? <>
            {f.media("image", `第 ${index + 1} 张轮播图`, true)}
            <p>建议宽 750 像素，高 {config.height * 2} 像素。顶部预留导航和搜索框区域。</p>
            <h5>本图的导航配色</h5>{f.tone("lightText")}
            {f.link("target", "轮播图链接")}
        </> : <>
            {f.text("text", "关键词", "输入商品或活动名称")}
            {f.text("badge", "标签", "例如：新、热（可留空）")}
            {f.link("target", "搜索按钮链接")}
            <p>留空时按当前关键词搜索商品。</p>
        </>}</div>
    </section>;
}

export default function Settings({ data, onChange }: { data: Data; onChange: Patch }) {
    const config = normalize(data);
    const f = fields(config, onChange);
    return <div className="ah-settings">
        <SettingsTabs tabs={["顶部导航", "搜索设置", "轮播管理", "吸顶样式"]}>
            <Navigation config={config} onChange={onChange} />
            <>
                <section>
                    {f.toggle("showSearch", "显示搜索框")}
                    {config.showSearch && <>
                        {f.text("button", "按钮文字", "搜索")}
                        {f.color("buttonColor", "按钮颜色", initial.buttonColor)}
                        {f.color("searchColor", "搜索框背景", initial.searchColor)}
                        {f.color("borderColor", "边框颜色", initial.borderColor)}
                        {f.range("searchRadius", "搜索框圆角", 0, 24)}
                        {f.range("wordSeconds", "热词间隔", 2, 15, "秒")}
                        {f.toggle("showScan", "显示扫码入口")}
                        {config.showScan && <>{f.media("scanImage", "扫码图标（可选）")}
                            {f.link("scanLink", "扫码入口链接")}
                            <p>未设置链接时，支持识码的浏览器可拍照搜索条码。</p></>}
                    </>}
                </section>
                {config.showSearch && <ListEditor key="words" config={config} onChange={onChange} />}
            </>
            <>
                <section>
                    {f.range("height", "首屏高度", 160, 440)}
                    {f.toggle("autoplay", "自动轮播")}
                    {config.autoplay && f.range("seconds", "切换间隔", 2, 15, "秒")}
                    {f.toggle("dots", "底部指示条")}
                </section>
                <ListEditor key="slides" config={config} onChange={onChange} slides />
            </>
            <section>
                {f.toggle("sticky", "滚动时吸顶")}
                {config.sticky && <>
                    {f.color("stickyColor", "吸顶背景", initial.stickyColor)}
                    <h5>吸顶后的导航配色</h5>{f.tone("stickyLight")}
                    <p>页面上滑后保留导航和搜索框，回到顶部时恢复当前轮播图的配色。</p>
                </>}
            </section>
        </SettingsTabs>
    </div>;
}
