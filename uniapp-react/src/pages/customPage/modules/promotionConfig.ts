import { normalizeDecorateModuleData } from "@/utils/decorateModuleData";

type Data = Record<string, any>;

function record(value: unknown): value is Data {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

function objectValue(value: unknown): Data {
    return record(value) ? { ...value } : {};
}

function rows(value: unknown): Data[] {
    return Array.isArray(value) ? value.filter(record).map(item => ({ ...item })) : [];
}

function flag(value: unknown, fallback: number): number {
    if (value === undefined || value === null || value === "") return fallback;
    if (typeof value === "boolean") return value ? 1 : 0;
    if (typeof value === "string") {
        const normalized = value.trim().toLowerCase();
        if (normalized === "true" || normalized === "1") return 1;
        if (normalized === "false" || normalized === "0") return 0;
    }
    return Number(value) === 1 ? 1 : 0;
}

function finiteNumber(value: unknown, fallback: number): number {
    if (value === undefined || value === null || value === "") return fallback;
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

function positiveNumber(value: unknown, fallback: number): number {
    const number = finiteNumber(value, fallback);
    return number > 0 ? number : fallback;
}

const BASE_FRAME = {
    backgroundColor: "#ffffff",
    innerPadding: 0,
    boxRadius: 0,
    boxPadding: 10,
    boxPaddingTop: 5,
    boxPaddingBottom: 5
};

const LIVE_FRAME = { ...BASE_FRAME, innerPadding: 12, boxRadius: 8 };
const GROUPON_FRAME = { ...BASE_FRAME, boxPadding: 0, boxPaddingTop: 0, boxPaddingBottom: 0 };

function useFrameDefaults(module: Data, defaults: Data = BASE_FRAME) {
    const frame = record(module.frame) ? module.frame : {};
    module.frame = { ...defaults, ...frame };
}

function normalizeTitle(module: Data) {
    const title = objectValue(module.title);
    title.showTitle = flag(title.showTitle, 0);
    title.showMore = flag(title.showMore, 0);
    title.titleStyle = positiveNumber(title.titleStyle, 1);
    title.titleAlign = positiveNumber(title.titleAlign, 1);
    module.title = title;
}

// Normalize the render input only. Saved modules and their empty-array configs stay untouched.
export function promotionConfig(type: string, value: unknown): Data {
    const raw = normalizeDecorateModuleData(value);
    const module = { ...raw };

    switch (type) {
        case "coupon":
            useFrameDefaults(module);
            module.showTitle = flag(module.showTitle, 0);
            module.title = String(module.title ?? "每日领券");
            module.desc = String(module.desc ?? "天天优惠领不停");
            module.colorStyle = positiveNumber(module.colorStyle, 0);
            module.itemPadding = finiteNumber(module.itemPadding, 10);
            module.boxRadius = finiteNumber(module.boxRadius, 8);
            module.boxPadding = finiteNumber(module.boxPadding, 10);
            module.boxMargin = finiteNumber(module.boxMargin, 0);
            module.boxPaddingTop = finiteNumber(module.boxPaddingTop, 5);
            module.boxPaddingBottom = finiteNumber(module.boxPaddingBottom, 5);
            module.itemBackgroundColor = String(module.itemBackgroundColor ?? "#ffffff");
            module.backgroundColor = String(module.backgroundColor ?? "#ffffff");
            break;
        case "groupon":
        case "seckill": {
            const fallbackStyle = type === "seckill" ? 2 : 1;
            useFrameDefaults(module, type === "groupon" ? GROUPON_FRAME : BASE_FRAME);
            module.style = positiveNumber(module.style, fallbackStyle);
            for (const field of ["goodsStyle", "goodsRadioStyle", "textAlign", "textWeight", "goodsNameRow"]) {
                module[field] = positiveNumber(module[field], 1);
            }
            module.goodsNamePadding = finiteNumber(module.goodsNamePadding, 1);
            module.goodsPadding = finiteNumber(module.goodsPadding, 5);
            module.buyBtnStyle = finiteNumber(module.buyBtnStyle, 1);
            module.backgroundColor = String(module.backgroundColor ?? "");
            module.boxRadius = finiteNumber(module.boxRadius, 0);
            module.innerPadding = finiteNumber(module.innerPadding, 0);
            module.boxPadding = finiteNumber(module.boxPadding, 10);
            module.boxPaddingTop = finiteNumber(module.boxPaddingTop, 5);
            module.boxPaddingBottom = finiteNumber(module.boxPaddingBottom, 5);
            for (const field of ["showName", "showBrief", "showPrice"]) {
                module[field] = flag(module[field], 1);
            }
            normalizeTitle(module);
            if (type === "groupon") {
                module.groupType = positiveNumber(module.groupType, 1);
                module.swiperPageColor = String(module.swiperPageColor ?? "#333");
                const activity = record(module.grouponActivityItem) ? { ...module.grouponActivityItem } : null;
                module.grouponActivityItem = activity && Number(activity.grouponPromotionId) > 0 ? activity : undefined;
            }
            break;
        }
        case "seckill2":
            if (record(module.frame)) module.frame = { ...module.frame };
            else delete module.frame;
            module.style = positiveNumber(module.style, 1);
            module.showName = flag(module.showName, 0);
            module.showPrice = flag(module.showPrice, 1);
            module.goodsNamePadding = finiteNumber(module.goodsNamePadding, 1);
            module.goodsPadding = finiteNumber(module.goodsPadding, 5);
            module.imageBackgroundColor = String(module.imageBackgroundColor ?? "");
            module.backgroundColor = String(module.backgroundColor ?? "");
            module.boxRadius = finiteNumber(module.boxRadius, 0);
            module.innerPadding = finiteNumber(module.innerPadding, 0);
            module.boxPadding = finiteNumber(module.boxPadding, 10);
            module.boxPaddingTop = finiteNumber(module.boxPaddingTop, 5);
            module.boxPaddingBottom = finiteNumber(module.boxPaddingBottom, 5);
            normalizeTitle(module);
            break;
        case "live": {
            useFrameDefaults(module, LIVE_FRAME);
            const autoLiveNum = Number(module.autoLiveNum);
            module.autoLiveNum = Number.isFinite(autoLiveNum) ? Math.min(10, Math.max(1, Math.round(autoLiveNum))) : 10;
            module.displayMode = module.displayMode === "bigImage" ? "bigImage" : "list";
            module.sourceType = module.sourceType === "manual" ? "manual" : "auto";
            module.titleText = String(module.titleText ?? "小程序直播");
            module.selectedLiveList = rows(module.selectedLiveList);
            break;
        }
        case "shopInfo":
            useFrameDefaults(module);
            module.backgroundDefault = finiteNumber(module.backgroundDefault, 1);
            module.customPic = objectValue(module.customPic);
            module.style = positiveNumber(module.style, 1);
            break;
        case "videoNumber":
            useFrameDefaults(module, LIVE_FRAME);
            module.contentType = module.contentType === "live" ? "live" : "video";
            module.videoNumberId = String(module.videoNumberId ?? "").trim();
            module.videoId = String(module.videoId ?? "").trim();
            module.liveTitle = String(module.liveTitle ?? "");
            module.titleColorType = ["default", "theme", "custom"].includes(module.titleColorType) ? module.titleColorType : "default";
            module.titleColor = String(module.titleColor ?? "#2A2A2A");
            module.productImages = rows(module.productImages);
            break;
    }

    return module;
}
