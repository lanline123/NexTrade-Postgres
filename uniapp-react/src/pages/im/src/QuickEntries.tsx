import { ScrollView, View} from "@tarojs/components";

import type { AiQuickEntry} from "@/types/im/aiKefu";
import { t} from "@/utils/i18n";

import "./QuickEntries.scss";

/** 输入框上方快捷入口：横向可滑；转接中全置灰，已转人工只置灰转人工 */
export default function QuickEntries({
        entries,
        disabled = false,
        handoffDisabled = false,
        onSelect
    }: {
        entries: AiQuickEntry[];
        disabled?: boolean;
        handoffDisabled?: boolean;
        onSelect: (entry: AiQuickEntry) => void;
    }) {
    const isDisabled = (entry: AiQuickEntry) => disabled || (entry.action.type === "handoff" && handoffDisabled);
    return (
        <ScrollView className="quick-entries" scrollX showScrollbar={false} enableFlex>
            <View className="quick-entries-inner">
                {entries.map((entry) => (
                            <View
                            className={`quick-entry${isDisabled(entry)? " disabled": ""}`}
                            key={entry.code}
                            onClick={() =>!isDisabled(entry) && onSelect(entry)}
                            >
                            {entry.preset? t(entry.text): entry.text}
                        </View>
                    ))}
        </View>
    </ScrollView>
);
}
