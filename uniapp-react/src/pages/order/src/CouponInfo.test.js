import { afterEach, expect, it } from "vitest";
import product from "../../product/src/productCoupon/index.scss?inline";
import checkout from "./CouponInfo.scss?inline";

afterEach(() => {
    document.getElementById("coupon-styles")?.remove();
    document.body.replaceChildren();
});

it.each([true, false])("keeps the product popup height off the checkout coupon row (product first: %s)", (productFirst) => {
    const style = document.createElement("style");
    style.id = "coupon-styles";
    style.textContent = (productFirst ? [product, checkout] : [checkout, product]).join("\n");
    document.head.appendChild(style);
    document.body.innerHTML = `
        <div class="product-coupon-popup-content"></div>
        <div class="coupon-info"><div class="coupon"><div class="coupon-content">-￥2.00</div></div></div>
        <div class="coupon-container"></div>`;
    const css = (selector) => getComputedStyle(document.querySelector(selector));
    expect(css(".coupon-content").height).not.toBe("70.7vh");
    expect(css(".coupon-content").flexDirection).not.toBe("column");
    expect(css(".product-coupon-popup-content").height).toBe("70.7vh");
    expect(css(".coupon-container").height).toBe("76vh");
});
