import { createI18n } from "vue-i18n";
import messages from "@/locale/index";

const i18n = createI18n({
    legacy: false,
    fallbackLocale: "zh",
    globalInjection: true,
    missing: (locale: string, key: string) => key,
    missingWarn: false,
    fallbackWarn: false,
    silentTranslationWarn: true,
    silentFallbackWarn: true,
    messages
});

export default i18n;
