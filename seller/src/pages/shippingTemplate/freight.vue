<template>
    <tig-layout title="按运送方式配置">
        <view class="freight" data-form-rev="dv-seller-0016">
            <view class="sec">
                <view class="sec-title">默认运费</view>
                <view class="fbox-row">
                    <view class="fbox">
                        <text class="fbox-label">{{ countLabel }}</text>
                        <input class="fbox-input" :type="numberInputType" :value="bridge.defaultRule.startNumber" placeholder="0" @input="onNumberInput(bridge.defaultRule, 'startNumber', $event)" />
                        <text class="fbox-unit">{{ withinUnit }}</text>
                    </view>
                    <view class="fbox">
                        <text class="fbox-label">运费</text>
                        <input class="fbox-input" type="digit" :value="bridge.defaultRule.startPrice" placeholder="0" @input="onPriceInput(bridge.defaultRule, 'startPrice', $event)" />
                        <text class="fbox-unit">元</text>
                    </view>
                </view>
                <view class="sec-sub">续件</view>
                <view class="fbox-row">
                    <view class="fbox">
                        <text class="fbox-label">每增加</text>
                        <input class="fbox-input" :type="numberInputType" :value="bridge.defaultRule.addNumber" placeholder="0" @input="onNumberInput(bridge.defaultRule, 'addNumber', $event)" />
                        <text class="fbox-unit">{{ unitLabel }}</text>
                    </view>
                    <view class="fbox">
                        <text class="fbox-label">续费</text>
                        <input class="fbox-input" type="digit" :value="bridge.defaultRule.addPrice" placeholder="0" @input="onPriceInput(bridge.defaultRule, 'addPrice', $event)" />
                        <text class="fbox-unit">元</text>
                    </view>
                </view>
                <view class="sec-sub">免运费</view>
                <view class="fbox-row">
                    <view class="fbox full">
                        <text class="fbox-label">满</text>
                        <input class="fbox-input" type="digit" :value="bridge.defaultRule.freePrice" placeholder="0" @input="onPriceInput(bridge.defaultRule, 'freePrice', $event)" />
                        <text class="fbox-unit">元，免运费</text>
                    </view>
                </view>
            </view>
            <view class="sec">
                <view class="sec-head">
                    <text class="sec-title">指定地区运费</text>
                    <view class="add-rule" @click="addAreaRule">按地区新增规则</view>
                </view>
                <view v-for="(rule, index) in bridge.areaRules" :key="index" class="rule-wrap">
                    <view class="sec-sub">地区规则{{ index + 1 }}</view>
                    <view class="rule-card">
                        <view class="region-row" @click="openRegionPicker(index)">
                            <text class="region-title">目标地区</text>
                            <text class="region-edit iconfont icon-bianji"></text>
                        </view>
                        <view :class="['region-names', { ph: !rule.regionData.areaRegionNames.length }]" @click="openRegionPicker(index)">
                            {{ rule.regionData.areaRegionNames.length ? rule.regionData.areaRegionNames.join("、") : "请选择地区" }}
                        </view>
                        <view class="sec-sub">首件</view>
                        <view class="fbox-row">
                            <view class="fbox">
                                <text class="fbox-label">{{ countLabel }}</text>
                                <input class="fbox-input" :type="numberInputType" :value="rule.startNumber" placeholder="0" @input="onNumberInput(rule, 'startNumber', $event)" />
                                <text class="fbox-unit">{{ withinUnit }}</text>
                            </view>
                            <view class="fbox">
                                <text class="fbox-label">首费</text>
                                <input class="fbox-input" type="digit" :value="rule.startPrice" placeholder="0" @input="onPriceInput(rule, 'startPrice', $event)" />
                                <text class="fbox-unit">元</text>
                            </view>
                        </view>
                        <view class="sec-sub">续件</view>
                        <view class="fbox-row">
                            <view class="fbox">
                                <text class="fbox-label">每增加</text>
                                <input class="fbox-input" :type="numberInputType" :value="rule.addNumber" placeholder="0" @input="onNumberInput(rule, 'addNumber', $event)" />
                                <text class="fbox-unit">{{ unitLabel }}</text>
                            </view>
                            <view class="fbox">
                                <text class="fbox-label">续费</text>
                                <input class="fbox-input" type="digit" :value="rule.addPrice" placeholder="0" @input="onPriceInput(rule, 'addPrice', $event)" />
                                <text class="fbox-unit">元</text>
                            </view>
                        </view>
                        <view class="sec-sub">免运费</view>
                        <view class="fbox-row">
                            <view class="fbox full">
                                <text class="fbox-label">满</text>
                                <input class="fbox-input" type="digit" :value="rule.freePrice" placeholder="0" @input="onPriceInput(rule, 'freePrice', $event)" />
                                <text class="fbox-unit">元，免运费</text>
                            </view>
                        </view>
                    </view>
                    <view class="del-rule" @click="bridge.areaRules.splice(index, 1)">删除本条地区规则</view>
                </view>
            </view>
            <view class="bottom-placeholder"></view>
        </view>
        <view class="bottom-bar">
            <tig-button2 theme class="done-btn" @click="onDone">完成并返回</tig-button2>
            <view class="bottom-safe"></view>
        </view>
        <SelectAreaRegion
            v-model:show="showRegionPicker"
            :model-paths="currentRegionPaths"
            :model-names="currentRegionNames"
            :disabled-last-ids="disabledLastIds"
            @confirm="onRegionConfirm"
        ></SelectAreaRegion>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import SelectAreaRegion from "./components/SelectAreaRegion.vue";
