// 获取地址列表类型
export interface RegionFilterState {
    data: [];
    code: number;
    message: string;
}

export interface AddressFilterParams {
    page: number;
    size: number;
    /** 同城配送参与店铺（逗号串，取自结算页 cartList[].shopId；v6 同名字段） */
    shopIds?: string;
    /** 同城配送单店简写（与 shopIds 合并） */
    shopId?: number;
    /** 配送方式：1 物流配送，2 自提，3 同城配送（仅 3 时判定 isAvailable） */
    deliveryType?: number;
}

export interface AddressResponse {
    code: number;
    message: string;
    data: AddressData;
}

export interface AddressData {
    records: AddressFilterResult[];
    total: number;
    size: number;
    current: number;
    pages: number;
}

export interface AddressFilterResult {
    countryCode?: string;
    countryName?: string;
    mobileAreaCode?: string;
    internationalMobile?: string;
    addressData?: Record<string, string>;
    formattedAddress?: string;
    fullAddress?: string;
    isInvalid?: boolean;
    regionName: string;
    addressId: number;
    userId: number;
    consignee: string;
    email: string;
    regionNames: string[];
    address: string;
    postcode?: string;
    addressTag?: string;
    telephone: string;
    mobile: string;
    isSelected: number;
    isDefault: number;
    latitude?: number | null;
    longitude?: number | null;
    /** 同城配送场景下地址是否在配送范围内；无同城上下文为 null（未判定） */
    isAvailable?: boolean | number | null;
}

/* 地址详情 */
export interface AddressDetailResponse {
    data: Item;
    code: number;
    message: string;
}

export interface Item {
    addressId: number;
    addressTag: string;
    countryCode?: string;
    countryName?: string;
    internationalMobile?: string;
    addressData?: Record<string, string>;
    formattedAddress?: string;
    fullAddress?: string;
    userId: number;
    consignee: string;
    email: string;
    regionIds: number[];
    regionNames: string[];
    address: string;
    postcode: string;
    telephone: string;
    mobile: string;
    mobileAreaCode?: string;
    isDefault: number;
    isSelected: number;
}

export interface CityRegionResponse {
    code: number;
    message: string;
    data: CityRegionData;
}

export interface CityRegion {
    regionId: number;
    regionName: string;
    parentId: number;
    level: number;
    isHot: number;
    firstWord: string;
}

export interface CityRegionData {
    hot: Array<CityRegion>;
    city: Array<CityRegion>;
}
