import { useState } from "react";
import { Button } from "@douyinfe/semi-ui";
import ProductPickerModal from "../../../../../components/ProductPickerModal";
import { editorStore, useEditorSelector } from "../../../store/editorStore";
import { useI18n } from "../../../../../i18n";

export default function PreviewSamplePicker() {
    const { t } = useI18n();
    const previewProductId = useEditorSelector(state => state.previewProductId);
    const [pickerVisible, setPickerVisible] = useState(false);
    const pickedName = useEditorSelector(state => state.previewProductName);

    return (
        <div>
            <div style={{ fontSize: 13, color: "#1c1f23", marginBottom: 8 }}>
                {previewProductId > 0 ? pickedName || `${t("商品")} #${previewProductId}` : t("完美商品（默认示例）")}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
                <Button size="small" onClick={() => setPickerVisible(true)}>
                    {previewProductId > 0 ? t("更换真实商品") : t("选择真实商品")}
                </Button>
                {previewProductId > 0 ? (
                    <Button
                        size="small"
                        onClick={() => {
                            editorStore.setPreviewProductId(0);
                        }}
                    >
                        {t("恢复完美商品")}
                    </Button>
                ) : null}
            </div>
            <div style={{ fontSize: 12, color: "#86909c", marginTop: 8 }}>{t("完美商品展示已开启模块的示例内容。选择真实商品可查看实际资料和活动。仅影响本次预览。")}</div>
            <ProductPickerModal
                visible={pickerVisible}
                selectedIds={previewProductId > 0 ? [previewProductId] : []}
                multiple={false}
                max={1}
                onOk={(ids, rows) => {
                    const id = ids[0];
                    if (id) {
                        editorStore.setPreviewProductId(id, rows[0]?.productName);
                    }
                    setPickerVisible(false);
                }}
                onCancel={() => setPickerVisible(false)}
            />
        </div>
    );
}
