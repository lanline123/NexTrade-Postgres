import { Text, View} from "@tarojs/components";

import type { VoiceView} from "@/types/im/aiKefu";
import { t} from "@/utils/i18n";

import "./VoiceOverlay.scss";

// 30 根声波竖条，高度、节奏照 v6 原型
const BARS = Array.from({ length: 30}, (_, i) => ({
            height: `${8 + Math.round(Math.abs(Math.sin(i * 1.7)) * 26) + (i % 3) * 2}px`,
            "--t": `${(0.5 + (i % 5) * 0.12).toFixed(2)}s`,
            "--d": `${(-(i % 7) * 0.11).toFixed(2)}s`,
            "--l": (0.3 + (i % 4) * 0.12).toFixed(2)
        }));

/** 按住说话遮罩：变暗、声波气泡、边说边出字、底部弧形区 */
export default function VoiceOverlay({ view}: { view: VoiceView}) {
    if (view.phase === "idle") return null;
    return (
        <View className={`voice-overlay${view.cancel? " is-cancel": ""}${view.phase === "waiting"? " is-waiting": ""}`}>
            <View className="voice-bubble">
                <View className="voice-wave">
                    {BARS.map((bar, index) => (
                                <View className="voice-wave-bar" key={index} style={bar as any} />
                            ))}
                </View>
            </View>
            <View className="voice-text">
                <Text>{view.cancel? t("松开手指，取消输入"): view.text}</Text>
                {view.remain!== null && <View className="voice-remain">{t("还可以说 {n} 秒", { n: view.remain})}</View>}
            </View>
            <View className="voice-arc">{t(view.cancel? "松开 取消": "松开 完成")}</View>
        </View>
    );
}
