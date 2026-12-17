import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Image, View } from "@tarojs/components";

import { getQrCode } from "@/api/common";

interface Props {
    /** 二维码内容（旧 value） */
    value?: string;
    /** 兼容旧 modelValue（生成图片 URL 回传走 onUpdateModelValue/onSuccess） */
    modelValue?: string;
    id?: string;
    size?: number;
    fileType?: string;
    show?: boolean;
    margin?: number;
    /** true：生成后立即导出并回调 success（旧 immediatelyCreate） */
    immediatelyCreate?: boolean;
    onUpdateModelValue?: (url: string) => void;
    onSuccess?: (url: string) => void;
}

export interface TigQrcodeRef {
    /** 旧 defineExpose.getFilePath：导出当前二维码图片并回调 success */
    getFilePath: () => void;
    /** 旧 defineExpose.drawQrcode：重新生成 */
    drawQrcode: () => Promise<void>;
}

/**
 * 二维码（自旧 tig-qrcode.vue 对位移植，生成方式按本项目既定决策变更）。
 * 旧版用 uqrcodejs 在本地 canvas 生成；重构版未引入该依赖，项目既有
 * 范式（pages/salesman/src/qrcode.ts）已改为后端 common/util/qrCode
 * 生成图片。success 语义与旧版一致：immediatelyCreate 时生成后自动回调，
 * 否则等外部经 ref 调 getFilePath() 才回调；show=false 时离屏生成不展示。
 */
const TigQrcode = forwardRef<TigQrcodeRef, Props>(function TigQrcode(
    { value = "https://www.tigshop.com/", modelValue: _modelValue, id = "qrcode", size = 200, fileType: _fileType = "png", show = true, margin: _margin = 5, immediatelyCreate = false, onUpdateModelValue, onSuccess },
    ref
) {
    void _modelValue;
    void _fileType;
    void _margin;
    const [url, setUrl] = useState("");
    const urlRef = useRef("");
    const callbacksRef = useRef({ onUpdateModelValue, onSuccess });
    callbacksRef.current = { onUpdateModelValue, onSuccess };

    const drawQrcode = useCallback(async () => {
        try {
            const img: any = await getQrCode(value);
            const src = typeof img === "string" ? img : img?.url || img?.data || "";
            if (!src) return;
            urlRef.current = src;
            setUrl(src);
            callbacksRef.current.onUpdateModelValue?.(src);
            if (immediatelyCreate) {
                // 旧版绘制完成后延时 100ms 再导出，避免真机导出不完整
                setTimeout(() => callbacksRef.current.onSuccess?.(src), 100);
            }
        } catch {
            // 静默降级：二维码拉取失败不阻塞页面（与现行海报链路一致）
        }
    }, [value, immediatelyCreate]);

    useEffect(() => {
        void drawQrcode();
    }, [drawQrcode]);

    useImperativeHandle(ref, () => ({
        getFilePath: () => {
            if (urlRef.current) {
                callbacksRef.current.onSuccess?.(urlRef.current);
            } else {
                void drawQrcode().then(() => {
                    if (urlRef.current) callbacksRef.current.onSuccess?.(urlRef.current);
                });
            }
        },
        drawQrcode
    }));

    // 旧 show=false：canvas 移出屏幕（fixed/left:-9999px）但仍生成导出
    return (
        <View
            id={id}
            style={
                show
                    ? { width: `${size}px`, height: `${size}px` }
                    : { position: "fixed", top: 0, left: "-9999px", zIndex: -100, width: `${size}px`, height: `${size}px` }
            }
        >
            {url ? <Image src={url} style={{ width: `${size}px`, height: `${size}px` }} /> : null}
        </View>
    );
});

export default TigQrcode;
