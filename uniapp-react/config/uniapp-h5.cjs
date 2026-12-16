const path = require("node:path");
const parseValue = require("postcss-value-parser");

const sourceRoot = path.resolve(__dirname, "../src");
const pageRoot = ".taro_router > .taro_page[id]";

// Taro 的页面 id 带部署前缀和 ?stamp。保留路径边界，避免 index 命中 indexDetail。
function pageSelector(file) {
    if (!file.startsWith("pages/")) return pageRoot;
    const route = "/" + file.replace(/\.s?css$/, "");
    return `${pageRoot}[id*="${route}?"], ${pageRoot}[id$="${route}"]`;
}

// uni-app 的 px 是固定长度。Taro 默认会把 px 和 rpx 一起按 750 设计稿换算。
// 在 pxtransform 的 Declaration 钩子前使用它支持的 PX 写法，保留 rpx 的正常换算。
function preservePixels(decl) {
    if (!/\dpx\b/.test(decl.value)) return;
    const parsed = parseValue(decl.value);
    parsed.walk((node) => {
        if (node.type === "function" && node.value === "url") return false;
        if (node.type === "word" && parseValue.unit(node.value).unit === "px") {
            node.value = node.value.slice(0, -2) + "PX";
        }
    });
    decl.value = parsed.toString();
}

module.exports = () => ({
    postcssPlugin: "uniapp-h5",
    Once(root) {
        const from = root.source?.input.file;
        if (!from) return;
        const file = path.relative(sourceRoot, from).replace(/\\/g, "/");
        if (file.startsWith("../") || path.isAbsolute(file)) return;

        // app.scss 还引入 NutUI 主题，第三方变量和 :root,page 规则保持原样。
        if (file !== "app.scss") root.walkDecls(preservePixels);
        root.walkRules("page", (rule) => {
            rule.selector = pageSelector(file);
        });
    }
});
