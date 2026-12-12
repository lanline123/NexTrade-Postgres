// 本地存储键（照抄原产物主包：seller_* 前缀 + 旧键迁移）
export const TOKEN_KEY = "seller_token";
export const USER_INFO_KEY = "seller_userInfo";
export const IDENTITY_READY_KEY = "seller_identity_ready";
export const ADMIN_TYPE_KEY = "seller_adminType";
export const SHOP_ID_KEY = "seller_shopId";
export const SHOP_TYPE_KEY = "seller_shopType";
export const SHOP_INFO_KEY = "seller_shopInfo";
export const AUTH_LIST_KEY = "seller_authList";

// 旧键迁移：token/userInfo -> seller_*；adminType/shopId/shopType/shopInfo -> seller_*，迁移后删旧键
(function migrateAuthKeys() {
    if (!uni.getStorageSync("seller_auth_migrated")) {
        const token = uni.getStorageSync("token");
        if (token && !uni.getStorageSync(TOKEN_KEY)) uni.setStorageSync(TOKEN_KEY, token);
        const userInfo = uni.getStorageSync("userInfo");
        if (userInfo && !uni.getStorageSync(USER_INFO_KEY)) uni.setStorageSync(USER_INFO_KEY, userInfo);
        uni.removeStorageSync("token");
        uni.removeStorageSync("userInfo");
        uni.setStorageSync("seller_auth_migrated", 1);
    }
    if (!uni.getStorageSync("seller_auth_migrated_v2") && uni.getStorageSync(TOKEN_KEY)) {
        if (!uni.getStorageSync(ADMIN_TYPE_KEY)) {
            const pairs: [string, string][] = [
                ["adminType", ADMIN_TYPE_KEY],
                ["shopId", SHOP_ID_KEY],
                ["shopType", SHOP_TYPE_KEY],
                ["shopInfo", SHOP_INFO_KEY]
            ];
            pairs.forEach(([oldKey, newKey]) => {
                const value = uni.getStorageSync(oldKey);
                if (value && !uni.getStorageSync(newKey)) uni.setStorageSync(newKey, value);
            });
        }
        uni.setStorageSync("seller_auth_migrated_v2", 1);
    }
})();
