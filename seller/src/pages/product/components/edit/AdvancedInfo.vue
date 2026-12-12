<template>
    <FormCard title="高级信息">
        <FormRow label="加入推荐" column>
            <view class="ai-chips">
                <view
                    v-for="item in recommendOptions"
                    :key="item.key"
                    :class="['ai-chip', { active: isActive(item.key), disabled: locked }]"
                    @click="toggleRecommend(item.key)"
                >
                    {{ item.label }}
                </view>
            </view>
        </FormRow>
        <FormRow v-if="serviceList.length" label="服务说明" column>
            <view class="ai-chips">
                <view
                    v-for="(item, index) in serviceList"
                    :key="item.productServiceId"
                    :class="['ai-chip', { active: item.check === 1, disabled: locked }]"
                    @click="toggleService(index)"
                >
                    {{ item.productServiceName }}
                </view>
            </view>
        </FormRow>
        <FormRow label="显示销量">
            <tig-input
                v-model="form.virtualSales"
                number-mode="integer"
                :min="0"
                input-align="right"
                placeholder="0"
                :disabled="locked"
                :custom-style="{ flex: 'none', width: '240rpx' }"
            ></tig-input>
        </FormRow>
        <view class="ai-tip">显示销量会随下单而增加，但不是真实销售数据</view>
        <view class="related-section">
            <tig-select-product v-model:ids="relatedIds" title="选择相关商品" :max="10" :disabled="locked">
                <template #label>
                    <text class="related-label">相关商品</text>
                </template>
            </tig-select-product>
            <view class="ai-tip">最多添加 10 个商品，仅用于在商品详情页展示</view>
        </view>
    </FormCard>
</template>

<script setup lang="ts">
import { computed } from "vue";
import FormCard from "./FormCard.vue";
import FormRow from "./FormRow.vue";
import { useExamine } from "./examine";
import { useShopSettingStore } from "@/store/shopSetting";

const props = withDefaults(defineProps<{ form: Record<string, any>; config?: Record<string, any>; isEditing?: boolean }>(), {
    config: () => ({}),
    isEditing: false
});
const shopSettingStore = useShopSettingStore();
const { isExamine } = useExamine();
const locked = computed(() => isExamine.value || shopSettingStore.isAssignExamineLocked(props.form.shopId, props.isEditing));
const recommendOptions = [
    { key: "isBest", label: "精品" },
    { key: "isNew", label: "新品" },
    { key: "isHot", label: "热销" }
];
const isActive = (key: string) => Number(props.form[key]) === 1;
const toggleRecommend = (key: string) => {
    if (!locked.value) props.form[key] = isActive(key) ? 0 : 1;
};
const serviceList = computed(() => props.form.serviceList || []);
const toggleService = (index: number) => {
    if (locked.value) return;
    const item = serviceList.value[index];
    item.check = item.check === 1 ? 0 : 1;
};
const relatedIds = computed({
    get: () => (props.form.productRelated || []).map((item: any) => Number(item)),
    set: (value: number[]) => {
        props.form.productRelated = value;
    }
});
</script>

<style scoped>
.ai-chips {
    display:flex;
    flex-wrap:wrap;
    gap:16rpx;
    width:100%;
}
.ai-chip {
    padding:12rpx 32rpx;
    background-color:#f2f3f5;
    border:1rpx solid transparent;
    border-radius:32rpx;
    font-size:26rpx;
    color:#4e5969;
}
.ai-chip.active {
    background-color:var(--tag-bg);
    border-color:var(--general);
    color:var(--general);
}
.ai-chip.disabled {
    color:#c0c4cc;
    background-color:#f5f7fa;
    border-color:transparent;
}
.ai-chip.disabled.active {
    color:#a0cfff;
    background-color:#ecf5ff;
    border-color:#d9ecff;
}
.ai-tip {
    display:block;
    padding:8rpx 0 16rpx;
    font-size:24rpx;
    color:#86909c;
    line-height:1.5;
}
.related-section {
    padding:20rpx 0;
}
.related-label {
    font-size:28rpx;
    color:#1d2129;
}
</style>
