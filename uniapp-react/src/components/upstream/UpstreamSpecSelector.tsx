import { View, Text } from "@tarojs/components";
import { parseFormSchema, type UpstreamSpec } from "@/api/upstream";
import { t } from "@/utils/i18n";
import FormatPrice from "@/components/format-price/FormatPrice";
import "./UpstreamSpecSelector.scss";

/**
 * 上游货源规格选择区（我方新增）：该商品有上游规格时渲染。
 * 库存显示精确数字（上游实时 stock）；0 或状态无货/失效时置灰标售罄不可选。
 */
export default function UpstreamSpecSelector({
    specs,
    selectedSkuId,
    onSelect
}: {
    specs: UpstreamSpec[];
    selectedSkuId?: number;
    onSelect: (spec: UpstreamSpec) => void;
}) {
    if (!specs.length) return null;
    // 选中判定（2026-12-09 双层改造）：SKU 精确命中优先，未命中回落
    // 商品级规格（skuId = 0），与后端 resolve_binding 同口径。
    const selected =
        specs.find((spec) => Number(spec.skuId) === Number(selectedSkuId || 0)) ||
        specs.find((spec) => Number(spec.skuId) === 0);
    return (
        <View className="upstream-spec">
            <View className="upstream-spec__title">{t("规格")}</View>
            <View className="upstream-spec__list">
                {specs.map((spec) => {
                    const active = selected?.bindingId === spec.bindingId;
                    const soldOut = Number(spec.stock) <= 0 || spec.status !== 1;
                    return (
                        <View
                            key={spec.bindingId}
                            className={`upstream-spec__tag${active ? " is-active" : ""}${soldOut ? " is-disabled" : ""}`}
                            onClick={() => {
                                if (!soldOut) onSelect(spec);
                            }}
                        >
                            <Text className="upstream-spec__name">{spec.displayName}</Text>
                            <Text className="upstream-spec__meta">
                                <FormatPrice base showText={false} priceData={spec.salePrice} /> · {t("库存")} {Number(spec.stock)}
                            </Text>
                            {soldOut ? (
                                <Text className="upstream-spec__soldout">{spec.status === 3 ? t("已失效") : t("售罄")}</Text>
                            ) : null}
                        </View>
                    );
                })}
            </View>
            {selected ? (
                <View className="upstream-spec__foot">
                    <Text>
                        {t("库存")} {Number(selected.stock)} {t("件")}
                        {selected.fulfillmentType === "buff"
                            ? selected.fulfillmentMode === "link"
                                ? ` · ${parseFormSchema(selected.formSchema)?.timing === "after" ? t("付款后在订单中填写") : t("付款后凭履约链接填写")}`
                                : ` · ${t("下单时需填写履约表单")}`
                            : ` · ${t("付款后自动交付")}`}
                    </Text>
                </View>
            ) : null}
        </View>
    );
}
