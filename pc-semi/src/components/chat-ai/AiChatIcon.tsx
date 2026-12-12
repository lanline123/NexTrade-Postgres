'use client';

/**
* 客服页线性图标对照 v6 chat/src/ChatIcon.vue：
* 路径、线宽 1.8、圆角与原型一致，颜色跟随 currentColor。
* 样式类.ai-chat-icon 在 app/chat-page.scss（现有全局文件，不新增平铺 SCSS）。
*/
const PATHS = {
right: <path d="m9 18 6-6-6-6" />,
thumbUp: <path d="M7 10v11M2 10h5v11H2zM7 10l4-7a2 2 0 0 1 2.9 1.9L13 9h6a2 2 0 0 1 2 2.3l-1.3 7.7a2 2 0 0 1-2 1.7H7" />,
thumbDown: <path d="M17 14V3M22 14h-5V3h5zM17 14l-4 7a2 2 0 0 1-2.9-1.9L11 15H5a2 2 0 0 1-2-2.3l1.3-7.7A2 2 0 0 1 6.3 3.3H17" />,
info: (
<>
<circle cx="12" cy="12" r="9" />
<path d="M12 11v5M12 8h.01" />
</>
),
} as const;

export type AiChatIconName = keyof typeof PATHS;

export default function AiChatIcon({ name, size = 16}: { name: AiChatIconName; size?: number}) {
return (
<svg className="ai-chat-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
{PATHS[name]}
</svg>
);
}

/** 开场问候（AiWelcome / AiGuess 共用，原版两处同形）：头像压在胶囊上方 */
export function AiGreet({ avatar, text}: { avatar: string; text: string}) {
if (!text) return null;
return (
<div className="ai-greet">
{avatar? (
// eslint-disable-next-line @next/next/no-img-element
<img className="ai-greet-avatar" src={avatar} alt="" />
): (
<span className="ai-greet-avatar is-empty" />
)}
<span className="ai-greet__text">{text}</span>
</div>
);
}
