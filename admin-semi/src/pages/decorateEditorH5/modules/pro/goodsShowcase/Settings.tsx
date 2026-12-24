import { useLayoutEffect, useRef, useState } from "react";
import { Button, Input, Popconfirm, Slider, Switch } from "@douyinfe/semi-ui";
import { IconGallery, IconPlus } from "@douyinfe/semi-icons";
import GalleryPickerModal from "../../../../../components/GalleryPickerModal";
import type { LinkValue } from "../../../../../components/LinkPicker";
import { PicLinkField } from "../../../shared/settingWidgets";
import { SettingsTabs } from "../../../shared/SettingsTabs";
import { imageFormat } from "../../../shared/format";
import { newCard, type Card } from "../../../../../../../shared/goods-showcase/model";
import "./Settings.css";

type Fields = { data: Record<string, any>; onChange: (patch: Record<string, any>) => void };
const positions = ["右上", "右中", "左下", "右下"];

function Picture({ url, banner, onChange }: { url?: string; banner?: boolean; onChange: (url: string) => void }) {
    const [open, setOpen] = useState(false);
    const label = banner ? "横幅" : "商品图";
    return <div className={banner ? "gw-banner-picker" : "gw-photo-picker"}>
        <button type="button" className="gw-media" aria-label={(url ? "替换" : "选择") + label} onClick={() => setOpen(true)}>
            {url ? <img src={imageFormat(url)} alt={label} /> : <><IconGallery />选择{label}</>}
        </button>
        <div>
            <small>{banner ? "建议比例 10:1，整张图片可点击" : "建议使用透明背景的 PNG"}</small>
            {url && <div className="gw-actions">
                <Button size="small" theme="borderless" onClick={() => setOpen(true)}>替换图片</Button>
                <Button size="small" theme="borderless" type="tertiary" onClick={() => onChange("")}>移除</Button>
            </div>}
        </div>
        {open && <GalleryPickerModal visible multiple={false} limit={1} onCancel={() => setOpen(false)}
            onConfirm={urls => { if (urls[0]) onChange(urls[0]); setOpen(false); }} />}
    </div>;
}

function ProductEditor({ data, onChange, carousel = false }: Fields & { carousel?: boolean }) {
    const field = carousel ? "slides" : "cards";
    const [selected, select] = useState(0);
    const source: Card[] = Array.isArray(data[field]) ? data[field] : [];
    const items = Array.from({ length: carousel ? Math.max(1, source.length) : 4 }, (_, i) => source[i] ?? newCard());
    const index = Math.min(selected, items.length - 1);
    const item = items[index];
    const target: LinkValue = item.target ?? {};
    const strip = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const list = strip.current;
        if (!carousel || !list) return;
        const active = list.children[index].getBoundingClientRect();
        const bounds = list.getBoundingClientRect();
        if (active.bottom > bounds.bottom) list.scrollTop += active.bottom - bounds.bottom;
        if (active.top < bounds.top) list.scrollTop -= bounds.top - active.top;
    }, [carousel, index, items.length]);
    const update = (patch: Partial<Card>) => onChange({ [field]: items.map((card, i) => i === index ? { ...card, ...patch } : card) });
    const move = (delta: number) => {
        const next = index + delta;
        if (next < 0 || next >= items.length) return;
        [items[index], items[next]] = [items[next], items[index]];
        onChange({ [field]: items });
        select(next);
    };
    const seconds = Number(data.seconds) || 4;
    return <>
        <section>
            <h4>{carousel ? "轮播顺序" : "选择卡片位置"}
                {carousel && <Button icon={<IconPlus />} theme="borderless" size="small" onClick={() => {
                    onChange({ slides: [...items, newCard()] });
                    select(items.length);
                }}>添加商品</Button>}
            </h4>
            <div ref={strip} className={carousel ? "gw-slides" : "gw-map"}>
                {!carousel && <div className="gw-fixed">主图轮播</div>}
                {items.map((card, i) => {
                    const label = carousel ? `第 ${i + 1} 张` : positions[i];
                    return <button type="button" key={i} aria-pressed={i === index}
                        title={card.title || label} aria-label={label + " " + card.title}
                        onClick={() => select(i)}>
                        {card.picture?.picUrl ? <img src={imageFormat(card.picture.picUrl)} alt="" /> : <IconGallery />}
                        <span>{label}</span>
                    </button>;
                })}
            </div>
            <div className="gw-tools">
                <Button size="small" disabled={!index} onClick={() => move(-1)}>
                    {!carousel && index > 0 ? `与${positions[index - 1]}互换` : "前移"}
                </Button>
                <Button size="small" disabled={index === items.length - 1} onClick={() => move(1)}>
                    {!carousel && index < items.length - 1 ? `与${positions[index + 1]}互换` : "后移"}
                </Button>
                {carousel && items.length > 1 && <Popconfirm title="删除当前轮播商品？" onConfirm={() => {
                    onChange({ slides: items.filter((_, i) => i !== index) });
                    select(Math.min(index, items.length - 2));
                }}><Button size="small" type="danger" theme="borderless">删除</Button></Popconfirm>}
            </div>
            {carousel && items.length > 1 && <div className="gw-speed">
                轮播间隔<Slider min={2} max={15} step={1} value={seconds} onChange={v => onChange({ seconds: Number(v) })} />
                <span>{seconds} 秒</span>
            </div>}
        </section>
        <section key={index}>
            <h4>{carousel ? `第 ${index + 1} 张商品` : positions[index] + "小卡"}
                <small>{target.link || target.path || target.appLink ? "已设置跳转" : "未设置跳转"}</small>
            </h4>
            <Picture url={item.picture?.picUrl} onChange={url => {
                const picture = { picUrl: url, picThumb: url };
                update({ picture });
            }} />
            <h5>商品标题</h5>
            <Input aria-label="商品标题" placeholder="例如：智能运动手表" value={item.title} showClear onChange={title => update({ title })} />
            <h5>商品描述</h5>
            <Input aria-label="商品描述" placeholder="一句话介绍商品亮点" value={item.description} showClear onChange={description => update({ description })} />
            <h5>立即查看链接</h5>
            <PicLinkField value={item.target} onChange={target => update({ target })} />
        </section>
    </>;
}

export default function Settings(props: Fields) {
    const { data, onChange } = props;
    const enabled = Number(data.showBanner) === 1;
    return <div className="gw-inspector">
        <SettingsTabs tabs={["基础设置", "主图轮播", "四张小卡"]}>
            <>
                <section>
                    <h4>栏目标题</h4>
                    <Input aria-label="栏目标题" value={data.heading} placeholder="例如：智能好物" showClear onChange={heading => onChange({ heading })} />
                    <h5>更多链接</h5>
                    <PicLinkField value={data.moreLink} onChange={moreLink => onChange({ moreLink })} />
                </section>
                <section>
                    <h4>省钱卡横幅<Switch size="small" aria-label="显示省钱卡" checked={enabled}
                        onChange={v => onChange({ showBanner: Number(v) })} /></h4>
                    {enabled ? <>
                        <Picture banner url={data.banner?.picUrl} onChange={url => onChange({ banner: { picUrl: url, picThumb: url } })} />
                        <h5>横幅链接</h5>
                        <PicLinkField value={data.bannerLink} onChange={bannerLink => onChange({ bannerLink })} />
                    </> : <small>已隐藏，重新开启后保留原图和链接。</small>}
                </section>
            </>
            <ProductEditor key="slides" {...props} carousel />
            <ProductEditor key="cards" {...props} />
        </SettingsTabs>
    </div>;
}
