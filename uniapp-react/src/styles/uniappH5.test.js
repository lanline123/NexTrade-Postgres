import path from "node:path";
import postcss from "postcss";
import pxtransform from "postcss-pxtransform";
import { describe, expect, it } from "vitest";

import uniappH5 from "../../config/uniapp-h5.cjs";
import nutui from "./nutui.scss?inline";
import login from "../pages/login/src/BaseLogin.scss?inline";
import upload from "../components/upload/Upload.scss?inline";
import search from "../pages/search/index.scss?inline";
import cart from "../pages/cart/index.scss?inline";
import specification from "../components/product/specification/index.scss?inline";
import invoice from "../pages/order/src/InvoiceInfo.scss?inline";
import points from "../pages/order/src/PointsCard.scss?inline";

async function compile(file, css) {
    const result = await postcss([pxtransform({ platform: "h5", designWidth: 750 }), uniappH5()])
        .process(css, { from: path.resolve("src", file) });
    return result.root;
}

function values(root, selector, property) {
    const found = [];
    root.walkRules(selector, (rule) => rule.walkDecls(property, (decl) => found.push(decl.value.toLowerCase())));
    return found;
}

describe("uni-app H5 styles", () => {
    it("positions the agreement dialog over the page and checkout sheets at the bottom", () => {
        const root = postcss.parse(nutui);
        expect(values(root, ".nut-overlay", "position")).toContain("fixed");
        expect(values(root, ".nut-popup", "position")).toContain("fixed");
        expect(values(root, ".nut-popup-center", "top")).toContain("50%");
        expect(values(root, ".nut-popup-bottom", "bottom")).toContain("0");
    });

    it("preserves fixed pixels while scaling rpx in the same declaration", async () => {
        const root = await compile("pages/article/issue/list.scss",
            '.item { padding: 10px 20rpx; height: calc(100% - 44px); background: url("logo-24px.png"); }');
        expect(values(root, ".item", "padding")).toEqual(["10px 0.5rem"]);
        expect(values(root, ".item", "height")).toEqual(["calc(100% - 44px)"]);
        expect(values(root, ".item", "background")).toEqual(['url("logo-24px.png")']);
        const vendor = await compile("../node_modules/example/style.css", ".item { width: 40px; }");
        expect(values(vendor, ".item", "width")).toEqual(["1rem"]);
    });

    it("keeps the login button and upload tiles at their intended size", async () => {
        const button = await compile("pages/login/src/BaseLogin.scss", login);
        const selector = ".login-root-MjI4MnJhdHQ .login-page .login-btn";
        expect(values(button, selector, "height").at(-1)).toBe("40px");
        expect(values(button, selector, "font-size").at(-1)).toBe("14px");
        const grid = await compile("components/upload/Upload.scss", upload);
        expect(values(grid, ".upload-media-trigger", "width")).toEqual(["80px"]);
    });

    it("applies page defaults to every Taro page and search overrides only to search", async () => {
        const global = await compile("app.scss", "page { font-size: 28rpx; }");
        const local = await compile("pages/search/index.scss", search);
        const router = document.createElement("div");
        router.className = "taro_router";
        for (const route of ["/mobile/pages/search/index?stamp=AA", "/pages/search/index", "/mobile/pages/search/indexDetail?stamp=AB", "/pages/cart/index?stamp=AC"]) {
            const page = router.appendChild(document.createElement("div"));
            page.className = "taro_page";
            page.id = route;
            expect(page.matches(global.first.selector)).toBe(true);
            expect(page.matches(local.nodes.find((node) => node.type === "rule").selector)).toBe(/\/search\/index(?:\?|$)/.test(route));
        }
    });

    it("keeps cart, specification and checkout actions independent", () => {
        const root = postcss.parse([cart, specification, invoice, points].join("\n"));
        expect(values(root, ".footer", "position")).toEqual([]);
        expect(values(root, ".sku-popup-footer", "flex-shrink")).toEqual(["0"]);
        expect(values(root, ".btn-box", "padding")).toEqual([]);
        expect(values(root, ".checkout-invoice-actions", "padding")).toEqual(["25rpx"]);
        expect(values(root, ".checkout-points-actions", "padding")).toEqual(["11rpx 28rpx"]);
    });
});
