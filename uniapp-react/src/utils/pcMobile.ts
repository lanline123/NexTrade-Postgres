import { useConfigStore } from "@/store/config";
import { isDesktopBrowser } from "@/utils";

/** 只依赖 location 的三字段，便于对重定向 URL 做纯函数单测。 */
export interface PcMobileLocation {
    href: string;
    pathname: string;
    search: string;
}

/**
 * 是否位于 iframe 中。pcMobile 会在 iframe 里嵌回移动端 H5，
 * 因此 iframe 内必须停止 PC 检测，否则会无限重定向。
 */
export function isInIframe(win: { self: unknown; top: unknown } = window): boolean {
    try {
        return win.self !== win.top;
    } catch {
        return true;
    }
}

/**
 * 生成 PC 端移动预览壳地址（对齐 Java App.vue handlerToPcMobile）：
 * - 非 iframe、非 pages/im 白名单、非 pcMobile 自身；
 * - 去掉 H5 部署前缀 /mobile，根路径归一为 "/"；
 * - 原查询参数保留（如商品 id），path 固定放第一位；
 * - pcDomain 取运行时配置，缺省回落当前 origin。
 *
 * 例：https://shop.recy.cc/mobile/pages/product/index?id=1539
 *  -> https://shop.recy.cc/pcMobile?path=/pages/product/index&id=1539
 * 例：https://shop.recy.cc/mobile/
 *  -> https://shop.recy.cc/pcMobile?path=/
 */
export function resolvePcMobileUrl(
    location: PcMobileLocation,
    runtimeOrigin: string,
    pcDomain?: string | null
): string | null {
    if (!location) return null;
    if (location.href.includes("pages/im")) return null;
    let pathname = location.pathname || "/";
    if (pathname.startsWith("/pcMobile") || pathname.startsWith("/pc-mobile")) return null;
    if (pathname === "/mobile" || pathname.startsWith("/mobile/")) {
        pathname = pathname.slice("/mobile".length);
    }
    if (!pathname) pathname = "/";
    if (!pathname.startsWith("/")) pathname = `/${pathname}`;

    const params = new URLSearchParams(location.search || "");
    // 不把旧的包裹参数继续嵌套进新壳地址。
    params.delete("path");
    params.delete("src");
    const rest = params.toString();
    const domain = (pcDomain?.trim() || runtimeOrigin).replace(/\/+$/, "");
    // 保留路径中的 / 提高可读性，其余字符正常编码。
    const encodedPath = encodeURIComponent(pathname).replace(/%2F/gi, "/");
    return `${domain}/pcMobile?path=${encodedPath}${rest ? `&${rest}` : ""}`;
}

/**
 * 是否执行 PC → pcMobile 重定向。
 * 仅 H5 生产运行、桌面浏览器、非 iframe 时启用；开发模式保留直接调试移动端的能力。
 * 与 Java 原版不同，此处不依赖 isDemo 开关：只要 PC 直接打开移动端就进入 PC 预览壳。
 */
export function shouldRedirectDesktop(
    taroonEnv: string | undefined = process.env.TARO_ENV,
    nodeEnv: string | undefined = process.env.NODE_ENV
): boolean {
    if (taroonEnv !== "h5") return false;
    if (nodeEnv === "development") return false;
    if (typeof window === "undefined") return false;
    if (isInIframe(window)) return false;
    return isDesktopBrowser();
}

/**
 * 桌面访问移动端时等待基础配置取 pcDomain，再整页 replace 到 pcMobile。
 * 配置失败仍使用当前 origin 兜底，不阻塞跳转。
 */
export async function redirectDesktopBrowser(): Promise<boolean> {
    if (!shouldRedirectDesktop()) return false;
    try {
        await useConfigStore.getState().getBaseConfigData();
    } catch {
        // 配置不可用时仍按当前域名兜底，由 pcMobile 壳处理后续预览。
    }
    const pcDomain = useConfigStore.getState().baseInfo.pcDomain;
    const url = resolvePcMobileUrl(window.location, window.location.origin, pcDomain);
    if (!url) return false;
    window.location.replace(url);
    return true;
}
