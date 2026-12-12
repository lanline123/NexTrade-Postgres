<template>
    <rich-text :nodes="html"></rich-text>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { escapeHtml } from "@/utils/escapeHtml";
import { emojiList } from "@/utils/emoji";

const props = withDefaults(defineProps<{ content?: string }>(), { content: "" });
const html = ref("");
const emojiMap = new Map(emojiList.map((item) => [item.name, item.id]));

watch(
    () => props.content,
    (value) => {
        html.value = escapeHtml(value || "")
            .replace(/\[([^\[\]]+)\]/g, (match, name) => {
                const id = emojiMap.get(name);
                return id ? `<img class="emoji" src="http://oss.tigshop.com/official/emoji/${id}.png" />` : match;
            })
            .replace(/\r\n|\n|\r/g, "<br/>");
    },
    { immediate: true }
);
</script>


<style scoped>
:deep(.emoji) {
    width: 40rpx;
    height: 40rpx;
}
</style>
