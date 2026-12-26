import { isProductUnavailable, type ProductSaleState } from "@/utils/productSale";

type CartLine = ProductSaleState & { disabledReason?: string; stock?: number };

export function isInvalidCartLine(line: CartLine) {
    // 库存不足仍可减量，虚拟商品也可能库存为 0。仅将不可购买的行移入失效分组。
    return isProductUnavailable(line) || line.sku?.isEnabled === 0 ||
        ["sold_out", "sku_disabled", "product_offline"].includes(line.disabledReason ?? "") ||
        (!!line.isDisabled && !line.disabledReason && Number(line.stock) === 0);
}

export function groupCartLines<S extends { carts: CartLine[] }>(shops: S[]) {
    const invalid: S["carts"][number][] = [];
    const groups = shops.flatMap((shop) => {
        const carts = shop.carts.filter((line) => {
            if (!isInvalidCartLine(line)) return true;
            invalid.push(line);
            return false;
        });
        return carts.length ? [{ ...shop, carts }] : [];
    });
    // 仅拆分展示，保留原商品对象供勾选、数量更新使用，不复制店铺赠品和促销。
    return invalid.length ? [...groups, { invalid: true, cartId: "invalid", carts: invalid, gift: [] }] : groups;
}
