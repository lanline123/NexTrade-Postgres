import { useEffect, useState } from "react";
import { imageFormat } from "../../../shared/format";
import { appearance, middle, normalize, selectedIndex, unit } from "../../../../../../../shared/aurora-header/model";
import "../../../../../../../shared/aurora-header/header.css";

function useIndex(length: number, seconds: number, enabled = true) {
    const [index, setIndex] = useState(0);
    useEffect(() => {
        if (!enabled || length < 2) return;
        const timer = window.setInterval(() => setIndex(i => (i + 1) % length), seconds * 1000);
        return () => window.clearInterval(timer);
    }, [length, seconds, enabled]);
    return index < length ? index : 0;
}

export default function Preview({ data }: { data: Record<string, any> }) {
    const config = normalize(data);
    const slides = config.slides.filter(s => s.image);
    const words = config.words.filter(w => w.text.trim());
    const index = useIndex(slides.length, config.seconds, config.autoplay);
    const word = words[useIndex(words.length, config.wordSeconds)];
    const active = selectedIndex(config, config.selected);
    const entry = (i: number) => {
        const item = config.entries[i];
        if (!item.enabled) return null;
        const look = appearance(item, active === i, !!slides[index]?.lightText);
        return <div key={i} className="aurora-item" style={{ color: look.color }}>
            {look.type === "image" && look.image ? <img className="aurora-icon" alt={item.text} src={imageFormat(look.image)}
                style={{ width: unit(item.width), height: unit(item.height) }} />
                : look.type === "message" ? <div className="aurora-message" />
                : <div className="aurora-label" style={{ fontSize: unit(look.size), fontWeight: look.weight }}>{look.text}</div>}
            {look.line && <div className="aurora-line" style={{ width: unit(item.lineWidth), height: unit(item.lineHeight),
                borderRadius: unit(item.lineRadius), backgroundColor: look.line }} />}
        </div>;
    };
    return <div className="aurora-root">
        <div className="aurora-stage" style={{ height: unit(config.height) }}>
            {slides.length ? <img className="aurora-cover" src={imageFormat(slides[index].image)} alt="" />
                : <div className="aurora-hint">请在「轮播管理」中添加首屏图片</div>}
            {config.dots && slides.length > 1 && <div className="aurora-track"><div className="aurora-cursor"
                style={{ width: 100 / slides.length + "%", transform: `translateX(${index * 100}%)` }} /></div>}
        </div>
        <div className="aurora-tools">
            {config.entries.some(e => e.enabled) && <div className="aurora-row">
                <div className="aurora-group aurora-start">{entry(0)}</div>
                <div className="aurora-group aurora-mid">{middle.map(entry)}</div>
                <div className="aurora-group aurora-end">{entry(4)}{entry(5)}</div>
            </div>}
            {config.showSearch && <div className="aurora-search" style={{ borderColor: config.borderColor,
                backgroundColor: config.searchColor, borderRadius: unit(config.searchRadius) }}>
                {config.showScan && (config.scanImage ? <img className="aurora-scan" src={imageFormat(config.scanImage)} alt="" />
                    : <div className="aurora-scan aurora-brackets" />)}
                <div className="aurora-word" key={word?.text}>
                    <div className="aurora-label">{word?.text || "搜索商品"}</div>
                    {word?.badge && <div className="aurora-badge" style={{ color: config.buttonColor }}>{word.badge}</div>}
                </div>
                <div className="aurora-submit" style={{ backgroundColor: config.buttonColor }}>
                    <div className="aurora-label">{config.button || "搜索"}</div>
                </div>
            </div>}
        </div>
    </div>;
}
