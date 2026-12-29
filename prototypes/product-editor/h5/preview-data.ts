const get = () => window.liveProduct;
export const getProductDetail = async () => structuredClone(get());
export const getProductSkuDetail = async ({ skuId }) => {
  const { skuList, item } = get();
  const sku = skuList.find((x) => x.skuId === skuId);
  return {
    sku,
    price: sku?.skuPrice ?? item.productPrice,
    marketPrice: sku?.marketPrice ?? item.marketPrice,
    stock: sku?.skuStock ?? item.productStock,
    promotion: [],
  };
};
export const getBatchProductAvailability = async () => [];
export const getProductAmount = async () => [];
export const getCategoryProduct = async () => ({ records: get().related });
