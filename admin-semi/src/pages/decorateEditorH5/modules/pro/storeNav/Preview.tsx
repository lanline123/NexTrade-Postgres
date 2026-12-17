/**
* 门店导航 预览
*
* 数据层口径（与原版 Preview.vue 的写死演示数据：预览不得以假数据掩盖空配置）：
* - 自动获取（storeSource=1）：按 SelectStorePop 同口径拉 GET /merchant/shop/list
* （shopType=2、status=1、includeSelfOperated=1、page=1、size=storeNum 钳制 1~20），
* 用真实记录渲染门店卡；拉取失败/无记录显示「暂无门店数据」空态。
* - 指定门店（storeSource=2）：渲染 data.storeList（契约仅 { shopId, shopTitle, shopLogo}），
* 为空显示「未选择门店」空态，绝不兜底演示门店。
* - 评分取列表记录 shopStar、地址取 shopDetailedAddress，有真实值才渲染（评分受 showRating 开关控制）；
* 距离 / 起送价 / 配送费：后端 ShopVO 补字段已获用户批准（2026-11-18，后端批次落地中），
* 预览按「字段存在则渲染」处理——记录带 distance / minOrderAmount（或 minOrder）/ deliveryFee
* 且对应 show* 开关开启时才显示，字段未落地前自动不显示，不写死任何数值。
* 指定门店条目契约仅三字段，故该模式下评分/地址/距离/起送/配送费均不渲染（条目将来带字段时自动生效）。
* - 样式二商品行：按店铺真实拉取 GET /product/product/list（shopId + productStatus=1 + checkStatus=1，
* size=4，对齐原版演示行的 4 项版式），无商品的门店不渲染商品行；名称/价格受
* showProductName/productNameRow/showProductPrice 控制。
*/
import "./Preview.css";
import { useEffect, useMemo, useState} from "react";
import { apiGet } from "../../../../../api";
import { mergeDefaultModule, cloneDeep, formatCommonStyle} from "../../../contract/sharedDefaults";
import { cssText, imageFormat} from "../../../shared/format";
import { storeNavDefaults} from "./index";

interface Props {
data: Record<string, any>;
}

/** 样式二每家门店展示的商品数（版式口径，对齐原版演示行的 4 项） */
const PRODUCT_ROW_SIZE = 4;

/** 预览门店（真实数据归一化结果） */
interface PreviewStore {
shopId: number;
shopTitle: string;
shopLogo?: string;
/** 门店评分（列表记录 shopStar），无有效评分时为空 */
rating?: number;
/** 门店详细地址（列表记录 shopDetailedAddress），无地址时为空 */
address?: string;
/** 距离（米，列表记录 distance），后端 ShopVO 补字段落地后才有值 */
distance?: number;
/** 起送价（列表记录 minOrderAmount / minOrder），同上 */
minOrder?: number | string;
/** 配送费（列表记录 deliveryFee），同上；0 表示免配送费 */
deliveryFee?: number | string;
}

interface PreviewProduct {
productId?: number;
productName?: string;
productPrice?: number | string;
picThumb?: string;
picUrl?: string;
}

/** 评分字段归一化：非数字、<=0（未评分）一律视为无评分，不渲染 */
const toRating = (value: unknown): number | undefined => {
const num = Number(value);
return Number.isFinite(num) && num > 0? num: undefined;
};

/** 距离归一化：非数字、负数视为无距离，不渲染 */
const toDistance = (value: unknown): number | undefined => {
const num = Number(value);
return Number.isFinite(num) && num >= 0 && value !== null && value !== undefined && value !== ""? num: undefined;
};

/** 金额归一化：空/非数字视为无值，不渲染；保留原始数值或字符串形态展示 */
const toMoney = (value: unknown): number | string | undefined => {
if (value === null || value === undefined || value === "") return undefined;
const num = Number(value);
return Number.isFinite(num)? (typeof value === "number"? value: num): undefined;
};

/** 距离展示：与 H5 前端门店卡同公式（<1000 显示 Xm，否则 X.XXkm） */
const formatDistance = (meters: number): string => (meters < 1000? `${Math.round(meters)}m`: `${(meters / 1000).toFixed(2)}km`);

