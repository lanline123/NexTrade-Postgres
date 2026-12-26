'use client';

/**
 * 头部语言/货币切换（源码：view/pc/components/locate/LanguageChangeNew.vue）
 *
 * 与源码对齐：
 * - 触发区 .lang-box(.white)（语言图标 + 当前语言/localeCode + 箭头，hover 展开，hideAfter 200ms）
 * - 弹层 CommonPopover（width 254 / padding 20 / 指定阴影）：
 *   语言区 .common-title「语言」+ .lang-list/.lang-item（radio）
 *   货币区 .common-title「货币」+ 与语言区同构的 .lang-list 单选列表（点选即切换）
 * - 语言切换：有独立域名 → 直接跳该域名；否则写语言 Cookie + 清 cacheLang，
 *   并跳当前页的语言前缀路径（en → /en/...，默认语言 → 无前缀），无前缀变化才整页刷新
 * - 监听 storage.cacheLang 变化整页刷新（1s 内去重）
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Down from '@icon-park/react/es/icons/Down';

/** 语言入口图标：细线地球（内联 SVG，替代原 icon-park 翻译图标，线条更简洁） */
function GlobeIcon({ size = 17 }: { size?: number }) {
  return (
    <svg
      className="language"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3a13.5 13.5 0 0 1 0 18" />
      <path d="M12 3a13.5 13.5 0 0 0 0 18" />
    </svg>
  );
}
import { localizedPath, normalizeLocale, splitLocalePrefix, writeLocaleCookie } from '@/i18n';
import { currencyCodeFrom } from '@/lib/currency';
import { readHeaderBootstrap } from '@/lib/header-bootstrap';
import { currencyCodeForLocale, findCurrencyByCode } from '@/lib/locale-geo';
import type { HeaderBootstrapCurrency, HeaderBootstrapLocale } from '@/lib/header-bootstrap';

interface LocaleItem {
  id?: number;
  localeCode: string;
  language: string;
  isEnabled?: number;
  isDefault?: number;
  /** 该语言的独立域名，不含协议与端口；未配置时为空串 */
  domain?: string;
}

interface CurrencyItem {
  id: number;
  isDefault: number;
  name: string;
  rate?: string;
  symbol: string;
}

const HIDE_DELAY_MS = 200;
const CURRENCY_COOKIE = 'currentCurrencyData';
const CURRENT_LANGUAGE_COOKIE = 'currentLanguage';

function readCookie(name: string): string {
  if (typeof document === 'undefined') return '';
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? match[1] : '';
}