import { getFreightBridge } from "@/utils/freightBridge";

const fallback = reactive<any>({
    pricingType: 1,
    defaultRule: { startNumber: "", startPrice: "", addNumber: "", addPrice: "", freePrice: "" },
    areaRules: []
});
const bridge: any = getFreightBridge() || fallback;
const countLabel = computed(() => (bridge.pricingType === 1 ? "件数" : "重量"));
const withinUnit = computed(() => (bridge.pricingType === 1 ? "件内" : "kg内"));
const unitLabel = computed(() => (bridge.pricingType === 1 ? "件" : "kg"));
const numberInputType = computed(() => (bridge.pricingType === 1 ? "number" : "digit"));
const inputValue = (event: any) => String(event?.detail?.value ?? event?.target?.value ?? "");
const sanitizeDecimal = (value: string) => {
    let text = value.replace(/[^\d.]/g, "");
    const dotIndex = text.indexOf(".");
    if (dotIndex !== -1) text = text.slice(0, dotIndex + 1) + text.slice(dotIndex + 1).replace(/\./g, "");
    if (!text) return "";
    if (text === ".") return "0.";
    const [intPart = "", ...rest] = text.split(".");
    const hasDot = rest.length > 0;
    const fracPart = rest.join("");
    const intText = intPart === "" ? "0" : String(Number(intPart));
    return hasDot ? (text.endsWith(".") && fracPart === "" ? `${intText}.` : `${intText}.${fracPart}`) : intText;
};
const sanitizeInteger = (value: string) => {
    const text = value.replace(/[^\d]/g, "");
    return text ? String(Number(text)) : "";
};
const onNumberInput = (rule: any, field: string, event: any) => {
    const value = inputValue(event);
    rule[field] = bridge.pricingType === 1 ? sanitizeInteger(value) : sanitizeDecimal(value);
};
const onPriceInput = (rule: any, field: string, event: any) => {
    rule[field] = sanitizeDecimal(inputValue(event));
};
const addAreaRule = () => {
    bridge.areaRules.push({
        startNumber: "",
        startPrice: "",
        addNumber: "",
        addPrice: "",
        freePrice: "",
        regionData: { areaRegions: [], areaRegionNames: [] }
    });
};
const showRegionPicker = ref(false);
const currentRuleIndex = ref(-1);
const currentRegionPaths = computed(() => (currentRuleIndex.value > -1 && bridge.areaRules[currentRuleIndex.value]?.regionData.areaRegions) || []);
const currentRegionNames = computed(() => (currentRuleIndex.value > -1 && bridge.areaRules[currentRuleIndex.value]?.regionData.areaRegionNames) || []);
const disabledLastIds = computed(() => {
    const ids: any[] = [];
    bridge.areaRules.forEach((rule: any, index: number) => {
        if (index !== currentRuleIndex.value) {
            rule.regionData.areaRegions.forEach((path: any[]) => {
                if (path.length) ids.push(path[path.length - 1]);
            });
        }
    });
    return ids;
});
const openRegionPicker = (index: number) => {
    currentRuleIndex.value = index;
    showRegionPicker.value = true;
};
const onRegionConfirm = (result: any) => {
    if (currentRuleIndex.value < 0) return;
    bridge.areaRules[currentRuleIndex.value].regionData.areaRegions = result.areaRegions;
    bridge.areaRules[currentRuleIndex.value].regionData.areaRegionNames = result.areaRegionNames;
};
const onDone = () => {
    for (let index = 0; index < bridge.areaRules.length; index++) {
        if (!bridge.areaRules[index].regionData.areaRegions.length) {
            uni.showToast({ title: `请为地区规则${index + 1}选择地区`, icon: "none" });
            return;
        }
    }
    uni.navigateBack();
};

