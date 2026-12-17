import { useI18n } from "../../../../../i18n";
import { AdPictureList, MAX_PICTURES } from "../../../shared/AdPictureList";
import { SettingsTabs } from "../../../shared/SettingsTabs";
import { Section, Choices, Pixels, ColorField, TitleSettingsField, FrameSettingsField } from "../../../shared/InspectorFields";
import { SwitchField } from "../../../shared/settingWidgets";
import { TemplateOptions } from "../../../shared/templateIcon";

type Props = { data: Record<string, any>; onChange: (patch: Record<string, any>) => void; second?: boolean };

const layouts = [
    { id: 1, name: "单列", icon: "up2end", hint: "建议宽度 750 px，高度自适应" },
    { id: 5, name: "双列", icon: "cuberow" },
    { id: 6, name: "三列", icon: "cuberow2" },
    { id: 7, name: "四列", icon: "cuberow1" },
    { id: 2, name: "轮播海报", icon: "carousel", hint: "手机端建议 750 × 350 px，图片高度保持一致。PC 端建议宽度至少 1500 px。" },
    { id: 3, name: "横滑大图", icon: "big-slide", hint: "单图占屏宽 80%，建议宽度 600 px，高度统一" },
    { id: 4, name: "横滑小图", icon: "small-slide", hint: "单图占屏宽 40%，建议宽度 300 px，高度统一" }
];

function Pictures({ data, onChange, second }: Props) {
    const { t } = useI18n();
    const layout = layouts.find(item => item.id === Number(data.picType)) ?? layouts[0];
    const props = { data, onChange };
    return (
        <>
            <Section title="图片排版">
                <TemplateOptions label="图片排版" tiles value={layout.id}
                    options={layouts.map(item => ({ value: item.id, label: item.name, icon: item.icon }))}
                    onChange={picType => onChange({ picType })} />
                {layout.hint && <p className="ad-hint">{t(layout.hint)}</p>}
            </Section>
            {layout.id === 2 && (
                <Section title="轮播设置">
                    <Choices {...props} field="swiperPreView" label="每屏图片" options={second ? ["1 张", "2 张", "3 张", "4 张"] : ["1 张", "2 张", "3 张"]} />
                    {second && <SwitchField {...props} field="showIndicator" label="显示指示器" />}
                    {(!second || Number(data.showIndicator) === 1) && <>
                    <Choices {...props} field="picPageType" label="指示器" options={["样式一", "样式二", "样式三"]}
                        icons={["indicator-1", "indicator-2", "indicator-3"]} />
                    <ColorField {...props} field="swiperPageColor" label="指示器颜色" />
                    </>}
                </Section>
            )}
            <Section title="广告图片" action={<span className="ad-count">{data.picList?.length ?? 0} / {MAX_PICTURES}</span>}>
                <AdPictureList
                    items={Array.isArray(data.picList) ? data.picList : []}
                    hint={layout.hint}
                    onChange={picList => onChange({ picList })}
                />
            </Section>
            <Section title="图片样式">
                <Pixels {...props} field="imgPadding" label="图片边距" />
                <Choices {...props} field="picRadioStyle" label="图片边角" options={["直角", "圆角"]} />
                <SwitchField {...props} field="isFluxWidth" label="PC 端通宽" />
            </Section>
        </>
    );
}

export default function ImageAdSettings(props: Props) {
    return <SettingsTabs tabs={["图片", "标题", "边距"]}>
        <Pictures {...props} />
        <TitleSettingsField {...props} />
        <FrameSettingsField {...props} />
    </SettingsTabs>;
}
