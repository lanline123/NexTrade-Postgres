import { useRef } from "react";
import { GoodsStylePicker } from "../../../shared/ActivityFrameFields";
import ProductGroupEditor from "../../../shared/ProductGroupEditor";
import { Boxes, Check, Hand, Layers, LayoutGrid, Tag } from "lucide-react";
import {
SettingGroup,
SettingRow,
RadioRowField,
BuyBtnStyleField,
RangeField,
ColorField,
TextField,
PicSelectField,
PicLinkField,
DecDivider
} from "../../../shared/settingWidgets";
import { InputNumber } from "@douyinfe/semi-ui";
import { TemplateIconRadioField, TemplateIconRadioRowField} from "../../../shared/templateIcon";
import { SettingsTabs, ExtensionStyleSettings, PicFillTypeField} from "../../../shared/styleEdits";

import ProductInfoSelect from "../../../shared/ProductInfoSelect";
import ProductGroupSelect from "../../../shared/ProductGroupSelect";
import { cloneDeep, defaultBuyButtonStyle} from "../../../contract/sharedDefaults";
import { resolveObjBuyButton } from "../../../../../components/buyStyleObj";
import { usePcGlobalBuyStyle } from "../../../../decoratePc/previews/shared/PcBuyButton";
import BuyBtnFollowRow from "../../../shared/BuyBtnFollowRow";
import { useI18n} from "../../../../../i18n";
import { ProductCategoryField, ProductTagField } from "../../../../../components/decorate/ProductSourceSelect";

type Patch = Record<string, any>;
interface Props {
data: Record<string, any>;
onChange: (patch: Patch) => void;
}

const SHOW_OPTIONS = [
{ value: 1, label: "显示"},
{ value: 0, label: "不显示"}
];
const WEIGHT_ICON_OPTIONS = [
{ value: 400, label: "常规体", aSize: 14},
{ value: 700, label: "加粗体", aSize: 14, aBold: true}
];

function LinkInput({ value, onChangeValue}: { value: any; onChangeValue: (v: any) => void}) {
return <PicLinkField value={value?? null} onChange={(v) => onChangeValue(v)} />;
}

function ManualGroupEditor({ data, onChange, selection }: Props & { selection: { current: number } }) {
const { t} = useI18n();
const groups: Patch[] = Array.isArray(data.productGroups) ? data.productGroups : [];
const update = (productGroups: Patch[]) => onChange({ productGroups });
return (
<ProductGroupEditor selection={selection} groups={groups} onChange={update} onAdd={() => update([...groups, {
title: "",
subTitle: "",
productList: [],
bannerPic: {},
bannerLink: { link: { link: "", title: ""}, linkTitle: ""},
titleLink: { link: { link: "", title: ""}, linkTitle: ""}
}])}>
{(group, index) => {
const sub: Props = { data: group, onChange: patch => update(groups.map((item, i) => i === index ? { ...item, ...patch } : item)) };
const linkValue = group.titleLink?.link && typeof group.titleLink.link === "object"? group.titleLink.link: typeof group.titleLink?.link === "string"? { link: group.titleLink.link, title: "" }: null;
return (
<>
<TextField {...sub} field="title" label="主标题" placeholder="请输入标题内容" />
<TextField {...sub} field="subTitle" label="副标题" placeholder="请输入标题内容" />
<SettingRow label="更多链接">
<LinkInput
value={linkValue}
onChangeValue={(v) =>
sub.onChange({
titleLink: {...(group.titleLink || {}), link: v}
})
}
/>
</SettingRow>
<PicSelectField {...sub} field="bannerPic" label="自定义图片" />
<SettingRow label="选择商品" block>
<ProductInfoSelect
value={Array.isArray(group.productList)? group.productList: []}
onChange={(next) => sub.onChange({ productList: next})}
isMultiple
/>
<div style={{ color: "#646a73", fontSize: 12, lineHeight: 1.6, marginTop: 8}}>{t("提示：您可以通过拖拽进行商品排序")}</div>
</SettingRow>
</>
);
}}
</ProductGroupEditor>
);
}

