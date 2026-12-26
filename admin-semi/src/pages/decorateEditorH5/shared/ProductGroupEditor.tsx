import type { ComponentProps } from "react";
import { useI18n } from "../../../i18n";
import CollectionEditor from "./CollectionEditor";

export default function ProductGroupEditor(props: ComponentProps<typeof CollectionEditor>) {
    const { t } = useI18n();
    return <CollectionEditor {...props} summary={g => Array.isArray(g.productList)
        ? t("{count} 件", { count: g.productList.length })
        : g.productNumType === "number" ? t("最多 {count} 件", { count: g.productNum }) : t("全部")} />;
}
