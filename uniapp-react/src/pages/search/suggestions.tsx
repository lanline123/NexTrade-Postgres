import { View } from "@tarojs/components";
import { useRouter } from "@tarojs/taro";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import { t } from "@/utils/i18n";
import ProductA2 from "../customPage/modules/productA2";
import { readSuggestionConfig } from "../customPage/modules/productA2/suggestionRoute";
import "./suggestions.scss";

export default function Suggestions() {
    const config = readSuggestionConfig(useRouter().params.config);
    return <View className="sg-list">
        <TigLayout title="你可能在找" background="#eb6850" color="#fff" borderBottom={false} needSafeBottom>
            <View className="sg-list-content">
                {config ? <ProductA2 listing shopId={config.shopId} module={{
                    ...config, title: "", sortMode: "source", gradient: 0, backgroundColor: "transparent",
                    cardColor: "#fff", priceColor: "#e76549", nameColor: "#262626", showBrief: 0, showSavings: 0
                }} /> : <View className="sg-list-state">{t("暂无商品")}</View>}
            </View>
        </TigLayout>
    </View>;
}
