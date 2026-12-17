import { SettingsTabs } from "../../../shared/SettingsTabs";
import { Section, FrameSettingsField, TitleSettingsField, ColorField } from "../../../shared/InspectorFields";
import { TemplateOptions } from "../../../shared/templateIcon";
import ActivityFrameFields from "../../../shared/ActivityFrameFields";
import ProductsSourceField from "../../../shared/ProductsSourceField";
import { useI18n } from "../../../../../i18n";

const layouts = [
    { value: 1, label: "一行一个", icon: "up2end" },
    { value: 2, label: "一行两个", icon: "small" },
    { value: 3, label: "一行三个", icon: "three" },
    { value: 4, label: "一大两小", icon: "hybrid" },
    { value: 5, label: "详细列表", icon: "list" },
    { value: 6, label: "横向滑动", icon: "swipe" },
    { value: 7, label: "轮播滑动", icon: "indicator-1" }
];

export default function ProductSettings({ data, onChange }: {
    data: Record<string, any>; onChange: (patch: Record<string, any>) => void;
}) {
    const { t } = useI18n();
    const props = { data, onChange };
    return (
        <div className="h5-editor-settings-body">
            <SettingsTabs tabs={["商品", "样式", "标题", "边距"]}>
                <>
                    <Section title="商品排版">
                        <TemplateOptions tiles label="商品排版" value={data.style} options={layouts}
                            onChange={style => onChange({ style })} />
                        {Number(data.style) === 2 && <p className="ad-hint">{t("可在「样式」中开启瀑布流。")}</p>}
                        {Number(data.style) === 7 && <ColorField {...props} field="swiperPageColor" label="指示器颜色" />}
                    </Section>
                    <Section title="商品来源">
                        <ProductsSourceField {...props} />
                    </Section>
                </>
                <ActivityFrameFields {...props} hideStyle allowBrief={Number(data.style) === 7} />
                <TitleSettingsField {...props} titleType="product" />
                <FrameSettingsField {...props} field="" />
            </SettingsTabs>
        </div>
    );
}
