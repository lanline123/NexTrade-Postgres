<template>
    <view v-if="mobile" class="mobile-toggle phone-display-kseller0015">
        <text class="mobile-toggle-text">{{ maskedMobile }}</text>
    </view>
</template>

<script setup lang="ts">
import { computed } from "vue";

// 手机号脱敏（原产物定义在 order/info chunk 内，easycom 声明为共享件）
const props = defineProps<{ mobile?: string }>();

function maskMobile(value: string): string {
    if (!value) return "";
    if (value.includes("*")) return value;
    const digits = value.replace(/\D/g, "");
    if (digits.length <= 7) return value.replace(/\d/g, "*");
    if (/^0\d{2,3}-\d{7,8}$/.test(value)) {
        const [area, number] = value.split("-");
        if (number.length > 4) {
            const hidden = number.length - 4;
            return `${area}-${number.slice(0, 2)}${"*".repeat(hidden)}${number.slice(-2)}`;
        }
        return value;
    }
    let count = 0;
    let result = "";
    for (const ch of value) {
        if (/\d/.test(ch)) {
            count++;
            result += count > 3 && count <= digits.length - 4 ? "*" : ch;
        } else {
            result += ch;
        }
    }
    return result;
}

const maskedMobile = computed(() => (props.mobile ? maskMobile(props.mobile) : ""));
</script>

<style scoped>
.mobile-toggle {
    display: inline-flex;
    align-items: center;
}
</style>
