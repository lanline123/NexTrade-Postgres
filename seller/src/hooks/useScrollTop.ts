import { ref } from "vue";
import { onPageScroll } from "@dcloudio/uni-app";

// 照抄原产物 tig-layout chunk 内的 useScrollTop（导出 u）
export function useScrollTop() {
    const scrollTop = ref(0);
    onPageScroll((event: any) => {
        scrollTop.value = event.scrollTop;
    });
    return { scrollTop };
}
