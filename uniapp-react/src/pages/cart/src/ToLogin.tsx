import { View, Text, Image } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { staticResource } from "@/utils";
import { t } from "@/utils/i18n";
import { handleLogin } from "@/utils/handleLogin";

import "./ToLogin.scss";

export default function ToLogin() {
    return (
        <View className="cart-guest">
            <View className="cart-guest-login" role="button" onClick={handleLogin}>
                <Text>{t("登录后享受更多优惠")}</Text>
                <Text className="cart-guest-link">{t("去登录")}</Text>
            </View>
            <Image className="cart-guest-image" mode="aspectFit" src={staticResource("cart/guest-cart.svg")} />
            <Text>{t("购物车还是空的")}</Text>
            <View className="cart-guest-shop" role="button" onClick={() => void Taro.switchTab({ url: "/pages/index/index" })}>
                {t("选购商品")}
            </View>
        </View>
    );
}