function GroupSourceEditor({ data, onChange, selection }: Props & { selection: { current: number } }) {
const list: Array<Record<string, any>> = Array.isArray(data?.groupList)? data.groupList: [];
return (

<ProductGroupSelect
selection={selection}
value={list}
onChange={(next) => onChange({ groupList: next})}
isMultiple
type="productGroup"
showCustomImage
/>
);
}

function BuyBtnFields({ data, onChange}: Props) {
const btn = data?.buyBtnStyle && typeof data.buyBtnStyle === "object"? data.buyBtnStyle: cloneDeep(defaultBuyButtonStyle);
// 跟随全局：开启时下方字段显示全局当前值并置灰只读；写回永远合并进 btn
// （模块原值），全局值绝不写进模块数据——切回自定义即恢复模块原设置。
const global = usePcGlobalBuyStyle();
const following = Number(btn.followGlobal) === 1;
const effBtn = following? resolveObjBuyButton(btn, global): btn;
const sub: Props = { data: effBtn, onChange: (patch: Patch) => onChange({ buyBtnStyle: {...btn,...patch}})};
return (
<>
<RadioRowField
{...sub}
field="showBtn"
label="显示按钮"
options={[
{ value: 0, label: "不显示"},
{ value: 1, label: "显示"}
]}
/>
{Number(btn.showBtn) === 1? (
<>
<BuyBtnFollowRow data={btn} onChange={(patch: Patch) => onChange({ buyBtnStyle: {...btn,...patch}})} />
<div style={following? { opacity: 0.55, pointerEvents: "none" }: undefined}>
<SettingRow label="购买按钮图标样式" block>
<BuyBtnStyleField {...sub} field="btnType" visualSet="h5BtnType" customIcon={effBtn.iconImage} />
</SettingRow>
{Number(effBtn.btnType) === 5? <PicSelectField {...sub} field="iconImage" label="自定义图标图片" />: null}
<RangeField {...sub} field="iconSize" label="图标尺寸" min={12} max={40} />
<TextField {...sub} field="text" label="文字内容" placeholder="请输入按钮文字" />
</div>
<RadioRowField
{...sub}
field="wrap"
label="按钮换行"
options={[
{ value: 0, label: "不换行"},
{ value: 1, label: "换行"}
]}
/>
{Number(btn.wrap) === 1? (
<RadioRowField
{...sub}
field="wrapAlign"
label="换行后对齐"
options={[
{ value: 1, label: "居左"},
{ value: 2, label: "居中"},
{ value: 3, label: "居右"}
]}
/>
): null}
<div style={following? { opacity: 0.55, pointerEvents: "none" }: undefined}>
<RangeField {...sub} field="textSize" label="文字字号" min={10} max={24} />
<ColorField {...sub} field="textColor" label="文字颜色" resetValue="#ffffff" />
<ColorField {...sub} field="iconColor" label="图标颜色" resetValue="#ffffff" />
<RadioRowField
{...sub}
field="gradientType"
label="背景渐变方向"
options={[
{ value: "upDown", label: "上下"},
{ value: "leftRight", label: "左右"},
{ value: "diagonal", label: "斜向"},
{ value: "purity", label: "纯色"}
]}
/>
<ColorField {...sub} field="gradientColorA" label="背景渐变颜色A" resetValue="#333333" />
<ColorField {...sub} field="gradientColorB" label="背景渐变颜色B" resetValue="#333333" />
<RangeField {...sub} field="radius" label="按钮圆角" max={20} />
<RangeField {...sub} field="paddingTopBottom" label="按钮高度" max={10} />
<RangeField {...sub} field="paddingLeftRight" label="按钮宽度" max={10} />
</div>
</>
): null}
</>
);
}

