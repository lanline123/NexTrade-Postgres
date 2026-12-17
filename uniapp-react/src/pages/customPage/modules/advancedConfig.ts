import { normalizeDecorateModuleData } from "@/utils/decorateModuleData";

type Data = Record<string, any>;

function record(value: any): value is Data {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

function objectValue(value: unknown): Data {
    return record(value) ? value : {};
}

function rows(value: unknown) {
    return Array.isArray(value) ? value.filter(record) : [];
}

function positive(value: unknown, fallback: number) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
}

function flags(value: Data) {
    const data = { ...value };
    for (const key of Object.keys(data)) {
        if (!/^(show[A-Z]|autoPlay|autoplay|crossedOutPrice|closeIcon|indicatorBar)/.test(key)) continue;
        if (typeof data[key] === "boolean") data[key] = Number(data[key]);
        else if (data[key] === "0" || data[key] === "1") data[key] = Number(data[key]);
        else if (data[key] === "true") data[key] = true;
        else if (data[key] === "false") data[key] = false;
    }
    return data;
}

function pictures(value: unknown) {
    return rows(value).map(pic => pic.picUrl || !pic.picThumb ? pic : { ...pic, picUrl: pic.picThumb });
}

function products(value: unknown) {
    return rows(value).filter(item => Number.isSafeInteger(Number(item.productId)) && Number(item.productId) > 0);
}

const columns: Record<string, number> = {
    categoryNav: 5, categoryNavA1: 4, categoryNavA2: 4, categoryNavA3: 4,
    imageShowcase: 4, shopTips: 3, countdown: 3
};

