import { imageFormat } from "../../../shared/format";
import { trioBackground, trioContent } from "../../../../../../../shared/promo-trio/model";
import exampleImage from "../../../../../../../shared/promo-trio/example.webp";
import "../../../../../../../shared/promo-trio/trio.css";

export default function Preview({ data }: { data: Record<string, any> }) {
    const { cards, appearance } = trioContent(data, true);
    return <div className="promo-trio">
        <div className="pt-panel" style={{ backgroundImage: trioBackground(appearance, imageFormat) }}>
            {cards.map(card => <div key={card.key} className={`pt-card pt-${card.key}`}>
                {card.title && <div className="pt-title" style={card.key === "hero" ? { color: appearance.heroTitleColor } : undefined}>{card.title}</div>}
                {card.description && <div className={card.arrow ? "pt-desc pt-arrow" : "pt-desc"}
                    style={card.key === "hero" ? { color: appearance.heroDescColor } : undefined}>{card.description}</div>}
                {card.example && <div className="pt-image pt-example" style={{ backgroundImage: `url(${exampleImage})` }} />}
                {card.src && <img className="pt-image" src={imageFormat(card.src)} alt="" />}
            </div>)}
        </div>
    </div>;
}
