export const colors = {
    backgroundStart: "#fbe9dd", backgroundEnd: "#fce7e5", accent: "#df494c",
    buttonStart: "#ed6c51", buttonEnd: "#eb393e"
};

export type BenefitProduct = {
    productId: number;
    productName: string;
    picUrl?: string;
    picThumb?: string;
    picLarge?: string;
    shortName?: string;
    offer?: string;
};
type Ticket = { caption: string; coupons: { couponId: number }[] };
type Coupon = {
    couponMoney?: number | string; couponDiscount?: number | string;
    couponName?: string; couponType?: number; isShow?: number; enabledClickGet?: number;
};
export function createBenefits() {
    return {
        title: "新人专享福利", moreText: "更多商品等你来", moreLink: { link: "", title: "" },
        buttonText: "", ...colors,
        productList: [] as BenefitProduct[],
        tickets: Array.from({ length: 4 }, (): Ticket => ({ caption: "", coupons: [] }))
    };
}

type Benefits = Partial<ReturnType<typeof createBenefits>>;
const examples = [
    ["120W-GaN套装", "用券9折"], ["快充数据线", "用券满减8元"],
    ["自带线充电宝", "用券满减8元"], ["Xiaomi Pad 8", "新人满减60元"]
];
const exampleTickets = [
    ["¥60/30/20/8", "4档满减券 限定商品"], ["¥300", "限定空调"], ["9.6折", "限定电视"], ["¥50", "限定笔记本"]
];

function ticketIds(ticket: Ticket, index: number) {
    if (!Array.isArray(ticket?.coupons)) return [];
    return ticket.coupons.map(c => Number(c?.couponId)).filter(id => Number.isSafeInteger(id) && id > 0).slice(0, index ? 1 : 4);
}

export function benefitIds(data: Benefits) {
    const tickets = Array.isArray(data.tickets) ? data.tickets.slice(0, 4) : [];
    return [...new Set(tickets.flatMap(ticketIds))];
}

function face(coupons: Coupon[]) {
    const parts = coupons.map(c => Number(c.couponType) === 2 ? Number(c.couponDiscount) + "折" : "¥" + Number(c.couponMoney));
    return parts.every(part => part.startsWith("¥")) ? parts.join("/").replace(/\/¥/g, "/") : parts.join("/");
}

export function benefitContent(data: Benefits, info: ReadonlyMap<number, Coupon>, preview = false) {
    const list = Array.isArray(data.productList) ? data.productList.filter(row => Number(row?.productId) > 0).slice(0, 4) : [];
    const products: (BenefitProduct & { name: string; example: number })[] = list.length || !preview
        ? list.map(row => ({ ...row, name: row.shortName?.trim() || row.productName, offer: row.offer?.trim(), example: -1 }))
        : examples.map(([name, offer], example) => ({ productId: 0, productName: name, name, offer, example }));
    const seen = new Set<number>();
    const demo = preview && !benefitIds(data).length;
    const tickets = exampleTickets.flatMap(([amount, caption], index) => {
        const ticket = data.tickets?.[index];
        if (demo) return [{ index, amount, caption: ticket?.caption?.trim() || caption }];
        if (!ticket) return [];
        const rows: Coupon[] = [];
        for (const id of ticketIds(ticket, index)) {
            const coupon = info.get(id);
            if (!coupon || seen.has(id) || Number(coupon.isShow) === 0 || Number(coupon.enabledClickGet) === 0) continue;
            if (!(Number(Number(coupon.couponType) === 2 ? coupon.couponDiscount : coupon.couponMoney) > 0)) continue;
            seen.add(id);
            rows.push(coupon);
        }
        if (!rows.length) return [];
        const label = rows.length > 1 ? rows.length + "档优惠券" : rows[0].couponName || "优惠券";
        return [{ index, amount: face(rows), caption: ticket.caption?.trim() || label }];
    });
    return {
        products, ids: [...seen],
        tickets: tickets.map(ticket => ({
            ...ticket,
            amountStyle: { fontSize: Math.min(4.5, (ticket.index === 0 ? 51 : 27) / ticket.amount.length) + "cqw" }
        })),
        title: data.title?.trim() ?? "新人专享福利",
        moreText: data.moreText?.trim() ?? "更多商品等你来",
        button: data.buttonText?.trim() || (demo ? "一键领取 ¥1118券包" : "一键领取新人券包"),
        panelStyle: {
            backgroundImage: `linear-gradient(165deg, ${data.backgroundStart || colors.backgroundStart}, ${data.backgroundEnd || colors.backgroundEnd})`,
            color: data.accent || colors.accent
        },
        buttonStyle: { backgroundImage: `linear-gradient(105deg, ${data.buttonStart || colors.buttonStart}, ${data.buttonEnd || colors.buttonEnd})` }
    };
}
