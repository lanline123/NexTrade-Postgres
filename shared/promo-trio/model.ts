export const positions = [
    { key: "hero", label: "主活动", title: "安防周年庆", description: "限时优惠68折" },
    { key: "middle", label: "中间小卡", title: "温润过冬", description: "至高优惠500元" },
    { key: "right", label: "右侧小卡", title: "品质家电", description: "至高领300元优惠券" }
] as const;

function emptyCard() {
    return { title: "", description: "", picture: { picUrl: "" }, target: { link: "", title: "" } };
}

export const defaultAppearance = {
    backgroundType: "gradient", gradientStart: "#fcf3e4", gradientEnd: "#f3d9b0", gradientAngle: 112,
    heroTitleColor: "#201d1a", heroDescColor: "#bc5019"
};

type Appearance = Partial<typeof defaultAppearance> & {
    theme?: string;
    backgroundImage?: { picUrl?: string; picThumb?: string };
};

export function createPromoTrio() {
    return { ...defaultAppearance, backgroundImage: { picUrl: "" }, hero: emptyCard(), middle: emptyCard(), right: emptyCard() };
}

export function trioAppearance(data: Appearance) {
    // 兼容早期只保存 theme 的模块。
    const defaults = data.theme === "red" ? {
        ...defaultAppearance, gradientStart: "#d94b45", gradientEnd: "#73191a", gradientAngle: 145,
        heroTitleColor: "#ffffff", heroDescColor: "#ffffff"
    } : defaultAppearance;
    const angle = Number(data.gradientAngle ?? defaults.gradientAngle);
    return {
        backgroundType: data.backgroundType === "image" ? "image" : "gradient",
        backgroundImage: data.backgroundImage,
        gradientStart: data.gradientStart || defaults.gradientStart,
        gradientEnd: data.gradientEnd || defaults.gradientEnd,
        gradientAngle: Number.isFinite(angle) ? Math.min(360, Math.max(0, angle)) : defaults.gradientAngle,
        heroTitleColor: data.heroTitleColor || defaults.heroTitleColor,
        heroDescColor: data.heroDescColor || defaults.heroDescColor
    };
}

export function trioBackground(style: ReturnType<typeof trioAppearance>, imageFormat: (path: string) => string) {
    const path = style.backgroundImage?.picUrl || style.backgroundImage?.picThumb;
    const gradient = `linear-gradient(${style.gradientAngle}deg, ${style.gradientStart}, ${style.gradientEnd})`;
    return style.backgroundType === "image" && path
        ? `url(${JSON.stringify(imageFormat(path))}), ${gradient}`
        : gradient;
}

type Target = { link?: string; appLink?: string; path?: string; data?: Record<string, unknown> };
type Card = Partial<Omit<ReturnType<typeof emptyCard>, "target">> & { target?: Target };
type PromoTrio = Partial<Record<typeof positions[number]["key"], Card>> & Appearance;

export function trioContent(data: PromoTrio, preview = false) {
    const cards = positions.flatMap(({ key, title, description }) => {
        const card = data[key];
        const src = card?.picture?.picUrl || "";
        const name = card?.title?.trim() || "";
        const desc = card?.description?.trim() || "";
        const example = !src && !name && !desc;
        if (example && !preview) return [];
        const target = card?.target;
        return [{
            key, src, example, target,
            title: example ? title : name,
            description: example ? description : desc,
            arrow: key === "hero" && !!(example || target?.path || target?.link || target?.appLink)
        }];
    });
    return { cards, appearance: trioAppearance(data) };
}
