import { forwardRef, useImperativeHandle, useState } from "react";
import Taro from "@tarojs/taro";
import { ScrollView, Text, View } from "@tarojs/components";
import TigPopup from "@/components/tig/tig-popup/TigPopup";

import { currentCurrencyLabel } from "@/components/mainHeader/langEntry";
import TigSelectCurrency from "@/components/tig/tig-select-currency/TigSelectCurrency";
import { useConfigStore } from "@/store/config";
import { useCurrencyStore } from "@/store/currency";
import { useI18nStore } from "@/store/i18n";
import { currFullPath } from "@/utils";
import { t } from "@/utils/i18n";

import "./TigSelectLang.scss";

export interface TigSelectLangRef {
    handleclickLang: () => void;
}

interface Props {
    /** 是否渲染默认地球图标触发器（旧 :show-lang-btn，banner 模块自绘触发器时传 false） */
    showLangBtn?: boolean;
    /** 自定义触发器（旧 slot） */
    children?: React.ReactNode;
}

/**
 * 跨境语言/货币切换弹层（自旧 components/tig/tig-select-lang/tig-select-lang.vue 逐行移植）
 * - 默认触发器：地球图标（showLangBtn=false 时由外部经 ref 调 handleclickLang）
 * - 语言弹层：底部弹窗（z-index 9999、50vh），单选列表立即切换并 reLaunch
 * - 底部货币栏：当前货币 + 去切换 → tig-select-currency 单选列表弹层（88vh）
 * - 旧 up-radio-group active-color="var(--general)"：旧项目未定义该变量，此处落到 NutUI 品牌色
 */
const TigSelectLang = forwardRef<TigSelectLangRef, Props>(function TigSelectLang({ showLangBtn = true, children }, ref) {
    const langList = useI18nStore((s) => s.langList);
    const langCode = useI18nStore((s) => s.langCode);
    const getLangData = useI18nStore((s) => s.getLangData);

    const currentCurrencyData = useCurrencyStore((s) => s.currentCurrencyData);

    const getBaseConfigData = useConfigStore((s) => s.getBaseConfigData);
    const setHomeDecorateData = useConfigStore((s) => s.setHomeDecorateData);

    const [show, setShow] = useState(false);
    const [showCurrency, setShowCurrency] = useState(false);

    useImperativeHandle(ref, () => ({
        handleclickLang: () => setShow(true)
    }));

    const reload = () => {
        const page = currFullPath();
        // 旧 uni $page.fullPath 带前导斜杠；Taro router.path 不带，这里补齐
        Taro.reLaunch({
            url: page && !page.startsWith("/") ? `/${page}` : page
        });
    };

    /** 旧 handleChange：选中即切换语言包 → 刷新基础配置 → reLaunch（无确认按钮） */
    const handleChange = async (val: string) => {
        setShow(false);
        const shouldReload = await getLangData(val, { clearLocaleGuard: true });
        if (!shouldReload) return;
        setHomeDecorateData(null as any);
        await getBaseConfigData();
        reload();
    };

    /** 旧 handleclickCurrency：先关语言弹层，nextTick 后开货币弹层 */
    const handleclickCurrency = () => {
        setShow(false);
        setTimeout(() => {
            setShowCurrency(true);
        }, 100);
    };

    return (
        <View className="tig-select-lang">
            {showLangBtn && (
                <View className="lang-box" onClick={() => setShow(true)}>
                    {children || (
                        <View className="lang-icon-box">
                            <View className="iconfont-h5 icon-diqiu">
                                <Text className="iconfont-h5 icon-sanjiaoright" />
                            </View>
                        </View>
                    )}
                </View>
            )}

            {/* 旧 tig-popup v-model:show :z-index="9999"（bottom/round/#fff/closeable）→ NutUI Popup */}
            <TigPopup
                visible={show}
                position="bottom"
                zIndex={9999}
                round
                closeable
                onClose={() => setShow(false)}
                style={{ backgroundColor: "#fff" } as React.CSSProperties}
            >
                <View className="tig-tig-select-lang-tig-select-lang-lang-content">
                    <View className="lang-list">
                        <View className="lang-title">{t("选择语言")}</View>
                        {/* 旧 up-radio-group placement="column" icon-placement="right" → 自绘单选列表（label 左 / 圆点右） */}
                        <ScrollView scrollY className="lang-scroll">
                            <View className="lang-list-content">
                                {langList.map((item) => (
                                    <View className="lang-item" key={item.id}>
                                        <View
                                            className={`lang-radio${item.localeCode === langCode ? " active" : ""}`}
                                            onClick={() => void handleChange(item.localeCode)}
                                        >
                                            <Text className="lang-radio__label">{item.language + " - " + item.localeCode}</Text>
                                            <View className="lang-radio__icon" />
                                        </View>
                                    </View>
                                ))}
                            </View>
                        </ScrollView>
                    </View>
                    {/* 货币栏【原版有·v5.8.67】：货币未初始化（symbol/name 空）整栏不渲染 */}
                    {currentCurrencyLabel(currentCurrencyData ?? {}) ? (
                        <View className="currency-box" onClick={handleclickCurrency}>
                            {t("当前货币")}
                            <Text className="currency-box-unit">{currentCurrencyLabel(currentCurrencyData ?? {})}</Text>
                            <Text className="currency-box-text">{t("去切换")}</Text>
                        </View>
                    ) : null}
                </View>
            </TigPopup>

            {/* 旧 <tig-select-currency v-model:show="showCurrency" />：88vh 单选列表 + 保存 */}
            <TigSelectCurrency show={showCurrency} onUpdateShow={setShowCurrency} />
        </View>
    );
});

export default TigSelectLang;
