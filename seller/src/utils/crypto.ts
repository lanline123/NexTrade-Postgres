import AES from "crypto-js/aes";
import Utf8 from "crypto-js/enc-utf8";
import ECB from "crypto-js/mode-ecb";
import Pkcs7 from "crypto-js/pad-pkcs7";

// AES-ECB/Pkcs7 加密（密钥照抄原产物主包 IE/EE 函数）
export function encryptAes(text: string | number, key = "XwKsGlMcdPMEhR1B"): string {
    const keyParsed = Utf8.parse(key);
    const textParsed = Utf8.parse(String(text));
    return AES.encrypt(textParsed, keyParsed, { mode: ECB, padding: Pkcs7 }).toString();
}

// 请求头 Secret：秒级时间戳加密
export const getSecret = (): string => encryptAes(Math.floor(Date.now() / 1000), "TigShopApiSecret");
