import { useEffect, useState } from "react";
import { imageFormat } from "../../../shared/format";
import { showcaseContent, type Card } from "../../../../../../../shared/goods-showcase/model";
import "../../../../../../../shared/goods-showcase/showcase.css";

export default function Preview({ data }: { data: Record<string, any> }) {
    const { slides, cards, banner, interval } = showcaseContent(data, true);
    const [index, setIndex] = useState(0);
    useEffect(() => {
        if (slides.length < 2) return;
        const timer = window.setInterval(() => setIndex(i => (i + 1) % slides.length), interval);
        return () => window.clearInterval(timer);
    }, [slides.length, interval]);
    const renderCard = (card: Card, i: number) => <div className="gw-card" key={i}>
        <div className="gw-copy">
            <div className="gw-name">{card.title || "商品标题"}</div>
            <div className="gw-desc">{card.description || "商品描述"}</div>
            <div className="gw-action">立即查看 ›</div>
        </div>
        {card.picture?.picUrl ? <img className="gw-image" src={imageFormat(card.picture.picUrl)} alt="" />
            : <div className="gw-image gw-empty">商品图</div>}
    </div>;
    const more = data.moreLink?.link || data.moreLink?.path || data.moreLink?.appLink;
    return <div className="gw-showcase">
        {(data.heading || more) && <div className="gw-heading">
            <div>{data.heading}</div>{more && <div className="gw-more">更多 ›</div>}
        </div>}
        {banner && <img className="gw-banner" src={imageFormat(banner)} alt="" />}
        <div className="gw-grid">
            {!!slides.length && <div className="gw-hero">{renderCard(slides[index % slides.length], index)}</div>}
            {cards.map(renderCard)}
        </div>
    </div>;
}
