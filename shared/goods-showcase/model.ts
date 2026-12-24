export function newCard() {
    return { title: "", description: "", picture: { picUrl: "" }, target: { link: "", title: "" } };
}

export function createShowcase() {
    return {
        heading: "智能好物",
        moreLink: { link: "", title: "" },
        showBanner: 1,
        banner: { picUrl: "" },
        bannerLink: { link: "", title: "" },
        seconds: 4,
        slides: [newCard()],
        cards: Array.from({ length: 4 }, newCard)
    };
}

export type Card = ReturnType<typeof newCard>;

export function showcaseContent(data: Record<string, any>, preview = false) {
    const visible = (card: Card) => card && (preview || card.picture?.picUrl || card.title?.trim() || card.description?.trim());
    const slides: Card[] = Array.isArray(data.slides) ? data.slides.filter(visible) : [];
    const cards: Card[] = Array.isArray(data.cards) ? data.cards.slice(0, 4).filter(visible) : [];
    const banner = Number(data.showBanner) === 1 ? data.banner?.picUrl || "" : "";
    const interval = Math.min(15, Math.max(2, Number(data.seconds) || 4)) * 1000;
    return { slides, cards, banner, interval };
}
