import { Text, View} from "@tarojs/components";

/**
* 首页分频道栏：商城/配送双频道切换。
* 配置来自装修 pageModule.channel（编辑器页面设置维护），
* style 1=文字（选中放大加粗+下划线）/ 2=胶囊；角标黄底棕字。
* 颜色：colorType=1 跟随主题风格时用主题色变量，=2 用频道自定义色。
*/
export interface ChannelItem {
key: "mall" | "delivery";
name: string;
badge?: string;
color?: string;
color2?: string;
}

export interface ChannelConfig {
enabled?: number;
style?: number;
first?: number;
colorType?: number;
gradientAngle?: number;
list?: ChannelItem[];
}

export function normalizeChannel(raw: any): { enabled: boolean; style: number; first: number; colorType: number; gradientAngle: number; list: ChannelItem[]} {
const defaults: ChannelItem[] = [
{ key: "mall", name: "商城", badge: "", color: "", color2: ""},
{ key: "delivery", name: "配送", badge: "附近", color: "", color2: ""}
];
const list = defaults.map((d, i) => ({...d,...(raw?.list?.find((c: any) => c?.key === d.key)?? raw?.list?.[i]?? {}), key: d.key}));
return {
enabled: Number(raw?.enabled) === 1,
style: Number(raw?.style) === 2? 2: 1,
first: [0, 1, 2].includes(Number(raw?.first))? Number(raw.first): 0,
colorType: Number(raw?.colorType) === 2? 2: 1,
gradientAngle: Number.isFinite(Number(raw?.gradientAngle))? Math.min(360, Math.max(0, Math.round(Number(raw.gradientAngle)))): 180,
list
};
}

/** 起始色向白混 30%（频道栏渐变浅色端，v6 同口径）；解析不了原样返回 */
function mixWhite(color: string, ratio: number): string {
const m = (color || "").trim().match(/^#([0-9a-f]{6})$/i);
if (!m) return color;
const rgb = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
return "#" + rgb.map((v) => Math.round(v + (255 - v) * ratio).toString(16).padStart(2, "0")).join("");
}

export default function ChannelBar({
channel,
activeKey,
onSwitch
}: {
channel: ReturnType<typeof normalizeChannel>;
activeKey: "mall" | "delivery";
onSwitch: (key: "mall" | "delivery") => void;
}) {
const active = channel.list.find((c) => c.key === activeKey);
const custom = channel.colorType === 2 &&!!active?.color;
const top = custom? (active!.color as string): "var(--general, #ff4444)";
const bottom = custom? active!.color2 || mixWhite(top, 0.3): top;
const background = custom
? `linear-gradient(${channel.gradientAngle}deg, ${top}, ${bottom})`
: `linear-gradient(${channel.gradientAngle}deg, ${top}, ${top})`;

return (
<View
style={{
// Java 分频道栏固定在页面顶部（channelStickyTop = offsetTop + barHeight），
// 后面的首焦A2 stickyHead 以它底边为吸顶位置；React 此前普通流布局一滚就消失。
position: "sticky", top: 0, zIndex: 999,
background,
color: "#fff",
padding: "18rpx 28rpx 14rpx",
display: "flex",
alignItems: "flex-end"
}}
>
{channel.style === 2? (
<View
style={{
display: "flex",
padding: "6rpx",
borderRadius: "40rpx",
background: "rgba(255,255,255,0.24)"
}}
>
{channel.list.map((item) => (
<View
key={item.key}
onClick={() => onSwitch(item.key)}
style={{
padding: "10rpx 30rpx",
borderRadius: "34rpx",
fontSize: "30rpx",
fontWeight: 600,
background: item.key === activeKey? "#fff": "transparent",
color: item.key === activeKey? (custom? top: "var(--general, #ff4444)"): "#fff"
}}
>
<Text>{item.name}</Text>
</View>
))}
</View>
): (
<View style={{ display: "flex", alignItems: "flex-end", gap: "48rpx"}}>
{channel.list.map((item) => {
const isActive = item.key === activeKey;
return (
<View key={item.key} onClick={() => onSwitch(item.key)} style={{ position: "relative", paddingBottom: "12rpx"}}>
<Text
style={{
fontSize: isActive? "40rpx": "34rpx",
fontWeight: isActive? 700: 500,
color: isActive? "#fff": "rgba(255,255,255,0.82)"
}}
>
{item.name}
</Text>
{!!item.badge && (
<Text
style={{
position: "absolute",
top: "-8rpx",
left: "100%",
marginLeft: "4rpx",
padding: "0 8rpx",
borderRadius: "14rpx 14rpx 14rpx 4rpx",
background: "#ffe14d",
color: "#6b4300",
fontSize: "20rpx",
fontWeight: 700,
whiteSpace: "nowrap"
}}
>
{item.badge}
</Text>
)}
{isActive && (
<View
style={{
position: "absolute",
left: "50%",
bottom: 0,
width: "40rpx",
height: "8rpx",
marginLeft: "-20rpx",
borderRadius: "4rpx",
background: "#fff"
}}
/>
)}
</View>
);
})}
</View>
)}
</View>
);
}
