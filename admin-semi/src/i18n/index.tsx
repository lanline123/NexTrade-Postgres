import React, { useCallback, useEffect, useMemo, type ReactNode } from 'react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next, useTranslation } from 'react-i18next';
import { ConfigProvider } from '@douyinfe/semi-ui';
import {
  DEFAULT_LOCALE,
  FALLBACK_LOCALE,
  getLocaleDefinition,
  getSemiLocale,
  normalizeLocale,
  type LocaleCode,
} from './config';
import { ensureTranslation } from './loader';

export type Locale = LocaleCode;

i18n.use(initReactI18next).init({
  resources: {},
  lng: DEFAULT_LOCALE,
  fallbackLng: [FALLBACK_LOCALE, DEFAULT_LOCALE],
  initAsync: false,
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false, prefix: '{', suffix: '}' },
  returnNull: false,
  react: { useSuspense: false },
});

let localeChannel: BroadcastChannel | null = null;
if (typeof BroadcastChannel !== 'undefined') {
  localeChannel = new BroadcastChannel('app-locale-sync');
}

function resolveInitialLocale(): LocaleCode {
  try {
    const saved = localStorage.getItem('app-locale');
    if (saved) return normalizeLocale(saved);
  } catch {
    // ignore storage failure
  }
  if (typeof navigator !== 'undefined') {
    return normalizeLocale(navigator.languages?.[0] || navigator.language);
  }
  return DEFAULT_LOCALE;
}

function applyLocaleAttributes(code: LocaleCode): void {
  const definition = getLocaleDefinition(code);
  document.documentElement.setAttribute('lang', definition.intl);
  document.documentElement.setAttribute('dir', definition.dir);
}

/** 空闲时段执行（语言 fallback 包等非关键资源补齐用）；无 requestIdleCallback 时降级为延时定时器。 */
function scheduleIdleTask(task: () => void): void {
  const idleWindow = window as unknown as {
    requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  };
  if (typeof idleWindow.requestIdleCallback === 'function') {
    idleWindow.requestIdleCallback(task, { timeout: 4000 });
  } else {
    window.setTimeout(task, 2000);
  }
}

async function activateLocale(code: LocaleCode): Promise<LocaleCode> {
  const normalized = normalizeLocale(code);
  // 首屏治理（2026-12-10）：语言包加载失败（网络异常等）时回落默认语言，
  // 绝不向上抛错——Provider 已改为不等包先渲染（见 I18nProvider），失败时
  // 保持默认语言渲染即可，不白屏、不卡死。
  let loaded = false;
  try {
    loaded = await ensureTranslation(i18n, normalized);
  } catch {
    loaded = false;
  }
  const target = loaded ? normalized : DEFAULT_LOCALE;
  if (target === DEFAULT_LOCALE) {
    try {
      await ensureTranslation(i18n, DEFAULT_LOCALE);
    } catch {
      // 默认包也失败时 t() 回显中文 key 本身即正确文案，渲染不中断
    }
  }
  await i18n.changeLanguage(target);
  applyLocaleAttributes(target);
  if (target !== DEFAULT_LOCALE) {
    // fallback 默认包只作缺词兜底，不占启动关键窗口：改到浏览器空闲时段
    // 再补齐（2026-12-10；此前激活后立即后台下载 689KB 的 zh 包与首屏抢带宽）。
    scheduleIdleTask(() => {
      void ensureTranslation(i18n, DEFAULT_LOCALE).catch(() => undefined);
    });
  }
  return target;
}

export async function setLocale(next: LocaleCode): Promise<void> {
  const target = await activateLocale(next);
  try {
    localStorage.setItem('app-locale', target);
  } catch {
    // ignore storage failure
  }
  localeChannel?.postMessage(target);
}

export function getCurrentLocale(): LocaleCode {
  return normalizeLocale(i18n.language);
}

export function I18nProvider({ children }: { children: ReactNode }) {
  // 首屏治理（2026-12-10，用户新定案，推翻 2026-12-09「非默认语言等当前包
  // 才渲染」的 ready 门）：全语言立即渲染，不再等任何语言包。非默认语言
  // 首访先以默认语言渲染（全站文案以中文为 key，资源未到时 t() 回显 key
  // 本身即正确中文，登录页同样立即可见）；目标语言包在下方 effect 中异步
  // 加载，到达后经 activateLocale 的 changeLanguage 整页一次切换，Semi
  // locale 由 LocaleShell 随 useI18n 的 locale 同步切换。包加载失败时
  // activateLocale 回落默认语言，保持已渲染的默认语言界面，不白屏。
  // 中文用户路径与 2026-12-09 口径一致（先渲染、zh 包后台补齐渲染）。
  useEffect(() => {
    let cancelled = false;
    const bootstrap = async () => {
      const initial = resolveInitialLocale();
      const target = await activateLocale(initial);
      if (cancelled) return;
      try {
        if (target !== initial) localStorage.setItem('app-locale', target);
      } catch {
        // ignore storage failure
      }
    };
    void bootstrap();

    if (localeChannel) {
      localeChannel.onmessage = async (event: MessageEvent<LocaleCode>) => {
        if (typeof event.data !== 'string') return;
        const target = await activateLocale(event.data);
        try {
          localStorage.setItem('app-locale', target);
        } catch {
          // ignore storage failure
        }
      };
    }

    return () => {
      cancelled = true;
      if (localeChannel) localeChannel.onmessage = null;
    };
  }, []);

  return (
    <I18nextProvider i18n={i18n}>
      <LocaleShell>{children}</LocaleShell>
    </I18nextProvider>
  );
}

function LocaleShell({ children }: { children: ReactNode }) {
  const { locale } = useI18n();
  return <ConfigProvider locale={getSemiLocale(locale) as never}>{children}</ConfigProvider>;
}

export function useI18n() {
  const { t, i18n: instance } = useTranslation();
  const locale = normalizeLocale(instance.language);
  const translate = useCallback(
    (key: string, params?: Record<string, string | number>) => t(key, params) as string,
    [t],
  );
  return useMemo(
    () => ({
      locale,
      dir: getLocaleDefinition(locale).dir,
      setLocale,
      t: translate,
    }),
    [locale, translate],
  );
}

export default i18n;
