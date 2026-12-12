import { useConfigStore } from "@/store/config";
import { getSecret } from "@/utils/crypto";
import { TOKEN_KEY, ADMIN_TYPE_KEY, SHOP_ID_KEY } from "@/utils/storage";

// 文件上传不走统一封装：手拼 origin + /adminapi/... 与 header（照抄原产物各页拼法）
export function uploadFile(path: string, filePath: string, options: { formData?: Record<string, any>; onlyAuthAndSecret?: boolean } = {}): Promise<any> {
    const header: Record<string, any> = options.onlyAuthAndSecret
        ? {
              Authorization: "Bearer " + (uni.getStorageSync(TOKEN_KEY) || ""),
              Secret: getSecret()
          }
        : {
              Authorization: "Bearer " + (uni.getStorageSync(TOKEN_KEY) || ""),
              "X-Client-Type": useConfigStore().XClientType,
              "X-ADMIN-TYPE": uni.getStorageSync(ADMIN_TYPE_KEY) || "admin",
              "X-Shop-Id": uni.getStorageSync(SHOP_ID_KEY) || 0,
              Secret: getSecret()
          };
    return new Promise((resolve, reject) => {
        uni.uploadFile({
            url: location.origin + "/adminapi/" + path,
            filePath,
            name: "file",
            formData: options.formData,
            header,
            success: (res) => {
                try {
                    resolve(JSON.parse(res.data));
                } catch {
                    resolve(res.data);
                }
            },
            fail: reject
        });
    });
}

export const uploadGalleryImg = (filePath: string, galleryId?: number | string) =>
    uploadFile("setting/galleryPic/uploadImg" + (galleryId !== undefined ? `?galleryId=${galleryId}` : ""), filePath);
export const uploadGalleryVideo = (filePath: string) => uploadFile("setting/galleryVideoInfo/uploadVideo", filePath);
export const uploadUserImg = (filePath: string) => uploadFile("user/user/uploadImg", filePath, { onlyAuthAndSecret: true });
