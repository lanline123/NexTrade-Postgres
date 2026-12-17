type Data = Record<string, any>;

/** 兼容后端历史布尔（true/false/1/0 及字符串）并保留调用方的缺省语义。 */
export function decorateFlag(value: unknown, fallback = false): boolean {
    if (value === undefined || value === null || value === "") return fallback;
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value !== 0;
    if (typeof value === "string") {
        const normalized = value.trim().toLowerCase();
        if (normalized === "false" || normalized === "0") return false;
        if (normalized === "true" || normalized === "1") return true;
    }
    return fallback;
}

export function normalizeCategoryStyleType(value: unknown, fallback: 1 | 2 | 3 = 1): 1 | 2 | 3 {
    const style = Number(value);
    return style === 1 || style === 2 || style === 3 ? style : fallback;
}

export function parseDecorateModule(value: unknown): Data {
    let raw = value;
    if (typeof raw === "string") {
        try {
            raw = JSON.parse(raw);
        } catch {
            return {};
        }
    }
    return raw && typeof raw === "object" && !Array.isArray(raw) ? { ...(raw as Data) } : {};
}

const FLAG_KEY = /^(?:show[A-Z]|is[A-Z]|has[A-Z]|enable|autoPlay|autoplay|closeIcon|crossedOutPrice|indicatorBar|visible|fixed|bold|wrap|use[A-Z]|support[A-Z])/;

function normalizeFlagValue(value: unknown): unknown {
    if (typeof value !== "string") return value;
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0") return false;
    return value;
}

function normalizeNestedFlags(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(normalizeNestedFlags);
    if (!value || typeof value !== "object") return value;
    const result: Data = {};
    for (const [key, item] of Object.entries(value as Data)) {
        result[key] = FLAG_KEY.test(key) ? normalizeFlagValue(item) : normalizeNestedFlags(item);
    }
    return result;
}

/**
 * 解析并归一模块内布尔开关。JSON 字符串反序列化可能把原生 boolean 变成
 * "true"/"false"/"1"/"0"；只处理开关命名，避免误改 recommendText="123" 等文案。
 */
export function normalizeDecorateModuleData(value: unknown): Data {
    return normalizeNestedFlags(parseDecorateModule(value)) as Data;
}

export function normalizeCategoryModuleValues(version: "v1" | "v2", raw: unknown): Data {
    const result = parseDecorateModule(raw);
    const boolFields = version === "v1" ? ["showCategoryName", "showRecommend"] : [];
    const numberFields = version === "v2"
        ? ["styleType", "subTabStyle", "textAlign", "textWeight", "goodsNameRow", "showName", "buyBtnStyle"]
        : [];

    for (const key of boolFields) {
        if (!(key in result)) continue;
        const value = result[key];
        result[key] = !(value === false || value === "false" || value === 0 || value === "0");
    }
    for (const key of numberFields) {
        if (!(key in result) || result[key] === "" || result[key] === null || result[key] === undefined) continue;
        const value = Number(result[key]);
        if (Number.isFinite(value)) result[key] = value;
    }
    return result;
}
