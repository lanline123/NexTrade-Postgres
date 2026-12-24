import { View, Switch } from "@tarojs/components";
import FormatPrice from "@/components/format-price/FormatPrice";
import { t } from "@/utils/i18n";
import "./BalanceCard.scss";

interface Props {
    balance: number | string;
    balanceAmount: number;
    remaining: number;
    disabled: boolean;
    onSendBalanceStatus: (status: boolean) => void;
}

export default function BalanceCard({ balance, balanceAmount, remaining, disabled, onSendBalanceStatus }: Props) {
    const applied = balanceAmount > 0;
    return (
        <View className="checkout-balance">
            <View className="checkout-balance-main">
                <View>
                    <View className="checkout-balance-label">{t("余额支付")}</View>
                    <View className="checkout-balance-available">
                        {t("可用余额")} <FormatPrice isBottom={false} withExact priceData={balance} />
                    </View>
                </View>
                <Switch className="checkout-balance-switch" checked={applied}
                    disabled={disabled || (!applied && (Number(balance) <= 0 || remaining <= 0))}
                    color="var(--general)" onChange={(e) => onSendBalanceStatus(!!e.detail.value)} />
            </View>
            {applied && (
                <View className="checkout-balance-detail">
                    {t("余额抵扣")} <FormatPrice withExact priceData={balanceAmount} />
                    {remaining > 0 ? (
                        <>{t("，还需支付")} <FormatPrice withExact priceData={remaining} /></>
                    ) : t("，已全额抵扣")}
                </View>
            )}
        </View>
    );
}