onLoad(() => {
    if (!getFreightBridge()) {
        if (getCurrentPages().length > 1) uni.navigateBack();
        else uni.redirectTo({ url: "/pages/shippingTemplate/list" });
    }
});
</script>

<style scoped>
uni-page-body {
    background-color:#fff;
}
body {
    background-color:#fff;
}
.freight {
    min-height:100vh;
    padding:24rpx;
    background-color:#fff;
}
.sec {
    margin-bottom:24rpx;
}
.sec-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
}
.sec-title {
    font-size:28rpx;
    font-weight:600;
    color:#1a1a1a;
}
.sec-sub {
    margin:24rpx 0 12rpx;
    font-size:24rpx;
    color:#86909c;
}
.add-rule {
    padding:8rpx 24rpx;
    font-size:24rpx;
    color:var(--general);
    background-color:#eef3ff;
    border-radius:28rpx;
}
.fbox-row {
    display:flex;
    gap:16rpx;
}
.fbox {
    flex:1;
    display:flex;
    align-items:center;
    height:96rpx;
    padding:0 24rpx;
    background-color:#f7f8fa;
    border-radius:12rpx;
    box-sizing:border-box;
}
.fbox.full {
    flex:none;
    width:100%;
}
.fbox-label {
    flex-shrink:0;
    margin-right:16rpx;
    font-size:26rpx;
    color:#1a1a1a;
}
.fbox-input {
    flex:1;
    min-width:0;
    font-size:28rpx;
    color:#333;
}
.fbox-unit {
    flex-shrink:0;
    margin-left:12rpx;
    font-size:24rpx;
    color:#b5b8bd;
}
.rule-wrap {
    margin-top:24rpx;
}
.rule-card {
    background-color:transparent;
    border-radius:0;
    padding:0;
}
.region-row {
    display:flex;
    align-items:center;
    justify-content:space-between;
}
.region-title {
    font-size:28rpx;
    color:#86909c;
}
.region-edit {
    font-size:32rpx;
    color:#1a1a1a;
}
.region-names {
    margin-top:12rpx;
    padding:24rpx;
    background-color:#f7f8fa;
    border-radius:12rpx;
    font-size:26rpx;
    color:#333;
    line-height:1.5;
    word-break:break-all;
}
.region-names.ph {
    color:#b5b8bd;
}
.del-rule {
    margin-top:16rpx;
    height:80rpx;
    line-height:80rpx;
    text-align:center;
    font-size:26rpx;
    color:#fa3534;
    background-color:#fff0f0;
    border-radius:12rpx;
}
.bottom-placeholder {
    height:calc(150rpx + var(--safe-bottom, 0px));
}
.bottom-bar {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    z-index:20;
    background-color:#fff;
    box-shadow:0 -2rpx 12rpx rgba(0,0,0,.04);
}
.done-btn {
    width:auto;
    margin:16rpx 24rpx;
    padding:0;
    height:88rpx;
    border:none;
    border-radius:var(--radius);
    font-size:30rpx;
    font-weight:600;
}
.done-btn:after {
    border:none;
}
.bottom-safe {
    height:var(--safe-bottom, 0px);
}
</style>
