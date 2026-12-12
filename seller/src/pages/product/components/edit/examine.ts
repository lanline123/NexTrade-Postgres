import { computed, inject, ref } from "vue";

export const productFormExamineKey = Symbol("productFormExamine");

export function useExamine() {
    const examine = inject<any>(productFormExamineKey, ref(0));
    const isExamine = computed(() => Number(examine.value) === 1);
    return { examine, isExamine };
}
