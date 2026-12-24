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
 */

/** 历史示例词（预览无真实本地历史） */
export const SEARCH_PAGE_PREVIEW_HISTORY = ["无线耳机", "保温杯", "快充充电宝", "护眼台灯"];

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
