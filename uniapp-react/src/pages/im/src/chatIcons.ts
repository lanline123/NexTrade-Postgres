/** 聊天页线条图标（24×24 描边），只取形状做遮罩，颜色由使用处决定 */
const PATHS = {
    back: ['<path d="m15 18-6-6 6-6"/>', 1.6],
    store: ['<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/>', 1.6],
    more: ['<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>', 1.6],
    right: ['<path d="m9 18 6-6-6-6"/>', 1.8],
    sparkle: ['<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>', 1.8],
    clock: ['<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 1.8],
    close: ['<path d="M18 6 6 18M6 6l12 12"/>', 1.8],
    info: ['<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/>', 1.8],
    smile: ['<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>', 1.5],
    plus: ['<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>', 1.5],
    mic: ['<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', 1.5],
    keyboard: [
        '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.3m3.5 0h.3m3.5 0h.3m3.5 0h.3M6 12h.3m3.5 0h.3m3.5 0h.3m3.5 0h.3M8 15.5h8"/>',
        1.5
    ],
    thumbUp: ['<path d="M7 10v11M2 10h5v11H2zM7 10l4-7a2 2 0 0 1 2.9 1.9L13 9h6a2 2 0 0 1 2 2.3l-1.3 7.7a2 2 0 0 1-2 1.7H7"/>', 1.8],
    thumbDown: ['<path d="M17 14V3M22 14h-5V3h5zM17 14l-4 7a2 2 0 0 1-2.9-1.9L11 15H5a2 2 0 0 1-2-2.3l1.3-7.7A2 2 0 0 1 6.3 3.3H17"/>', 1.8]
} as const;

export type ChatIconName = keyof typeof PATHS;

export function chatIconUri(name: ChatIconName): string {
    const [path, width] = PATHS[name];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
