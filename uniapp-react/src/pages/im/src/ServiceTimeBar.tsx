import { Text, View} from "@tarojs/components";

import { t} from "@/utils/i18n";

import ChatIcon from "./ChatIcon";

import "./ServiceTimeBar.scss";

/** 顶部人工客服时间条：接待设置打开时显示，可关闭 */
export default function ServiceTimeBar({ hours, onClose}: { hours: string; onClose: () => void}) {
    return (
        <View className="service-time-bar">
            <ChatIcon name="clock" size={16} color="var(--general)" />
            <Text className="service-time-text">{t("智能客服 24 小时在线，人工客服 {hours}", { hours})}</Text>
            <View className="service-time-close" onClick={onClose}>
                <ChatIcon name="close" size={14} />
            </View>
        </View>
    );
}
