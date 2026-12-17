import { urlFormat } from "@/utils/format";
import { parseDecorateModule } from "@/utils/decorateModuleData";

type Data = Record<string, any>;

function record(value: unknown): value is Data {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

function records(value: unknown): Data[] {
    return Array.isArray(value) ? value.filter(record).map(item => ({ ...item })) : [];
}

function object(value: unknown): Data {
    return record(value) ? { ...value } : {};
}

export function memberFlag(value: unknown, fallback = true): boolean {
    if (value === undefined || value === null || value === "") return fallback;
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value !== 0;
    return !["0", "false", "off", "no"].includes(String(value).trim().toLowerCase());
}

function layoutStyle(value: unknown, allowed: number[], fallback = 1): number {
    const style = Number(value);
    return allowed.includes(style) ? style : fallback;
}

function picture(value: unknown) {
    if (typeof value === "string") return value ? { picUrl: value, picThumb: value } : undefined;
    return record(value) ? { ...value } : value;
}

export function memberLinkUrl(link: unknown): string {
    if (!link) return "";
    if (typeof link === "string") {
        const value = link.trim();
        if (!value) return "";
        try {
            return urlFormat(value as any) || value;
        } catch {
            return value;
        }
    }
    if (!record(link)) return "";
    if (typeof link.path === "string" && link.path) {
        try {
            const parsed = urlFormat(link as any);
            if (parsed) return parsed;
        } catch {
            // Fall through to legacy link strings.
        }
    }
    const nested = link.link;
    if (typeof nested === "string") {
        const value = nested.trim();
        if (!value) return "";
        if (/^(\/|https?:)/.test(value)) return value;
        try {
            const parsed = urlFormat(value as any);
            return parsed && parsed !== value ? parsed : "";
        } catch {
            return "";
        }
    }
    if (record(nested)) return memberLinkUrl(nested);
    if (typeof link.appLink === "string") return memberLinkUrl(link.appLink);
    return "";
}

export function memberConfig(type: string, value: unknown): Data {
    const data = parseDecorateModule(value);

    switch (type) {
        case "userInfo": {
            const signIn = object(data.signIn);
            if (signIn.show === undefined && data.showSignIn !== undefined) signIn.show = data.showSignIn;
            signIn.show = memberFlag(signIn.show, true);
            signIn.icon = picture(signIn.icon);
            data.signIn = signIn;

            const settings = object(data.settings);
            if (settings.show === undefined && data.showSettings !== undefined) settings.show = data.showSettings;
            settings.show = memberFlag(settings.show, true);
            settings.icon = picture(settings.icon);
            data.settings = settings;
            data.gradient = object(data.gradient);
            break;
        }
        case "userInfo3": {
            data.layoutStyle = layoutStyle(data.layoutStyle, [1, 2, 3, 4], 1);
            data.showEditIcon = memberFlag(data.showEditIcon, true);
            data.backgroundImageShow = memberFlag(data.backgroundImageShow, true);
            data.backgroundImage = picture(data.backgroundImage) || {};
            data.gradient = object(data.gradient);
            data.textColors = object(data.textColors);

            for (const field of ["signIn", "settings", "notification", "memberBar", "bottomArc"]) {
                const nested = object(data[field]);
                nested.show = memberFlag(nested.show, true);
                if (field === "signIn" || field === "settings" || field === "notification") nested.icon = picture(nested.icon);
                if (field === "memberBar") nested.waveImage = picture(nested.waveImage) || {};
                data[field] = nested;
            }

            const stats = object(data.stats);
            stats.show = memberFlag(stats.show, true);
            if (Array.isArray(stats.items)) {
                const items = records(stats.items).map(item => ({ ...item, show: memberFlag(item.show, true) }));
                if (items.length) stats.items = items;
                else delete stats.items;
            } else {
                delete stats.items;
            }
            data.stats = stats;
            break;
        }
        case "orderEntry":
            data.layoutStyle = layoutStyle(data.layoutStyle, [1, 2], 1);
            data.showTitle = memberFlag(data.showTitle, true);
            data.showAllOrders = memberFlag(data.showAllOrders, true);
            data.entryList = records(data.entryList);
            break;
        case "orderEntryV2":
            data.showTitle = memberFlag(data.showTitle, true);
            data.showMore = memberFlag(data.showMore, true);
            data.cardList = records(data.cardList);
            data.listItems = records(data.listItems);
            data.moduleStyle = object(data.moduleStyle);
            break;
        case "myWallet":
            data.layoutStyle = layoutStyle(data.layoutStyle, [1, 2], 1);
            data.walletIcon = picture(data.walletIcon);
            break;
        case "myWalletV2":
            data.items = records(data.items).map(item => ({ ...item, icon: picture(item.icon) }));
            break;
        case "adImage":
            data.pic = picture(data.pic);
            break;
        case "myService":
            data.layoutStyle = layoutStyle(data.layoutStyle, [1, 2], 1);
            data.iconRadius = Number.isFinite(Number(data.iconRadius)) ? Number(data.iconRadius) : 50;
            data.serviceList = records(data.serviceList);
            break;
        case "account":
            data.moduleTitle = typeof data.moduleTitle === "string" ? data.moduleTitle : "";
            data.accountList = records(data.accountList).map(item => ({
                ...item,
                isShow: item.isShow === undefined ? undefined : memberFlag(item.isShow, true)
            }));
            break;
    }

    return data;
}
