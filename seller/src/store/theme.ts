import { defineStore } from "pinia";
import { ref } from "vue";

const DEFAULT_PRIMARY = "#3D5EFE";
const PRESET_COLORS: Record<string, string> = {
    blue: "#3D5EFE",
    red: "#f5222d",
    green: "#52c41a",
    orange: "#faad14",
    purple: "#722ed1"
};

function hexToRgb(hex: string): [number, number, number] {
    const value = hex.replace("#", "");
    return [parseInt(value.substring(0, 2), 16), parseInt(value.substring(2, 4), 16), parseInt(value.substring(4, 6), 16)];
}
function rgbToHex(r: number, g: number, b: number): string {
    const part = (n: number) => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, "0");
    return `#${part(r)}${part(g)}${part(b)}`;
}
function lighten(hex: string, ratio: number): string {
    const [r, g, b] = hexToRgb(hex);
    return rgbToHex(r + (255 - r) * ratio, g + (255 - g) * ratio, b + (255 - b) * ratio);
}
function darken(hex: string, ratio: number): string {
    const [r, g, b] = hexToRgb(hex);
    return rgbToHex(r * (1 - ratio), g * (1 - ratio), b * (1 - ratio));
}

const BASE_VARS: Record<string, string> = {
    "--main-font-size": "28rpx",
    "--vice-font-size": "24rpx",
    "--main-font-color": "#333333",
    "--vice-font-color": "#999999",
    "--radius": "8rpx"
};

function deriveTheme(primary: string): Record<string, string> {
    const vice = lighten(primary, 0.25);
    const tagText = darken(primary, 0.15);
    const tagBg = lighten(primary, 0.92);
    const border = lighten(primary, 0.8);
    return {
        "--general": primary,
        "--main-bg": primary,
        "--main-bg-gradient": primary,
        "--main-text": "#ffffff",
        "--vice-bg": vice,
        "--vice-text": "#ffffff",
        "--icon": primary,
        "--price": primary,
        "--tag-text": tagText,
        "--tag-bg": tagBg,
        "--primary-light": lighten(primary, 0.3),
        "--primary-dark": darken(primary, 0.2),
        "--ump-main-bg": primary,
        "--ump-main-text": "#ffffff",
        "--ump-vice-bg": vice,
        "--ump-vice-text": "#ffffff",
        "--ump-icon": primary,
        "--ump-price": primary,
        "--ump-tag-text": tagText,
        "--ump-tag-bg": tagBg,
        "--ump-coupon-bg": tagBg,
        "--ump-border": border,
        "--ump-start-bg": lighten(primary, 0.2),
        "--ump-end-bg": darken(primary, 0.1),
        ...BASE_VARS
    };
}

export const useThemeStore = defineStore("theme", () => {
    const themeId = ref(0);
    const themeStyle = ref<Record<string, string>>({});
    const cached = uni.getStorageSync("themeStyle");
    if (cached && typeof cached === "object") themeStyle.value = cached;

    function hexToRgba(hex: string, alpha = 1): string {
        const value = hex.replace("#", "");
        return `rgb(${parseInt(value.substring(0, 2), 16)}, ${parseInt(value.substring(2, 4), 16)}, ${parseInt(value.substring(4, 6), 16)}, ${alpha})`;
    }

    function applyPrimaryColor(color?: string) {
        const primary = color ? (color in PRESET_COLORS ? PRESET_COLORS[color] : color.startsWith("#") ? color : DEFAULT_PRIMARY) : DEFAULT_PRIMARY;
        const derived = deriveTheme(primary);
        if (Object.keys(themeStyle.value).length === 0 || themeStyle.value["--general"] !== derived["--general"]) {
            themeStyle.value = derived;
        }
        uni.setStorageSync("themeStyle", derived);
    }

    return { themeId, themeStyle, hexToRgba, applyPrimaryColor };
});
