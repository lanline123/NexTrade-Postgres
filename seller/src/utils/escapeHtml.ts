const escapeMap: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
};

export function escapeHtml(value: unknown): string {
    if (value == null) return "";
    return String(value).replace(/[&<>"']/g, (ch) => escapeMap[ch] ?? ch);
}
export default escapeHtml;
