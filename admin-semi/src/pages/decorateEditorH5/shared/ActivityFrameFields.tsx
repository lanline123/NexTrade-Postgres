import { useI18n } from "../../../i18n";
import { Section, Choices, Pixels } from "./InspectorFields";
import { ChoiceGroup } from "./ChoiceGroup";
import { TemplateOptions } from "./templateIcon";
import { RadioRowField, BuyBtnStyleRadio } from "./settingWidgets";

interface Props {
    data: Record<string, any>;
    onChange: (patch: Record<string, any>) => void;
    allowBrief?: boolean;
    hideTextAlign?: boolean;
    hideBuyBtnStyle?: boolean;
    useGoodsRadiusSlider?: boolean;
    hideStyle?: boolean;
    hideWaterfall?: boolean;
}

const SHOW = [{ value: 1, label: "显示" }, { value: 0, label: "不显示" }];
const layouts = [
    { value: 1, label: "一行一个", icon: "up2end" },
    { value: 2, label: "一行两个", icon: "small" },
    { value: 5, label: "详细列表", icon: "list" },
    { value: 6, label: "横向滑动", icon: "swipe" }
];

export function GoodsStylePicker({ data, onChange, field = "goodsStyle" }: Props & {
    field?: "goodsStyle" | "productCardStyle" | "boxStyle" | "cardStyle";
}) {
    const values = field === "cardStyle" ? ["noBorderWhite", "shadow", "border", "transparent"] : [1, 2, 3, 4];
    return <ChoiceGroup label="商品卡样式" tiles value={data[field]}
        options={["标准", "投影", "描边", "透明底"].map((label, i) => ({ label, value: values[i], sample: i + 1 }))}
        render={option => <span aria-hidden="true" className="ad-card-sample" data-style={option.sample}><i /></span>}
        onChange={value => onChange({ [field]: value })} />;
}

export default function ActivityFrameFields({
    data, onChange, allowBrief, hideTextAlign, hideBuyBtnStyle, useGoodsRadiusSlider, hideStyle, hideWaterfall
}: Props) {
    const props = { data, onChange };
    const { t } = useI18n();
    return (
        <>
            {!hideStyle && <Section title="商品排版">
                <TemplateOptions tiles label="商品排版" options={layouts} value={data.style} onChange={style => onChange({ style })} />
            </Section>}
            <Section title="商品卡样式">
                <GoodsStylePicker {...props} />
                {!hideWaterfall && Number(data.style) === 2 && <>
                    <RadioRowField {...props} field="waterfall" label="瀑布流" options={[{ value: 1, label: "启用" }, { value: 0, label: "关闭" }]} />
                    {Number(data.waterfall) === 1 && <p className="ad-hint">{t("建议只在页面底部使用一个瀑布流模块。")}</p>}
                </>}
                {useGoodsRadiusSlider
                    ? <Pixels {...props} field="goodsRadius" label="商品卡圆角" />
                    : <Choices {...props} field="goodsRadioStyle" label="商品卡边角" options={["直角", "圆角"]} />}
                <RadioRowField {...props} field="goodsNamePadding" label="商品信息边距"
                    options={[{ value: 1, label: "有边距" }, { value: 0, label: "无边距" }]} />
                <Pixels {...props} field="goodsPadding" label="商品边距" max={50} />
            </Section>
            <Section title="商品信息">
                {!hideTextAlign && <Choices {...props} field="textAlign" label="文本对齐" options={["左对齐", "居中对齐"]} />}
                <Choices {...props} field="textWeight" label="文字粗细" options={["常规体", "加粗体"]} />
                <Choices {...props} field="goodsNameRow" label="商品名称行数" options={["1行", "2行"]} />
                <RadioRowField {...props} field="showName" label="商品名称" options={SHOW} />
                {allowBrief && Number(data.showName) === 1 && <RadioRowField {...props} field="showBrief" label="商品描述" options={SHOW} />}
                <RadioRowField {...props} field="showPrice" label="商品价格" options={SHOW} />
            </Section>
            {!hideBuyBtnStyle && <Section title="购买按钮样式">
                <BuyBtnStyleRadio value={data.buyBtnStyle} onChange={buyBtnStyle => onChange({ buyBtnStyle })} />
            </Section>}
        </>
    );
}
