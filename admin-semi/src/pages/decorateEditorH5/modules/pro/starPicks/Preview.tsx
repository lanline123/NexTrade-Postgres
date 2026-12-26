import { imageFormat } from "../../../shared/format";
import { starPicksContent, type PickCard } from "../../../../../../../shared/star-picks/model";
import exampleImage from "../../../../../../../shared/star-picks/example.webp";
import newBadge from "../../../../../../../shared/star-picks/new.png";
import hotBadge from "../../../../../../../shared/star-picks/hot.png";
import "../../../../../../../shared/star-picks/picks.css";

export default function Preview({ data }: { data: Record<string, any> }) {
    const { heading, featured, selected, background, accent } = starPicksContent(data, true);
    const renderCard = (card: PickCard) => (
        <div key={card.index} className={card.src || card.example ? "sp-card" : "sp-card sp-text"}>
            {card.badge && <img className="sp-badge" alt={card.badge} src={card.badge === "新品" ? newBadge : hotBadge} />}
            {card.example && <div className="sp-image sp-example" style={{ backgroundImage: `url(${exampleImage})`, backgroundPositionX: `${card.index * 25}%` }} />}
            {card.src && <img className="sp-image" alt="" src={imageFormat(card.src)} />}
            <div className="sp-name">{card.before}{card.highlight && <span className="sp-highlight">{card.highlight}</span>}{card.after}</div>
            <div className="sp-selling" style={{ color: accent }}>{card.sellingPoint}</div>
            <div className="sp-offer">{card.offer && <span className="sp-arrow">{card.offer}</span>}</div>
        </div>
    );
    return <div className="star-picks">
        <div className="sp-header">
            <div>{heading}</div>
            <div className="sp-more sp-arrow">更多</div>
        </div>
        <div className="sp-panel" style={{ background }}>
            <div className="sp-featured">{featured.map(renderCard)}</div>
            <div className="sp-selected">{selected.map(renderCard)}</div>
        </div>
    </div>;
}
