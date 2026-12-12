import request from "@/utils/request";

export const getVendorProductPage = (params: any) => request({ url: "vendor/product/clientPage", method: "GET", params });
export const vendorProductImport = (data: any) => request({ url: "product/product/vendorProductImport", method: "POST", data });
export const getVendorMaxPrice = (params: any) => request({ url: "product/product/getVendorMaxPrice", method: "GET", params });