const sources = [
    { value: "products", label: "手动选择", Icon: Hand },
    { value: "productGroup", label: "商品分组", Icon: Layers },
    { value: "category", label: "按分类", Icon: LayoutGrid },
    { value: "tag", label: "按标签", Icon: Tag },
    { value: "all", label: "全部商品", Icon: Boxes }
];

export default function ProductGroupingSettings({ data, onChange }: Props) {
    const { t } = useI18n();
    const manualSelection = useRef(0);
    const groupSelection = useRef(0);
    const pc = data?.productColor ?? {};
    const pcProps: Props = { data: pc, onChange: (patch: Patch) => onChange({ productColor: { ...pc, ...patch } }) };
    const gt = data?.groupTitle ?? {};
    const gtProps: Props = { data: gt, onChange: (patch: Patch) => onChange({ groupTitle: { ...gt, ...patch } }) };

    return (
        <div className="h5-editor-settings-body pg-settings">
            <SettingsTabs tabs={["商品", "展示", "配色", "标题"]}>
                <>
                    <section className="ad-section pg-source">
                        <header><h4>{t("商品来源")}</h4></header>
                        <div role="group" aria-label={t("商品来源")}>
                            {sources.map(({ value, label, Icon }) => {
                                const active = (data.productSource || "products") === value;
                                return <button type="button" key={value} aria-pressed={active}
                                    onClick={() => onChange(value === "tag" && !data.productTag
                                        ? { productSource: value, productTag: "best" } : { productSource: value })}>
                                    <Icon size={16} />{t(label)}{active && <Check size={14} />}
                                </button>;
                            })}
                        </div>
                    </section>
                    {data?.productSource === "productGroup" ? (
                        <GroupSourceEditor selection={groupSelection} data={data} onChange={onChange} />
                    ) : data?.productSource === "all" || data?.productSource === "category" || data?.productSource === "tag" ? (
                        <div style={{ padding: "0 16px 10px" }}>
                            <div style={{ color: "#646a73", fontSize: 12, lineHeight: 1.6, marginBottom: 8 }}>
                                {data?.productSource === "all"
                                    ? "自动展示全站上架商品（含门店商品），不分选项卡，仅保留第一组的标题与横幅外观；新上架商品会自动进入。"
                                    : data?.productSource === "category"
                                      ? "按所选分类自动展示商品，不分选项卡，仅保留第一组的标题与横幅外观；该分类新上架商品会自动进入。未选择分类时不展示商品。"
                                      : "按所选标签自动展示商品，不分选项卡，仅保留第一组的标题与横幅外观；新打标商品会自动进入。"}
                            </div>
                            {data?.productSource === "category" ? (
                                <ProductCategoryField
                                    // 共享件写标量 productCategoryId；存量路径数组取末级展示，改选后回写标量
                                    value={{ ...data, productCategoryId: Array.isArray(data?.productCategoryId) ? Number(data.productCategoryId[data.productCategoryId.length - 1]) || 0 : data?.productCategoryId }}
                                    onChange={onChange}
                                    showNumber={false}
                                />
                            ) : data?.productSource === "tag" ? (
                                <ProductTagField value={data} onChange={onChange} showNumber={false} />
                            ) : null}
                            <SettingRow label="商品数量">
                                <InputNumber
                                    value={Number(data?.productNum) || 100}
                                    min={1}
                                    style={{ width: 120 }}
                                    onChange={(v: any) => onChange({ productNum: Math.max(1, Number(v) || 1) })}
                                />
                            </SettingRow>
                        </div>
                    ) : (
                        <ManualGroupEditor selection={manualSelection} data={data} onChange={onChange} />
                    )}
                    </>
                    <>
                    <SettingGroup title="卡片布局">
                        <SettingRow label="商品卡片样式" block>
                            <GoodsStylePicker data={data} onChange={onChange} field="productCardStyle" />
                        </SettingRow>
                        <TemplateIconRadioField
                            data={data}
                            onChange={onChange}
                            field="listStyle"
                            label="列表样式"
                            options={[
                                { value: 1, label: "大图模式", icon: "up2end" },
                                { value: 2, label: "一行两个", icon: "small" },
                                { value: 3, label: "一行三个", icon: "three" },
                                { value: 4, label: "一行四个", icon: "cuberow1" },
                                { value: 5, label: "一大两小", icon: "hybrid" }
                            ]}
                        />
                        <RadioRowField
                            data={data}
                            onChange={onChange}
                            field="picScale"
                            label="图片比例"
                            options={[
                                { value: "3:2", label: "3:2" },
                                { value: "1:1", label: "1:1" },
                                { value: "3:4", label: "3:4" },
                                { value: "16:9", label: "16:9" }
                            ]}
                        />
                        <PicFillTypeField data={data} onChange={onChange} field="picFillType" label="图片填充" />
                        <RangeField data={data} onChange={onChange} field="cardMargin" label="商品横竖间距" max={40} />
                        <RangeField data={data} onChange={onChange} field="cardPadding" label="商品内部边距" max={10} />
                        <RangeField data={data} onChange={onChange} field="cardRadius" label="商品圆角半径" max={20} />
                        <RadioRowField
                            data={data}
                            onChange={onChange}
                            field="picBottomRadius"
                            label="图片底部圆角"
                            options={[
                                { value: 1, label: "圆角" },
                                { value: 0, label: "直角" }
                            ]}
                        />
                    </SettingGroup>
                    <SettingGroup title="标题与价格">
                    <RadioRowField data={data} onChange={onChange} field="showProductName" label="商品标题" options={SHOW_OPTIONS} />
                    {Number(data?.showProductName) === 1 ? (
                        <>
                            <RadioRowField
                                data={data}
                                onChange={onChange}
                                field="productNameRow"
                                label="标题行数"
                                options={[
                                    { value: 1, label: "一行" },
                                    { value: 2, label: "两行" }
                                ]}
                            />
                            <TemplateIconRadioRowField data={data} onChange={onChange} field="productNameWeight" label="标题粗细" options={WEIGHT_ICON_OPTIONS} />
                            <RangeField data={data} onChange={onChange} field="productNameSize" label="标题大小" min={12} max={16} />
                        </>
                    ) : null}
                    <RadioRowField data={data} onChange={onChange} field="showProductPrice" label="商品价格" options={SHOW_OPTIONS} />
                    {Number(data?.showProductPrice) === 1 ? (
                        <>
                            <TemplateIconRadioRowField data={data} onChange={onChange} field="productPriceWeight" label="价格文字粗细" options={WEIGHT_ICON_OPTIONS} />
                            <TemplateIconRadioRowField
                                data={data}
                                onChange={onChange}
                                field="productPriceSize"
                                label="价格文字大小"
                                options={[
                                    { value: 12, label: "小(12号)", aSize: 12, aBold: true },
                                    { value: 14, label: "小(14号)", aSize: 14, aBold: true },
                                    { value: 16, label: "中(16号)", aSize: 16, aBold: true },
                                    { value: 18, label: "大(18号)", aSize: 18, aBold: true }
                                ]}
                            />
                            <PicSelectField data={data} onChange={onChange} field="productPricePic" label="价格标签图(宽不限,高20)" />
                            <RangeField data={data} onChange={onChange} field="productPriceMarginTop" label="价格上距" min={5} max={30} />
                        </>
                    ) : null}
                    <RadioRowField data={data} onChange={onChange} field="crossedOutPrice" label="商品划线价" options={SHOW_OPTIONS} />
                    </SettingGroup>
                    <SettingGroup title="购买按钮">
                        <BuyBtnFields data={data} onChange={onChange} />
                    </SettingGroup>
                </>
                <>
                    <SettingGroup title="商品颜色设置">
                        <RangeField {...pcProps} field="infoTopPadding" label="信息区顶部内距" min={4} max={30} />
                        <RangeField {...pcProps} field="infoBottomPadding" label="信息区底部内距" min={4} max={30} />
                        <RangeField {...pcProps} field="infoLeftRightPadding" label="信息区左右内距" min={0} max={20} />
                        <ColorField {...pcProps} field="backgroundColor" label="商品背景颜色" resetValue="" />
                    </SettingGroup>
                    <DecDivider />
                    <ColorField {...pcProps} field="titleColor" label="商品标题颜色" resetValue="" />
                    <ColorField {...pcProps} field="priceColor" label="商品价格颜色" resetValue="" />
                    <ColorField {...pcProps} field="crossedOutPriceColor" label="商品划线价颜色" resetValue="" />
                    <DecDivider />
                    <ColorField {...pcProps} field="moreBtnBgColor" label="查看更多背景颜色" resetValue="" />
                    <ColorField {...pcProps} field="moreBtnBorderColor" label="查看更多边框颜色" resetValue="" />
                    <ColorField {...pcProps} field="moreBtnTextColor" label="查看更多文字颜色" resetValue="" />
                    <ExtensionStyleSettings data={data} onChange={onChange} type="productGrouping" />
                    </>
                    <>
                    <SettingGroup title="分组标题设置">
                        <RangeField {...gtProps} field="marginLeftRight" label="分组标题间距" min={0} max={20} />
                        <RadioRowField {...gtProps} field="showTitle" label="分组大标题" options={SHOW_OPTIONS} />
                        {Number(gt.showTitle) === 1 ? (
                            <>
                                <TemplateIconRadioRowField
                                    {...gtProps}
                                    field="bigTitleFontSize"
                                    label="大标题大小"
                                    options={[
                                        { value: 14, label: "小(14号)", aSize: 14, aBold: true },
                                        { value: 16, label: "中(16号)", aSize: 16, aBold: true },
                                        { value: 18, label: "大(18号)", aSize: 18, aBold: true }
                                    ]}
                                />
                                <ColorField {...gtProps} field="titleColor" label="大标题默认颜色" resetValue="" />
                                <ColorField {...gtProps} field="activeTitleColor" label="大标题选中颜色" resetValue="" />
                            </>
                        ) : null}
                        <RadioRowField {...gtProps} field="showSubTitle" label="分组副标题" options={SHOW_OPTIONS} />
                        {Number(gt.showSubTitle) === 1 ? (
                            <>
                                <TemplateIconRadioRowField
                                    {...gtProps}
                                    field="titleFontSize"
                                    label="副标题大小"
                                    options={[
                                        { value: 12, label: "小(12号)", aSize: 12, aBold: true },
                                        { value: 14, label: "中(14号)", aSize: 14, aBold: true },
                                        { value: 16, label: "大(16号)", aSize: 16, aBold: true }
                                    ]}
                                />
                                <ColorField {...gtProps} field="subTitleColor" label="副标题默认颜色" resetValue="" />
                                <ColorField {...gtProps} field="activeSubTitleColor" label="副标题选中颜色" resetValue="" />
                                <RadioRowField
                                    {...gtProps}
                                    field="subTitleGradientType"
                                    label="副标题渐变方向"
                                    options={[
                                        { value: "upDown", label: "上下" },
                                        { value: "leftRight", label: "左右" },
                                        { value: "diagonal", label: "斜向" }
                                    ]}
                                />
                                <ColorField {...gtProps} field="gradientColorA" label="副标题渐变颜色A" resetValue="#72b76c" />
                                <ColorField {...gtProps} field="gradientColorB" label="副标题渐变颜色B" resetValue="#72b76c" />
                                <RangeField {...gtProps} field="subTitleRadius" label="副标题圆角半径" max={15} />
                            </>
                        ) : null}
                        <ColorField {...gtProps} field="splitLineColor" label="标题分割线颜色" resetValue="" />
                    </SettingGroup>
                </>
            </SettingsTabs>
        </div>
    );
}
