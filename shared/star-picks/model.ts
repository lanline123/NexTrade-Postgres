export const examples = [
    { title: "Note 18 Pro", highlight: "18", sellingPoint: "满贯防水｜旗舰续航", offer: "至高享3期免息", badge: "new" },
    { title: "XIAOMI 18", highlight: "", sellingPoint: "徕卡光学｜传奇一瞬", offer: "至高享24期免息", badge: "hot" },
    { title: "REDMI K100 系列", highlight: "", sellingPoint: "双芯魔王｜万级续航", offer: "会员至高优惠500元", badge: "" },
    { title: "Note 18 Pro Max", highlight: "18", sellingPoint: "金刚品质｜国民手机", offer: "至高享3期免息", badge: "" },
    { title: "XIAOMI 18 Pro Max", highlight: "", sellingPoint: "妙享背屏｜徕卡影像", offer: "至高享24期免息", badge: "" }
];

export const colors = { gradientStart: "#eff6f9", gradientEnd: "#dbe4e8", accent: "#da743a" };

export function newPick() {
    return {
        title: "", highlight: "", sellingPoint: "", offer: "", badge: "",
        picture: { picUrl: "", picThumb: "" }, target: { link: "", title: "" }
    };
}

export function createStarPicks() {
    return {
        heading: "人气手机", moreLink: { link: "", title: "" }, ...colors,
        cards: examples.map(newPick)
    };
}

type Target = { path?: string; link?: string; appLink?: string; data?: Record<string, unknown> };
type Card = Partial<Omit<ReturnType<typeof newPick>, "picture" | "target">> & {
    picture?: { picUrl?: string; picThumb?: string };
    target?: Target;
};
type StarPicks = Partial<typeof colors> & { heading?: string; moreLink?: Target; cards?: Card[] };

export function isEmptyPick(card: Card) {
    return !card.picture?.picUrl && !card.picture?.picThumb && !card.title?.trim() && !card.sellingPoint?.trim() && !card.offer?.trim();
}

export function starPicksContent(data: StarPicks, preview = false) {
    const cards = examples.flatMap((sample, index) => {
        const card = data.cards?.[index] ?? {};
        const src = card.picture?.picUrl || card.picture?.picThumb || "";
        const example = isEmptyPick(card);
        if (example && !preview) return [];
        const copy = example ? sample : card;
        const title = copy.title?.trim() || "";
        const highlight = copy.highlight?.trim() || "";
        const at = highlight ? title.indexOf(highlight) : -1;
        const badge = index < 2 ? (card.badge || copy.badge) : "";
        return [{
            index, example, src, target: card.target,
            before: at < 0 ? title : title.slice(0, at),
            highlight: at < 0 ? "" : highlight,
            after: at < 0 ? "" : title.slice(at + highlight.length),
            sellingPoint: copy.sellingPoint?.trim(), offer: copy.offer?.trim(),
            badge: badge === "new" ? "新品" : badge === "hot" ? "热销" : ""
        }];
    });
    // 按原始位置分排，缺少主推商品时保留精选区的字号和卡片样式。
    return {
        heading: data.heading?.trim(), moreLink: data.moreLink,
        featured: cards.filter(card => card.index < 2),
        selected: cards.filter(card => card.index >= 2),
        background: `linear-gradient(180deg, ${data.gradientStart || colors.gradientStart}, ${data.gradientEnd || colors.gradientEnd})`,
        accent: data.accent || colors.accent
    };
}

export type PickCard = ReturnType<typeof starPicksContent>["featured"][number];
