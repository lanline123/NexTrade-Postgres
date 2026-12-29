import { useEffect } from "react";
import { productImage } from "../../../shared/format";
import { useCouponInfoMap } from "../../../shared/useCouponInfoMap";
import { benefitContent, benefitIds } from "../../../../../../../shared/newcomer-benefits/model";
import example from "../../../../../../../shared/newcomer-benefits/example.webp";
import "../../../../../../../shared/newcomer-benefits/benefits.css";

export default function Preview({ data }: { data: Record<string, any> }) {
    const { couponInfoMap, fetchCouponInfo } = useCouponInfoMap();
    const ids = benefitIds(data).join(",");
    useEffect(() => {
        if (ids) void fetchCouponInfo(ids.split(",").map(Number));
    }, [ids, fetchCouponInfo]);
    const card = benefitContent(data, couponInfoMap, true);

    return <div className="newcomer-benefits">
        <div className="nb-panel" style={card.panelStyle}>
            {(card.title || card.moreText) && <div className="nb-head">
                {card.title && <div className="nb-title nb-line">{card.title}</div>}
                {card.moreText && <div className="nb-more"><div className="nb-line">{card.moreText}</div></div>}
            </div>}
            <div className="nb-products">
                {card.products.map(item => <div key={item.productId || item.example} className="nb-product">
                    {item.example >= 0
                        ? <div className={`nb-photo nb-photo-${item.example}`} style={{ backgroundImage: `url(${example})` }} />
                        : <img className="nb-photo" src={productImage(item)} alt="" />}
                    <div className="nb-name nb-line">{item.name}</div>
                    {item.offer && <div className="nb-offer nb-line">{item.offer}</div>}
                </div>)}
            </div>
            {card.tickets.length > 0 && <>
                <div className="nb-tickets">
                    {card.tickets.map(ticket => <div key={ticket.index} className={ticket.index ? "nb-ticket" : "nb-ticket nb-wide"}>
                        <div className="nb-amount nb-line" style={ticket.amountStyle}>{ticket.amount}</div>
                        <div className="nb-caption nb-line">{ticket.caption}</div>
                    </div>)}
                </div>
                <div className="nb-claim nb-line" style={card.buttonStyle}>{card.button}</div>
            </>}
        </div>
    </div>;
}
