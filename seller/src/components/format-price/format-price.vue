<template>
    <view :class="['price-content', { bottom: isBottom }]">
        <view v-if="showIdentityText" class="line1 b2b-text">{{ $t(identityText) }}</view>
        <template v-else>
            <view v-if="currencyFormat" :style="hasStyle(currencyStyle) ? currencyStyle : fontStyle" class="num util">{{ dollarSign }}</view>
            <view class="num integer" :style="fontStyle">{{ priceParts.integer }}</view>
            <view v-if="showDecimals" class="num decimal" :style="hasStyle(decimalsStyle) ? decimalsStyle : fontStyle">{{ priceParts.decimals }}</view>
        </template>
    </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useConfigStore } from "@/store/config";
import { useUserStore } from "@/store/user";
import { useCurrencyStore } from "@/store/currency";

const props = withDefaults(
    defineProps<{
        priceData?: string | number;
        isBottom?: boolean;
        currencyFormat?: boolean;
        currencyStyle?: Record<string, any>;
        fontStyle?: Record<string, any>;
        decimalsStyle?: Record<string, any>;
        showDecimals?: boolean;
        showText?: boolean;
    }>(),
    {
        isBottom: true,
        currencyFormat: true,
        currencyStyle: () => ({}),
        fontStyle: () => ({}),
        decimalsStyle: () => ({}),
        showDecimals: true,
        showText: true
    }
);

const configStore = useConfigStore();
const userStore = useUserStore();
useCurrencyStore();

const hasStyle = (style?: Record<string, any>) => !!style && Object.keys(style).length > 0;

const identityText = computed(() => (Object.keys(userStore.userInfo).length > 0 ? "实名查看" : "登录查看"));
const showIdentityText = computed(() => {
    if (!props.showText || configStore.isIdentity !== 1) return false;
    if (Object.keys(userStore.userInfo).length === 0) return true;
    return !userStore.userInfo.isCompanyAuth;
});
const dollarSign = computed(() => configStore.dollarSign);
const priceParts = computed(() => {
    const value = typeof props.priceData === "number" ? String(props.priceData) : props.priceData;
    if (!value) return { integer: "0", decimals: ".00" };
    const match = String(value).match(/^(\d+)(\.\d+)?$/);
    if (match) return { integer: match[1] || "0", decimals: match[2] || ".00" };
    return { integer: "0", decimals: ".00" };
});
</script>

<style scoped>
.price-content {
    height:auto;
    display:inline-block;
}
.price-content .util {
    padding-right:3rpx;
}
.price-content .num {
    display:inline-flex;
    flex-direction:column;
    justify-content:center;
}
.price-content .util,.price-content .decimal {
    height:inherit;
}
.price-content.bottom .num {
    justify-content:flex-end;
}
.price-content.bottom .util,.price-content.bottom .decimal {
    padding-bottom:2rpx;
}
.price-content .b2b-text {
    font-size:22rpx!important;
    font-weight:400!important;
}
</style>
