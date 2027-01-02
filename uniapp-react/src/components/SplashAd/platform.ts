import type { SplashConfig } from "../../../../shared/splash-ad/model";
import { getShellBridge } from "@/utils/nativeBridge";

export function splashPlatform(): keyof SplashConfig["platforms"] {
    if (process.env.TARO_ENV === "weapp") return "weapp";
    const bridge = getShellBridge();
    if (!bridge) return "h5";
    const os = bridge.getOsName?.()?.toLowerCase() || globalThis.navigator?.userAgent?.toLowerCase() || "";
    if (os.includes("android")) return "android";
    if (/ios|iphone|ipad|ipod/.test(os)) return "ios";
    return "h5";
}

export function splashEnabled(config: SplashConfig) {
    return !!config.state && config.platforms[splashPlatform()];
}
