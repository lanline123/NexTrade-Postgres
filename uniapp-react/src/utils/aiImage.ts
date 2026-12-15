/**
 * 买家发图片（AI 客服接口约定 11.12）：选图校验、上传返回解析
 * 一次一张；10MB 以内；只收 jpg、jpeg、png、webp（Q55）
 */

export const AI_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const AI_IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];
const AI_IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"];

export interface AiImageFile {
    /** 本地临时路径（H5 是 blob: 地址，没有扩展名） */
    url?: string;
    name?: string;
    /** H5 File.type（image/png），其他端可能是 "image" 或没有 */
    type?: string;
    size?: number;
}

const extensionOf = (value = "") => {
    const match = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(value);
    return match ? match[1].toLowerCase() : "";
};

/**
 * 选图后校验：返回 "" 可以上传；"size" 超过 10MB；"format" 格式不对。
 * 先看文件名、再看路径的扩展名，都没有时看 MIME；三者都看不出来的放行，由后端按上传记录再校验（Q55）
 */
export function checkAiImage(file: AiImageFile): "" | "size" | "format" {
    const extension = extensionOf(file.name) || extensionOf(file.url);
    if (extension) {
        if (!AI_IMAGE_EXTENSIONS.includes(extension)) return "format";
    } else if (file.type && file.type.includes("/") && !AI_IMAGE_MIMES.includes(file.type.toLowerCase())) {
        return "format";
    }
    if (Number(file.size) > AI_IMAGE_MAX_BYTES) return "size";
    return "";
}

export type AiImageUpload = { ok: true; picUrl: string; picThumb: string } | { ok: false; message: string };

/**
 * uni.uploadFile 的返回（11.12.1，沿用 GalleryPicUploadVO，只用 picUrl、picThumb）。
 * HTTP 非 2xx、不是 JSON、code 非 0、data 为空或没有 picUrl 都算失败；后端给了 message 就带上
 */
export function parseAiImageUpload(res: { statusCode?: number; data?: unknown }): AiImageUpload {
    let body: any = res?.data;
    if (typeof body === "string") {
        try {
            body = JSON.parse(body);
        } catch {
            body = null;
        }
    }
    // code 为 0 时 message 是“success”，不能拿来提示
    const message = body && body.code !== 0 && typeof body.message === "string" ? body.message : "";
    if (res?.statusCode && (res.statusCode < 200 || res.statusCode >= 300)) return { ok: false, message };
    if (!body || body.code !== 0) return { ok: false, message };
    const picUrl = body.data && typeof body.data.picUrl === "string" ? body.data.picUrl : "";
    if (!picUrl) return { ok: false, message: "" };
    return { ok: true, picUrl, picThumb: typeof body.data.picThumb === "string" && body.data.picThumb ? body.data.picThumb : picUrl };
}