function readCurrencyCookie(): CurrencyItem | null {
  const raw = readCookie(CURRENCY_COOKIE);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as CurrencyItem;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeCurrencyCookie(currency: CurrencyItem): void {
  const value = encodeURIComponent(JSON.stringify(currency));
  document.cookie = `${CURRENCY_COOKIE}=${value}; path=/; max-age=31536000; SameSite=Lax`;
}

function writePlainCookie(name: string, value: string): void {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; SameSite=Lax`;
}

export default function PcLocaleSelect({
  isWhite = false,
  langLabelMode = 'language',
  className = '',
  showLang = true,
  showCurrency = true,
  initialLocales,
  initialCurrencies,
}: {
  isWhite?: boolean;
  langLabelMode?: 'language' | 'localeCode';
  className?: string;
  showLang?: boolean;
  showCurrency?: boolean;
  /** 服务端预取的语言/货币列表：首屏 SSR 即渲染，避免比其他头部模块晚出现 */
  initialLocales?: HeaderBootstrapLocale[];
  initialCurrencies?: HeaderBootstrapCurrency[];
}) {
  const { i18n, t } = useTranslation();
  const initialEnabledLocales = (initialLocales || []).filter(
    (item) => item.isEnabled === undefined || Number(item.isEnabled) !== 0,
  );
  const [locales, setLocales] = useState<LocaleItem[]>(initialEnabledLocales);
  const [currencies, setCurrencies] = useState<CurrencyItem[]>(initialCurrencies || []);
  const [currency, setCurrency] = useState<CurrencyItem | null>(() => {
    const list = initialCurrencies || [];
    return list.find((item) => item.isDefault === 1) || list[0] || null;
  });
  const [code, setCode] = useState(() => {
    const current = initialEnabledLocales.find((item) => item.isDefault === 1) || initialEnabledLocales[0];
    return current?.localeCode || '';
  });
  const [open, setOpen] = useState(false);

  const timerRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const applyLocales = (list: LocaleItem[]) => {
      const enabled = list.filter((item) => item.isEnabled === undefined || Number(item.isEnabled) !== 0);
      setLocales(enabled);
      const fromCookie = readCookie('locale') || readCookie('X-Locale-Code');
      const current = enabled.find((item) => item.localeCode === fromCookie)
        || enabled.find((item) => item.isDefault === 1)
        || enabled[0];
      if (current) setCode(current.localeCode);
    };

    const applyCurrencies = (list: CurrencyItem[]) => {
      setCurrencies(list);
      const stored = readCurrencyCookie();
      const current = (stored && list.find((item) => item.id === stored.id)) || list.find((item) => item.isDefault === 1) || list[0] || null;
      setCurrency(current);
    };

    // 语言/货币随 layout 服务端预取并作为 props 注入，挂载即按 Cookie 校正，不再等客户端请求返回
    const bootstrap = readHeaderBootstrap();
    const localeSource = initialLocales?.length ? initialLocales : bootstrap?.locales;
    const currencySource = initialCurrencies?.length ? initialCurrencies : bootstrap?.currencies;

    if (localeSource?.length) {
      applyLocales(localeSource);
    } else {
      fetch('/api/common/i18n/getLocales')
        .then((response) => response.json())
        .then((json) => applyLocales(Array.isArray(json?.data) ? json.data : []))
        .catch(() => undefined);
    }

    if (currencySource?.length) {
      applyCurrencies(currencySource);
    } else {
      fetch('/api/common/currency/getCurrency')
        .then((response) => response.json())
        .then((json) => applyCurrencies(Array.isArray(json?.data) ? json.data : []))
        .catch(() => undefined);
    }
  }, [initialCurrencies, initialLocales]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  // storage.cacheLang 变化 → 整页刷新（1s 内去重，对齐源码 handleStorageChange）
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'cacheLang') return;
      const now = Date.now();
      const holder = window as Window & { __lang_reload_at?: number };
      if (holder.__lang_reload_at && now - holder.__lang_reload_at < 1000) return;
      holder.__lang_reload_at = now;
      window.location.reload();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const currentLanguageText = useMemo(() => {
    const activeLocale = String(code || '');
    if (langLabelMode === 'localeCode') return activeLocale ? activeLocale.toUpperCase() : readCookie(CURRENT_LANGUAGE_COOKIE);
    const matched = locales.find((item) => item.localeCode === activeLocale);
    return matched?.language || activeLocale.toUpperCase();
  }, [code, langLabelMode, locales]);

  const changeLocale = useCallback(
    (localeCode: string) => {
      if (!localeCode) return;
      if (localeCode === code) {
        setOpen(false);
        return;
      }
      const currentLang = locales.find((item) => item.localeCode === localeCode);
      const targetDomain = String(currentLang?.domain || '').trim();
      if (targetDomain) {
        // 源码：有独立域名时不写当前域 Cookie，直接跳目标域名（由目标站自行判定语言）
        const { protocol, pathname, search, hash } = window.location;
        window.location.href = `${protocol}//${targetDomain}${pathname}${search}${hash}`;
        return;
      }
      // 语言联动货币：按目标语言的默认币种在后台货币列表里找对应条目，
      // 找到且与当前不同才改（列表里没有该币种时不动货币）。
      const linkedCurrency = findCurrencyByCode(currencies, currencyCodeForLocale(localeCode));
      if (linkedCurrency && linkedCurrency.id !== currency?.id) {
        writeCurrencyCookie(linkedCurrency);
        setCurrency(linkedCurrency);
      }
      const next = normalizeLocale(localeCode);
      writeLocaleCookie(next);
      writePlainCookie(CURRENT_LANGUAGE_COOKIE, currentLang?.language || localeCode.toUpperCase());
      try {
        localStorage.removeItem('cacheLang');
      } catch {
        /* ignore */
      }
      setCode(localeCode);
      void i18n.changeLanguage(next);
      setOpen(false);
      // URL 级语言路由：切到有前缀的语言跳当前页的 /en 路径、切回默认语言跳无前缀路径
      // （SEO canonical/hreflang 与用户所见 URL 一致）；无前缀变化时保持原地刷新。
      const barePath = splitLocalePrefix(window.location.pathname).path;
      const targetPath = localizedPath(barePath, next);
      if (targetPath !== window.location.pathname) {
        window.location.href = `${targetPath}${window.location.search}${window.location.hash}`;
      } else {
        window.location.reload();
      }
    },
    [code, i18n, locales, currencies, currency],
  );

  const changeCurrency = useCallback(
    (currencyId: number) => {
      const next = currencies.find((item) => item.id === currencyId);
      if (!next) return;
      writeCurrencyCookie(next);
      setCurrency(next);
      window.location.reload();
    },
    [currencies],
  );

  const cancelClose = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
  };
  const scheduleClose = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, HIDE_DELAY_MS);
  };

  // 货币独立入口的触发标签：符号 + ISO 代码（如 ￥ CNY），与语言入口的代码式标签保持一致的紧凑形态
  const currencyTriggerText = currency ? `${currency.symbol} ${currencyCodeFrom(currency.name, currency.symbol)}` : '';

  const languageLabel = /^zh(?:[-_]cn)?$/i.test(code) ? '中文' : currentLanguageText;
  const combinedLabel = [languageLabel, showCurrency && currency ? currencyCodeFrom(currency.name, currency.symbol) : '']
    .filter(Boolean).join(' / ');
  const supportedContent = showLang ? locales.length > 1 || (showCurrency && currencies.length > 0) : showCurrency && currencies.length > 0;
  if (!supportedContent) return null;

  return (
    <div
      ref={containerRef}
      className={`lang-box${isWhite ? ' white' : ''}${className ? ` ${className}` : ''}`}
      onMouseEnter={() => {
        cancelClose();
        setOpen(true);
      }}
      onMouseLeave={scheduleClose}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) scheduleClose(); }}
      onKeyDown={event => {
        if (event.key === 'Escape') { containerRef.current?.querySelector('button')?.focus(); setOpen(false); }
      }}
    >
      <button type="button" className="lang-box-trigger" aria-expanded={open}
        onClick={() => { cancelClose(); setOpen(true); }}
        style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}
      >
        {showLang ? (
          <>
            <GlobeIcon />
            <span className="lang-text">{combinedLabel}</span>
          </>
        ) : (
          <span className="lang-text">{currencyTriggerText}</span>
        )}
        <Down className={`arrow${open ? ' rotate' : ''}`} size={14} />
      </button>

      {open ? (
        <div className="pc-locale-popover">
          {showLang && locales.length > 0 ? (
            <>
              <div className="common-title">{t('语言')}</div>
              <div className={`lang-list${showCurrency ? '' : ' show-lang'}`}>
                {locales.map((item) => (
                  <label key={item.localeCode} className="lang-item">
                    <input
                      type="radio"
                      name="pc-locale"
                      value={item.localeCode}
                      checked={item.localeCode === code}
                      onChange={() => changeLocale(item.localeCode)}
                    />
                    <span className="lang-label">
                      {item.language} - {item.localeCode.toUpperCase()}
                    </span>
                  </label>
                ))}
              </div>
            </>
          ) : null}

          {showCurrency && currencies.length > 0 ? (
            <>
              <div className="common-title">{t('货币')}</div>
              {/* 货币直接平铺为单选列表（与语言区一致），点选即切换，不再经「更改货币 → 下拉」两步 */}
              <div className="lang-list">
                {currencies.map((item) => (
                  <label key={item.id} className="lang-item">
                    <input
                      type="radio"
                      name="pc-currency"
                      value={item.id}
                      checked={item.id === currency?.id}
                      onChange={() => changeCurrency(item.id)}
                    />
                    <span className="lang-label">
                      {t(item.name || '')} - {item.symbol}
                    </span>
                  </label>
                ))}
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