export default function StoreNavPreview({ data}: Props) {
const m = useMemo(() => { const merged = JSON.parse(JSON.stringify(data?? {})); mergeDefaultModule(merged, cloneDeep(storeNavDefaults)); return merged;}, [data]);

const isAssign = Number(m.storeSource) === 2;
const isTwo = Number(m.storeStyle) === 2;
const autoNum = Math.min(Math.max(Math.round(Number(m.storeNum) || 1), 1), 20);

/** 指定门店：直接用装修数据 storeList（契约仅三字段） */
const assignedStores = useMemo<PreviewStore[]>(
() =>
isAssign
? (Array.isArray(m.storeList)? m.storeList: []).map((item: Record<string, any>) => ({
shopId: Number(item.shopId) || 0,
shopTitle: item.shopTitle || "",
shopLogo: item.shopLogo || "",
distance: toDistance(item.distance),
minOrder: toMoney(item.minOrderAmount ?? item.minOrder),
deliveryFee: toMoney(item.deliveryFee)
}))
: [],
[isAssign, m.storeList]
);

/** 自动获取：真实拉取门店列表；null 表示加载中 */
const [autoStores, setAutoStores] = useState<PreviewStore[] | null>(null);
useEffect(() => {
if (isAssign) {
setAutoStores(null);
return;
}
let alive = true;
setAutoStores(null);
apiGet<any>("/merchant/shop/list", {
shopType: 2,
status: 1,
includeSelfOperated: 1,
page: 1,
size: autoNum
})
.then((res: any) => {
if (!alive) return;
const records: any[] = res?.records || res?.list || [];
setAutoStores(
records.map((row: any) => ({
shopId: Number(row.shopId) || 0,
shopTitle: row.shopTitle || row.shopName || "",
shopLogo: row.shopLogo || "",
rating: toRating(row.shopStar),
address: row.shopDetailedAddress || "",
distance: toDistance(row.distance),
minOrder: toMoney(row.minOrderAmount ?? row.minOrder),
deliveryFee: toMoney(row.deliveryFee)
}))
);
})
.catch(() => {
if (alive) setAutoStores([]);
});
return () => {
alive = false;
};
}, [isAssign, autoNum]);

const stores: PreviewStore[] = isAssign? assignedStores: autoStores?? [];
const loading =!isAssign && autoStores === null;

/** 样式二商品行：按门店逐家拉真实商品（shopId 维度），无商品不渲染该行 */
const storeIdsKey = stores.map((store) => store.shopId).filter((id) => id > 0).join(",");
const [productsMap, setProductsMap] = useState<Record<number, PreviewProduct[]>>({});
useEffect(() => {
if (!isTwo ||!storeIdsKey) {
setProductsMap({});
return;
}
let alive = true;
const ids = storeIdsKey.split(",").map((id) => Number(id));
Promise.all(
ids.map((shopId) =>
apiGet<any>("/product/product/list", {
shopId,
productStatus: 1,
checkStatus: 1,
page: 1,
size: PRODUCT_ROW_SIZE
})
.then((res: any) => ({ shopId, products: (res?.records || res?.list || []) as PreviewProduct[]}))
.catch(() => ({ shopId, products: [] as PreviewProduct[]}))
)
).then((entries) => {
if (!alive) return;
const next: Record<number, PreviewProduct[]> = {};
entries.forEach((entry) => {
next[entry.shopId] = entry.products;
});
setProductsMap(next);
});
return () => {
alive = false;
};
}, [isTwo, storeIdsKey]);

const common = formatCommonStyle(m.moduleStyle?? {}, m.contentStyle?? {}, m.subTitle?? {});
const outerStyle = cssText(common.moduleStyle.boxPaddingTopBottom + common.moduleStyle.boxPadding + common.moduleStyle.backgroundColor);
const contentStyle = cssText(
common.moduleContentStyle.backgroundColor +
common.moduleContentStyle.backgroundImage +
common.moduleContentStyle.backgroundSize +
common.moduleContentStyle.boxRadius2 +
common.moduleContentStyle.boxShadow +
common.moduleContentStyle.paddingTopBottom +
common.moduleContentStyle.paddingLeftRight
);
const titleStyle = cssText(`font-size: ${m.subTitle?.titleFontSize}px; color: ${m.subTitle?.titleColor}; font-weight: ${m.subTitle?.titleFontBold};`);
const sts = m.storeTitleStyle?? storeNavDefaults.storeTitleStyle;
const storeTitleStyle: React.CSSProperties = {
fontSize: `${sts.titleFontSize?? 14}px`,
color: sts.titleColor || "#1a1a1a",
fontWeight: sts.titleFontBold?? 700
};
const boxBase = (index: number): React.CSSProperties => ({
backgroundColor: m.storeBackgroundColor || "#ffffff",
padding: `${m.storePaddingY?? 0}px ${m.storePaddingX?? 0}px`,
borderRadius: `${m.storeRadius?? 0}px`,
overflow: "hidden",
...(index > 0? { marginTop: `${m.storeGap?? 15}px`}: {})
});
const storeTitle = (store: PreviewStore) => store.shopTitle || (store.shopId? `门店${store.shopId}`: "");
const emptyText = loading ? "加载中…" : isAssign ? "请在右侧选择门店" : "暂无门店数据";
const gap = Number(m.productGap ?? 8);

return (
    <div className="stn-root" style={outerStyle}>
        <div style={contentStyle}>
            {!isTwo && Number(m.subTitle?.showTitle ?? 1) !== 0 && (
                <div className="stn-header" style={{ padding: `${m.titlePaddingY ?? 0}px ${m.titlePaddingX ?? 0}px` }}>
                    <span className="stn-pin" />
                    <span className="stn-line1" style={titleStyle}>{String(m.subTitle?.titleText ?? "").trim() || "附近门店"}</span>
                    {stores.length > 0 && <span className="stn-count">{stores.length} 家</span>}
                </div>
            )}
            {!stores.length && <div className="stn-empty">{emptyText}</div>}
            {stores.map((store, index) => {
                const products = productsMap[store.shopId] ?? [];
                const title = storeTitle(store);
                return (
                    <div key={store.shopId ?? index} className={isTwo ? "stn-card" : "stn-list"} style={boxBase(index)}>
                        <div className="stn-row">
                            <div className="stn-logo">
                                {store.shopLogo ? <img src={imageFormat(store.shopLogo)} alt="" /> : Array.from(title || "店")[0]}
                            </div>
                            <div className="stn-main">
                                <div className="stn-title">
                                    {Number(sts.showTitle ?? 1) !== 0 && <span className="stn-line1" style={storeTitleStyle}>{title}</span>}
                                    {isTwo && Number(m.showFollow) === 1 && <span className="stn-follow">关注</span>}
                                </div>
                                <div className="stn-meta">
                                    {Number(m.showRating) === 1 && store.rating != null && <span className="stn-star">★ {store.rating.toFixed(1)}</span>}
                                    {isTwo && Number(m.showMinOrder) === 1 && store.minOrder != null && <span>起送 ¥{store.minOrder}</span>}
                                    {isTwo && Number(m.showDeliveryFee) === 1 && store.deliveryFee != null &&
                                        <span>{Number(store.deliveryFee) === 0 ? "免配送费" : `配送费 ¥${store.deliveryFee}`}</span>}
                                    {Number(m.showDistance) === 1 && store.distance != null && <span>{formatDistance(store.distance)}</span>}
                                </div>
                                {!isTwo && store.address && <div className="stn-address stn-line1">{store.address}</div>}
                            </div>
                            {!isTwo && <span className="stn-arrow">›</span>}
                        </div>
                        {isTwo && products.length > 0 && (
                            <div className="stn-products" style={{ gap }}>
                                {products.map((product, productIndex) => (
                                    <div className="stn-product" key={product.productId ?? productIndex} style={{ width: `calc(25% - ${gap * 0.75}px)` }}>
                                        <div className="stn-product-image">
                                            {(product.picThumb || product.picUrl) && <img src={imageFormat(product.picThumb || product.picUrl)} alt="" />}
                                        </div>
                                        {Number(m.showProductName) === 1 && product.productName && (
                                            <div className={Number(m.productNameRow) === 2 ? "stn-line2" : "stn-line1"}>{product.productName}</div>
                                        )}
                                        {Number(m.showProductPrice) === 1 && product.productPrice != null && product.productPrice !== "" &&
                                            <div className="stn-price">¥{product.productPrice}</div>}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    </div>
);
}
