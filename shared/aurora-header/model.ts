export type Target = { link?: string; title?: string; path?: string; appLink?: string; [key: string]: unknown };
export const labels = ["左侧入口", "导航一", "导航二", "导航三", "右侧入口", "消息入口"];
export const middle = [1, 2, 3];
export function newSlide() {
    return { image: "", lightText: false, target: {} as Target };
}
export function newWord() {
    return { text: "", badge: "", target: {} as Target };
}
function entry(text: string, size: number, color = "") {
    return {
        enabled: true, text, size, color, bold: false, image: "", darkImage: "", width: 30, height: 28,
        type: "text", activeType: "inherit", activeText: "", activeImage: "", activeDarkImage: "",
        activeSize: size, activeColor: "", activeBold: true, underline: true, lineColor: "",
        lineWidth: 17, lineHeight: 2, lineRadius: 2, target: {} as Target
    };
}
export function defaults() {
    return {
        entries: [entry("上新", 13, "#ef6329"), entry("首页", 17), entry("送礼", 17, "#ef6329"),
            entry("国补", 17, "#47a873"), entry("签到", 12, "#ef6329"),
            { ...entry("消息", 12), type: "message", target: { link: "/pages/user/messageLog/index" } }],
        selected: 1, slides: [newSlide()], autoplay: true, seconds: 4, height: 266, dots: true,
        showSearch: true, showScan: true, scanImage: "", scanLink: {} as Target, button: "搜索", buttonColor: "#f26427",
        borderColor: "#f26427", searchColor: "#ffffff", searchRadius: 12, wordSeconds: 3,
        words: [newWord()], sticky: true, stickyColor: "#ffffff", stickyLight: false
    };
}
export type Header = ReturnType<typeof defaults>;
export type Entry = Header["entries"][number];

export function normalize(data: Partial<Header>): Header {
    const base = defaults();
    return {
        ...base, ...data,
        entries: base.entries.map((item, i) => ({ ...item, ...data?.entries?.[i] })),
        slides: data?.slides?.length ? data.slides : base.slides,
        words: data?.words?.length ? data.words : base.words
    };
}
export function selectedIndex(header: Header, requested: number) {
    const enabled = middle.filter(i => header.entries[i].enabled);
    return enabled.includes(requested) ? requested : enabled[0] ?? -1;
}
export function appearance(item: Entry, active: boolean, light: boolean) {
    const type = active && item.activeType !== "inherit" ? item.activeType : item.type;
    const image = (active && item.activeType === "image" && ((light && item.activeDarkImage) || item.activeImage))
        || (light && item.darkImage) || item.image;
    const color = (active ? item.activeColor : item.color) || (light ? "#ffffff" : "#191919");
    return {
        type, image, color, text: active && item.activeType === "text" && item.activeText ? item.activeText : item.text,
        weight: (active ? item.activeBold : item.bold) ? 700 : 400, size: active ? item.activeSize : item.size,
        line: active && item.underline ? item.lineColor || color : ""
    };
}
export const unit = (px: number) => (px * 100 / 375).toFixed(3) + "cqw";
export function queryUrl(value: string) {
    return value.trim() ? "/pages/search/result?keyWords=" + encodeURIComponent(value.trim()) : "/pages/search/index";
}
