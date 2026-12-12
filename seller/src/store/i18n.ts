import { defineStore } from "pinia";
import { ref } from "vue";
import request from "@/utils/request";
import i18n from "@/i18n";

// 语言 store：译文远程下发（getLocales/getDefaultLocale/getLocaleTranslations），中文作 key，缓存 localeLang/langCode
export const useI18nStore = defineStore("i18n", () => {
    const langList = ref<any[]>([]);
    const { locale, setLocaleMessage } = i18n.global as any;
    const cached = ref<any>(uni.getStorageSync("localeLang") || null);
    const langCode = ref<string>(uni.getStorageSync("langCode") || "");

    function applyLangCode(code: string) {
        langCode.value = code;
        uni.setStorageSync("langCode", code);
        uni.setLocale(code);
        if (code === "zh") uni.setLocale("zh-Hans");
        uni.setLocale("zh-Hans");
    }
    function applyTranslations(code: string, messages: any) {
        locale.value = code;
        setLocaleMessage(code, messages);
        uni.setStorageSync("localeLang", { langData: messages, localeCode: code });
    }

    async function getLangData(code: string) {
        try {
            const messages = await request({ url: "common/i18n/getLocaleTranslations?localeCode=" + code, method: "get" });
            applyLangCode(code);
            applyTranslations(code, messages);
        } catch {}
    }
    async function getDefaultLangConfig() {
        try {
            const uniLocale = uni.getLocale();
            const data = await request({ url: "common/i18n/getDefaultLocale?code=" + uniLocale, method: "get" });
            await getLangData(data.localeCode);
        } catch {}
    }
    async function getLangListData() {
        try {
            langList.value = await request({ url: "common/i18n/getLocales", method: "get" });
        } catch {}
    }
    async function init() {
        if (langCode.value) await getLangData(langCode.value);
        else await getDefaultLangConfig();
    }
    function isCache(): boolean {
        if (!(cached.value && cached.value.localeCode && cached.value.langData)) return false;
        applyLangCode(cached.value.localeCode);
        applyTranslations(cached.value.localeCode, cached.value.langData);
        return true;
    }

    return { langList, langCode, getLangData, getLangListData, getDefaultLangConfig, init, isCache };
});
