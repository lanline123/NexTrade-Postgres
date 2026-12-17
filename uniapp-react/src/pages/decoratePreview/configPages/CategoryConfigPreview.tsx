import { useMemo, useState } from "react";
import { View } from "@tarojs/components";

import type { CateCenterV1Data } from "@/components/modules/cate-center/cate-center-v1/types";
import type { CateCenterV2Data } from "@/components/modules/cate-center/cate-center-v2/types";
import { cateCenterV1Defaults } from "@/components/modules/cate-center/cate-center-v1/config";
import { cateCenterV2Defaults } from "@/components/modules/cate-center/cate-center-v2/config";
import { normalizeCategoryModuleValues, normalizeCategoryStyleType } from "@/utils/decorateModuleData";
import StyleOneCate from "@/pages/productCate/styleOneCate";
import StyleTwoCate from "@/pages/productCate/styleTwoCate";
import StyleThreeCate from "@/pages/productCate/styleThreeCate";

import "@/pages/productCate/index.scss";

/**
 * 分类中心（pageType=4）整页预览分支。
 * 编辑器实时下发的 cateCenterV1/V2 module 直接交给真实分类页的三种布局，
 * 不再经首页积木注册表（分类中心是整页配置，不是可独立摆放的积木）。
 */
export default function CategoryConfigPreview({ module, type }: { module: any; type: string }) {
    const [catId, setCatId] = useState(0);
    const isV2 = type === "cateCenterV2" || type === "cate-center-v2";
    const configV2 = useMemo<CateCenterV2Data>(() => {
        if (!isV2) return cateCenterV2Defaults;
        return {
            ...cateCenterV2Defaults,
            ...normalizeCategoryModuleValues("v2", module)
        };
    }, [isV2, module]);
    const configV1 = useMemo<CateCenterV1Data>(() => {
        if (isV2) return cateCenterV1Defaults;
        return {
            ...cateCenterV1Defaults,
            ...normalizeCategoryModuleValues("v1", module)
        };
    }, [isV2, module]);

    const styleType = isV2 ? normalizeCategoryStyleType(configV2.styleType, 2) : 1;

    return (
        <View
            className="category-config-preview"
            style={{ "--tabbar-height": "0px" } as any}
        >
            {styleType === 1 && (
                <StyleOneCate catId={catId} onCatIdChange={setCatId} module={configV1} />
            )}
            {styleType === 2 && <StyleTwoCate module={configV2} />}
            {styleType === 3 && <StyleThreeCate module={configV2} />}
        </View>
    );
}
