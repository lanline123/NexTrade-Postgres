import { createContext } from "react";

/**
 * H5 语言/币种入口显隐判定【原版有·v5.8.67】
 * 口径以 v6 测试为准（mainHeader langEntry.test.ts / tig-select-lang currencyEntry.test.ts）：
 * - 入口存在性：跨境且（语言 > 1 或币种 > 1）；只有多币种同样显示，双单/非跨境全不渲染；
 * - 顶部图标：仅 showLang 开启的页面（首页）显示，抽屉行不受 showLang 限制恒可用；
 * - 去重：顶部入口优先，装修模块（banner/catNav）自有入口让位。
 */

export interface LangEntryInput {
    overseas: boolean;
    langCount: number;
    currencyCount: number;
}

/** 入口存在性：顶部图标、抽屉行与选择弹层挂载的共同门 */
export const hasLangEntry = ({ overseas, langCount, currencyCount }: LangEntryInput): boolean =>
    overseas && (langCount > 1 || currencyCount > 1);

/** 顶部地球图标：showLang（仅首页开启）且入口存在 */
export const showHeaderLangIcon = ({ showLang, ...rest }: LangEntryInput & { showLang: boolean }): boolean =>
    showLang && hasLangEntry(rest);

/** 装修模块自有语言入口：跨境且顶部入口未占位时才显示（去重，顶部优先） */
export const showModuleLangEntry = ({
    overseas,
    hasHeaderLangEntry
}: {
    overseas: boolean;
    hasHeaderLangEntry: boolean;
}): boolean => overseas && !hasHeaderLangEntry;

/** 语言弹层底部货币栏文案：货币未初始化（symbol/name 空）返回空串，调用方据此不渲染整栏 */
export const currentCurrencyLabel = ({ symbol, name }: { symbol?: string; name?: string }): string =>
    symbol && name ? `${symbol}-${name}` : "";

/**
 * 顶部语言入口占位信号（对应 v6 provide/inject "hasHeaderLangEntry"，默认 false）。
 * 首页以与 MainHeader 相同的判定函数算出顶部图标此刻是否可见并下发；
 * 无 Provider 的页面（自定义页/店铺页等）默认 false，模块入口行为与现状一致。
 */
export const HeaderLangEntryContext = createContext<boolean>(false);
