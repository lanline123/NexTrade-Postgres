import { useEffect, useMemo, useState } from "react";

import SearchPageView from "@/pages/search/SearchPageView";
import { normalizeSearchPageConfig } from "../../../../../shared/search-page/model";
import "@/pages/search/index.scss";

/**
 * 搜索入口页（type="searchPage"，pageType=6 双模块之一）整页预览分支。
 *
 * 与前台普通模式同一呈现组件 SearchPageView（静态版）：编辑器下发的
 * searchPage module 经 shared normalize 合成配置，历史用示例词、榜单
 * 非 manual 走真实接口（与 SearchConfigPreview 的真实数据口径一致）、
 * manual 用快照；点击不跳转（preview 口径 + 编辑器 iframe 拦截点击）。
 *
 * 猜你想搜预览不传 recommendedWords：只显手配示例层（与前台手配层一致），
 * 个人/热词/新品推荐层是千人千面真实数据，预览无从模拟、不拉接口；
 * 历史不传 onTrimHistory：示例词同样实测只显前两行，但不真删存储。
 */

/**
 * 历史示例词（预览无真实本地历史；故意多于两行，演示两行截断。
 * 用与默认手配词不重叠的词，避免示例历史把商家手配词在预览猜词里去重吃掉；
 * 前台真实历史与猜词的去重口径不变。）
 */
export const SEARCH_PAGE_PREVIEW_HISTORY = ["手机支架", "空调", "智能电视", "数据线", "手机壳", "充电器"];

export default function SearchPageConfigPreview({ module }: { module: any }) {
    const config = useMemo(() => normalizeSearchPageConfig(module ?? undefined), [module]);
    const [keyword, setKeyword] = useState("");
    const [aiOn, setAiOn] = useState(config.aiDefaultOn);
    // 编辑器改 aiDefaultOn 时预览开关跟随（前台用户手动切换后不回写的口径不适用于预览）
    useEffect(() => {
        setAiOn(config.aiDefaultOn);
    }, [config.aiDefaultOn]);

    return (
        <SearchPageView
            preview
            config={config}
            placeholder={config.placeholder}
            keyword={keyword}
            onKeywordChange={setKeyword}
            aiOn={aiOn}
            onAiToggle={setAiOn}
            onSubmit={() => {}}
            onBack={() => {}}
            history={config.showHistory ? SEARCH_PAGE_PREVIEW_HISTORY : []}
            onClearHistory={() => {}}
            onWordClick={setKeyword}
            onAiButtonClick={() => {}}
        />
    );
}
