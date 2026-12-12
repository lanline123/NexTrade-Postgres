import { View} from "@tarojs/components";

import { chatIconUri, type ChatIconName} from "./chatIcons";

import "./ChatIcon.scss";

/** 线条图标用 SVG 遮罩画，颜色跟随文字颜色 */
export default function ChatIcon({ name, size = 16, color = "currentColor"}: { name: ChatIconName; size?: number; color?: string}) {
    const uri = `url("${chatIconUri(name)}")`;
    return (
        <View
        className="chat-icon"
        style={{
                width: `${size}px`,
                height: `${size}px`,
                backgroundColor: color,
                maskImage: uri,
                WebkitMaskImage: uri
            }}
        />
    );
}
