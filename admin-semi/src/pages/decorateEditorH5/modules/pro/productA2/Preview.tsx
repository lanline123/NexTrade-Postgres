import { useLayoutEffect, useRef } from "react";
import { productImage } from "../../../shared/format";
import { useDecorateProductList } from "../../../shared/useDecorateProductList";
import { background, cardInfo, defaults, suggestionIndex, suggestionPreview, measureGrid, orderProducts } from "../../../../../../../shared/product-a2/feed";
import "../../../../../../../shared/product-a2/feed.css";

export default function Preview({ data }: { data: Record<string, any> }) {
    const d = { ...defaults, ...data };
    const items = useDecorateProductList(data.products && Number(data.products.productNumber) === 0
        ? { ...data.products, productNumber: 20 } : data.products, !!Number(d.showPromotions));
    const suggestions = useDecorateProductList(suggestionPreview(d));
    const grid = useRef<HTMLDivElement>(null);
    const cover = Number(d.showCover) && productImage(d.cover);
    useLayoutEffect(() => measureGrid(grid.current, !!Number(d.waterfall)), [items, d.waterfall, d.sortMode, cover, suggestions, d.suggestionAfter, d.showSuggestions]);
    const cards = orderProducts(items, d.sortMode).map(p => {
        const info = cardInfo(p, d);
        return <div className="sg-cell" key={p.productId}>
            <div className="sg-card" style={{ background: d.cardColor }}>
                <div className={Number(d.portrait) ? "sg-photo sg-portrait" : "sg-photo"}>
                    <img className="sg-image" src={productImage(p)} alt="" />
                </div>
                <div className="sg-body">
                    <div className="sg-name" style={{ color: d.nameColor }}>{info.badge ? <span className="sg-badge" style={{ color: d.badgeTextColor, background: d.badgeColor }}>{info.badge}</span> : null}{p.productName}</div>
                    {Number(d.showBrief) && p.productBrief ? <div className="sg-brief" style={{ color: d.briefColor }}>{p.productBrief}</div> : null}
                    {(info.coupon || info.tags.length > 0) && (
                        <div className="sg-promos" style={{ color: d.savingsColor }}>
                            {info.coupon && <div className="sg-promo">
                                <span className="sg-ticket" style={{ background: d.savingsColor }}>券</span>
                                <span className="sg-copy">{info.coupon}</span>
                            </div>}
                            {info.tags.map(tag => <div className="sg-promo" key={tag}>
                                <span className="sg-copy">{tag}</span>
                            </div>)}
                        </div>
                    )}
                    {info.savings > 0 && <div className="sg-save" style={{ color: d.savingsColor }}>省 ¥{info.savings}</div>}
                    <div className="sg-price" style={{ color: d.priceColor }}>
                        {info.inquiry ? "询价" : <span>¥{Number(info.price)}{info.partial && "起"}</span>}
                        {info.market != null && <span className="sg-market" style={{ color: d.marketColor }}>¥{Number(info.market)}</span>}
                    </div>
                </div>
            </div>
        </div>;
    });
    if (items.length && Number(d.showSuggestions) && suggestions.length >= 4) {
        cards.splice(suggestionIndex(d, items.length), 0, <div key="suggestions" className="sg-cell">
            <div className="sg-suggest">
                <div className="sg-suggest-title">你可能在找</div>
                <div className="sg-tiles">
                    {suggestions.slice(0, 4).map(p => <div className="sg-tile" key={p.productId}>
                        <img className="sg-tile-image" alt="" src={productImage(p)} />
                        <div className="sg-tile-name">{p.productName}</div>
                    </div>)}
                </div>
            </div>
        </div>);
    }
    return <div className="sg-feed" style={{ background: background(d) }}>
        {d.title && <div className="sg-title" style={{ color: d.titleColor }}>{d.title}</div>}
        {!items.length && <div style={{ padding: 24, textAlign: "center", color: "#888" }}>暂无商品，请检查商品来源</div>}
        <div className="sg-grid" ref={grid}>
            {cover ? <div className="sg-cell">
                <div className="sg-cover"><img className="sg-cover-image" src={cover} alt="" /></div>
            </div> : null}
            {cards}
        </div>
    </div>;
}
