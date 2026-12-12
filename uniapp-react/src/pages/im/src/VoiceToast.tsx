import { View} from "@tarojs/components";

import "./VoiceToast.scss";

/** 语音输入提示：深色实底框，压在聊天内容上可读 */
export default function VoiceToast({ text}: { text: string}) {
    if (!text) return null;
    return (
        <View className="voice-toast">
            <View className="voice-toast-box">{text}</View>
        </View>
    );
}
