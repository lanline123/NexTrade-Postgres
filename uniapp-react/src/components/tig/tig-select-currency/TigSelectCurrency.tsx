import { useEffect, useMemo, useState } from "react";
import Taro from "@tarojs/taro";
import { ScrollView, Text, View } from "@tarojs/components";

import TigButton2 from "@/components/tig/tig-button2/TigButton2";
import TigPopup from "@/components/tig/tig-popup/TigPopup";
import { useCurrencyStore } from "@/store/currency";
import { currFullPath } from "@/utils";
import { t } from "@/utils/i18n";

import "./TigSelectCurrency.scss";

interface Props {
    /** 是否显示（旧 v-model:show） */
    show?: boolean;
    onUpdateShow?: (show: boolean) => void;
}

/**
 * 货币选择弹层（自旧 components/tig/tig-select-currency/tig-select-currency.vue 移植）
 * 单选列表（icon 在左）+ 保存按钮，保存后写入当前货币并重新打开当前页。
 * 每次打开都从当前货币开始选，未保存的选择不保留。
 */
export default function TigSelectCurrency({ show = false, onUpdateShow }: Props) {
    const currencyList = useCurrencyStore((s) => s.currencyList);
    const currentCurrencyData = useCurrencyStore((s) => s.currentCurrencyData);
    const setDefaultData = useCurrencyStore((s) => s.setDefaultData);

    const [selectedCurrency, setSelectedCurrency] = useState<number | undefined>(currentCurrencyData?.id);

    useEffect(() => {
        if (show) setSelectedCurrency(currentCurrencyData?.id);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [show]);

    const columns = useMemo(
        () =>
            currencyList.map((item) => ({
                ...item,
                label: item.symbol + " - " + (item.name ? t(item.name) : "")
            })),
        [currencyList]
    );

    const handleConfirm = () => {
        const target = currencyList.find((item) => item.id == selectedCurrency);
        if (!target) return;
        setDefaultData(target);
        onUpdateShow?.(false);
        const page = currFullPath();
        Taro.reLaunch({
            url: page && !page.startsWith("/") ? `/${page}` : page
        });
    };

    return (
        <TigPopup show={show} zIndex={9999} onUpdateShow={onUpdateShow} onClose={() => onUpdateShow?.(false)}>
            <View className="tig-select-currency__content">
                <View className="tig-select-currency__title">{t("货币")}</View>
                <ScrollView scrollY className="tig-select-currency__scroll">
                    <View className="tig-select-currency__list">
                        {columns.map((item) => (
                            <View key={item.id} className="tig-select-currency__item" onClick={() => setSelectedCurrency(Number(item.id))}>
                                <View
                                    className={`tig-select-currency__radio${item.id == selectedCurrency ? " active" : ""}`}
                                >
                                    {item.id == selectedCurrency ? <View className="tig-select-currency__radio-dot" /> : null}
                                </View>
                                <Text className="tig-select-currency__label">{item.label}</Text>
                            </View>
                        ))}
                    </View>
                </ScrollView>
                <View className="tig-select-currency__footer">
                    <TigButton2
                        className="tig-select-currency__btn"
                        theme
                        style={{ height: "65rpx" } as any}
                        disabled={selectedCurrency == currentCurrencyData?.id}
                        onClick={handleConfirm}
                    >
                        {t("保存")}
                    </TigButton2>
                </View>
            </View>
        </TigPopup>
    );
}