// Normalize only the render input. Do not modify the editor's saved objects or remove valid empty image slots.
export function advancedConfig(type: string, value: unknown): Data {
    const raw = normalizeDecorateModuleData(value);
    const d = flags(record(raw.data) ? { ...raw, ...raw.data } : raw);
    if (record(raw.data)) delete d.data;
    for (const field of ["moduleColor", "moduleStyle", "contentStyle", "subTitle", "moduleTitle", "groupTitle", "productColor", "frame"]) {
        if (record(d[field])) d[field] = flags(d[field]);
    }
    // Null style records in older pages must not turn concatenated inline styles into NaN.
    if (!record(d.moduleStyle)) d.moduleStyle = {};
    if (!record(d.contentStyle)) d.contentStyle = {};
    if (!record(d.frame)) d.frame = {};
    if (!record(d.subTitle)) d.subTitle = {};
    if (columns[type]) {
        if (type.startsWith("categoryNavA") && d.rowNum === "custom") {
            d.rowPicPercent = Math.min(100, positive(d.rowPicPercent, 18));
        } else {
            const count = Number(d.rowNum);
            d.rowNum = Number.isSafeInteger(count) && count > 0 ? count : columns[type];
        }
    }
    switch (type) {
        case "banner":
        case "bannerA2":
            d.bannerContent = { ...flags(objectValue(d.bannerContent)), picList: pictures(objectValue(d.bannerContent).picList).filter(pic => pic.picUrl) };
            d.searchContent = flags(objectValue(d.searchContent));
            d.navContent = { ...flags(objectValue(d.navContent)), navList: rows(objectValue(d.navContent).navList) };
            d.bannerStyle = objectValue(d.bannerStyle);
            d.bannerContent.picPageType ??= d.picPageType ?? 1;
            break;
        case "categoryNav":
        case "categoryNavA1":
        case "categoryNavA2":
        case "categoryNavA3":
        case "categoryRec":
            d.categoryList = pictures(d.categoryList);
            d.animation = objectValue(d.animation);
            d.listStyleType ||= "list";
            d.picPercent = positive(d.picPercent, 90);
            if (type === "categoryNavA2") d.barWidthOn = Math.min(100, positive(d.barWidthOn, 30));
            break;
        case "slideLargeImage":
            d.rowNum = positive(d.rowNum, 1.5);
            d.slidingSpeed = positive(d.slidingSpeed, 25);
            d.picTitleDesc = objectValue(d.picTitleDesc);
            d.moduleTitle = objectValue(d.moduleTitle);
            d.picList = pictures(d.picList);
            break;
        case "slidingImage":
            d.picWidth = Math.min(100, positive(d.picWidth, 25));
            d.interval = positive(d.interval, 5);
            d.picList = pictures(d.picList);
            break;
        case "shopTips":
        case "categoryRecA1":
        case "imageShowcase":
            d.picList = pictures(d.picList);
            break;
        case "imageTextComponent":
            if (typeof d.picUrl === "string") d.picUrl = { picUrl: d.picUrl, picLink: d.picLink };
            break;
        case "tagNav":
            d.groupList = rows(d.groupList);
            d.categoryColors = Array.isArray(d.categoryColors) ? d.categoryColors.map(color => record(color) ? color : {}) : [];
            break;
        case "mixedNotice":
            d.noticeGroups = rows(d.noticeGroups).map(g => ({ ...g, notices: pictures(g.notices) })).filter(g => g.notices.length);
            break;
        case "noticeA2":
            d.noticeContent = String(d.noticeContent ?? "");
            d.nociceEffect = d.nociceEffect || d.noticeEffect || "scroll";
            d.nociceLink ??= d.noticeLink;
            d.scrollSpeed = positive(d.scrollSpeed, 13);
            break;
        case "noticeA3":
            d.noticeList = rows(d.noticeList).filter(x => x.title || x.prefix);
            break;
        case "comboSuggestions":
            d.interval = positive(d.interval, 5);
            d.comboGroups = rows(d.comboGroups).map(g => ({
                ...g, picList: pictures(g.picList), pruductList: products(g.pruductList ?? g.productList)
            }));
            break;
        case "countdown":
            d.pruductList = products(d.pruductList ?? d.productList);
            d.countdownData = flags(objectValue(d.countdownData));
            d.moduleTitle = objectValue(d.moduleTitle);
            d.moduleColor = objectValue(d.moduleColor);
            break;
        case "mixedProductDisplay":
            d.productGroups = rows(d.productGroups).map(g => ({ ...g, pruductList: products(g.pruductList ?? g.productList) }));
            d.moduleColor = objectValue(d.moduleColor);
            d.rightPic = objectValue(d.rightPic);
            d.timeContent = Array.isArray(d.timeContent) ? d.timeContent : [];
            break;
        case "groupSliding":
            d.groupList = rows(d.groupList).map(g => ({ ...g, productList: products(g.productList) }));
            d.moduleColor = objectValue(d.moduleColor);
            d.buyBtnStyle = objectValue(d.buyBtnStyle);
            break;
        case "productGrouping":
            d.groupTitle = objectValue(d.groupTitle);
            d.productColor = objectValue(d.productColor);
            d.buyBtnStyle = objectValue(d.buyBtnStyle);
            d.productPricePic = objectValue(d.productPricePic);
            d.groupList = rows(d.groupList);
            d.productGroups = rows(d.productGroups).map(g => ({ ...g, productList: products(g.productList) }));
            break;
        case "specialOffer":
            d.moduleTitle = objectValue(d.moduleTitle);
            d.moduleColor = objectValue(d.moduleColor);
            d.contentStyle = objectValue(d.contentStyle);
            d.moduleStyle = objectValue(d.moduleStyle);
            d.buyBtnStyle = objectValue(d.buyBtnStyle);
            d.productGroups = rows(d.productGroups);
            d.productList = products(d.productList);
            d.prodcutTitles = Array.isArray(d.prodcutTitles) ? d.prodcutTitles : Array.isArray(d.productTitles) ? d.productTitles : [];
            break;
        case "productCarousel":
            d.productList = products(d.productList);
            break;
        case "newcomerCombo":
            d.coupons = rows(d.coupons);
            break;
        case "storeNav":
            d.storeList = rows(d.storeList).filter(item => item.shopId != null && Number.isSafeInteger(Number(item.shopId)) && Number(item.shopId) >= 0);
            break;
        case "storeOrderCard":
            d.cardList = Array.isArray(d.cardList) ? d.cardList.map((item: any) => record(item) ? item : {}) : [];
            break;
    }
    return d;
}

// Components that measure or fetch on mount need a fresh instance when the underlying
// slides or groups change. Cosmetic edits keep the current position.
export function advancedContentKey(type: string, d: Data, shopId?: number) {
    switch (type) {
        case "banner":
        case "bannerA2":
            return JSON.stringify([d.bannerContent.picList.map((x: Data) => x.picUrl), d.moduleStyle?.boxPadding]);
        case "slideLargeImage":
        case "slidingImage":
            return JSON.stringify([d.picList.map((x: Data) => x.picUrl), d.rowNum, d.picWidth, d.interval, d.autoPlay]);
        case "comboSuggestions": return JSON.stringify([shopId, d.comboGroups]);
        case "groupSliding": return JSON.stringify([shopId, d.groupList]);
        case "countdown": return JSON.stringify([shopId, d.pruductList, d.countdownData]);
        case "specialOffer":
        case "productGrouping":
            return JSON.stringify([shopId, d.productSource, d.productNum, d.groupList, d.productGroups, d.productList]);
        case "productCarousel": return JSON.stringify([shopId, d.productList]);
        case "mixedProductDisplay": return JSON.stringify([shopId, d.productGroups, d.dailyTime]);
        case "noticeA2": return d.noticeContent;
        case "noticeA3": return JSON.stringify(d.noticeList);
        default: return undefined;
    }
}
