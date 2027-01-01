import { useState } from "react";
import { View, Image, RichText, Video } from "@tarojs/components";
import DeliveryFiles from "@/components/deliveryFiles";
import DeliveryLinks from "@/components/deliveryLinks";
import { imageFormat } from "@/utils/format";
import { formatRichText } from "@/utils";
import { t } from "@/utils/i18n";
import type { DeliveryFileItem } from "@/api/product/product";
import "./PaidReading.scss";

type Props = {
    isBuy?: number;
    skuId?: number;
    paidContent?: any[] | string;
    deliveryFiles?: DeliveryFileItem[];
};
const src = (url: string) => (url?.startsWith("data:image/") ? url : imageFormat(url || ""));
export function ownedContent(value: Props["paidContent"], skuId?: number) {
    const list = Array.isArray(value)
        ? value
        : typeof value === "string" && value
          ? [{ type: "text", html: value }]
          : [];
    return list.filter(
        (item) =>
            item && (item.type !== "unit" || !skuId || item.ownedSkuIds?.includes(Number(skuId))),
    );
}
function Body({ item, files }: { item: any; files: DeliveryFileItem[] }) {
    if (item.legacy) return <Body files={files} item={item.legacy} />;
    if (item.videoUrl) return <Video src={imageFormat(item.videoUrl)} controls />;
    if (item.pic) return <Image className="paid-photo" src={src(item.pic)} mode="widthFix" />;
    if (item.html)
        return (
            <>
                <RichText nodes={formatRichText(item.html)} />
                <DeliveryLinks html={item.html} />
            </>
        );
    return (
        <>
            {(
                item.parts || [
                    { pic: !!item.image, src: item.image, text: item.body, caption: item.body },
                ]
            ).map((part: any, index: number) =>
                part.kind === "link" ? (
                    <DeliveryLinks key={index} url={part.url} label={part.label} />
                ) : part.kind === "file" ? (
                    files.some(f=>f.fileId===part.fileId) ?
                    <DeliveryFiles key={index} files={files.filter(f=>f.fileId===part.fileId)} /> :
                    <View key={index}>{t("附件暂不可用")}</View>
                ) : part.pic ? (
                    <View key={index}>
                        <Image className="paid-photo" mode="widthFix" src={src(part.src)} />
                        {part.caption && <View className="paid-caption">{part.caption}</View>}
                    </View>
                ) : (
                    <View className="paid-paragraph" key={index}>
                        {part.text}
                    </View>
                ),
            )}
        </>
    );
}
export default function PaidReading({ isBuy, skuId, paidContent, deliveryFiles = [] }: Props) {
    const [opened, open] = useState<number | null>(null);
    const list = ownedContent(paidContent, skuId);
    if (isBuy !== 1 || !list.length)
        return (
            <View className="paid-lock">
                {t(isBuy === 1 ? "当前规格尚未解锁，请选择已购买的规格" : "购买后可查看付费内容")}
            </View>
        );
    const assigned = new Set(
        ownedContent(paidContent)
            .flatMap((x) => [x.fileId, ...(x.parts || []).filter((p:any)=>p.kind==="file").map((p:any)=>p.fileId)])
            .filter(Boolean),
    );
    return (
        <View className="paid-reading">
            {list.map((item, i) =>
                item.type === "unit" ? (
                    <View className="paid-unit" key={item.id ?? i}>
                        <View
                            className="paid-heading"
                            onClick={() => open(opened === i ? null : i)}
                        >
                            <View>{item.title}</View>
                            <View>{opened === i ? "−" : "＋"}</View>
                        </View>
                        {opened === i && (
                            <View className="paid-body">
                                {item.k === 2 ? (
                                    item.fileId ? (
                                        <DeliveryFiles
                                            files={deliveryFiles.filter(
                                                (f) => f.fileId === item.fileId,
                                            )}
                                        />
                                    ) : (
                                        t("附件暂不可用")
                                    )
                                ) : (
                                    <Body files={deliveryFiles} item={item} />
                                )}
                            </View>
                        )}
                    </View>
                ) : (
                    <Body key={i} files={deliveryFiles} item={item} />
                ),
            )}
            <DeliveryFiles files={deliveryFiles.filter((f) => !assigned.has(f.fileId))} />
        </View>
    );
}
