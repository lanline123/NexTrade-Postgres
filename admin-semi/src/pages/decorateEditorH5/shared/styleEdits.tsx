/**
* 共享样式编辑组件（移植自 view/admin editor/src/modules/src 的
* moduleStyle/Edit.vue、contentStyle/Edit.vue、animation/Edit.vue、
* commonSubTitle/Edit.vue、commonImageFill/Edit.vue）。
*
* - 字段门控与数值上限逐条按原版 type 条件复刻；数据键为 moduleStyle /
* contentStyle / animation / subTitle（与原版契约同名，默认值见
* contract/sharedDefaults 的 defaultModuleStyle 等）。
* - 嵌套对象通过 onChange(patch) 浅合并协议写回，保存路径不变。
* - 原版单选里的 iconfont 图标钮（图片填充/字号/粗细）2026-11-20 起走共享
* 视觉选择器 TemplateOptions（inline SVG / 字形字母，见./templateIcon.tsx）
* ，不再以等值文字钮承接。
*/
import { ColorPairField} from "../../../components/ColorField";
import {
SettingRow,
SegmentedRadio,
RangeField,
ColorField,
PicSelectField
} from "./settingWidgets";
import { TemplateOptions} from "./templateIcon";
import { Section } from "./InspectorFields";
import { defaultModuleStyle, defaultContentStyle, defaultSubTitle} from "../contract/sharedDefaults";

import { useI18n} from '../../../i18n';
type Patch = Record<string, any>;
interface NestedProps {
data: Record<string, any>;
onChange: (patch: Patch) => void;
}

/** 嵌套对象适配：把顶层 data/onChange 转成某个子对象的 data/onChange */
function nested(data: Record<string, any>, onChange: (patch: Patch) => void, key: string) {
const sub = (data?.[key]?? {}) as Record<string, any>;
return {
data: sub,
onChange: (patch: Patch) => onChange({ [key]: {...sub,...patch}})
};
}

// ---------------- 页签（原版 Settings 内 el-tabs / Tabs 组件） ----------------

export { SettingsTabs } from "./SettingsTabs";

// ---------------- 图片填充（commonImageFill/Edit.vue） ----------------

export function PicFillTypeField({
data,
onChange,
field,
label = "图片填充"
}: NestedProps & { field: string; label?: string}) {
return (
<SettingRow label={label}>
<TemplateOptions
value={data?.[field]?? "cover"}
options={[
{ value: "cover", label: "填充", icon: "fill-cover"},
{ value: "contain", label: "周边留白", icon: "fill-contain"}
]}
onChange={(v) => onChange({ [field]: v})}
/>
</SettingRow>
);
}

// ---------------- 模块样式（moduleStyle/Edit.vue） ----------------

const MODULE_STYLE_SIDE_TYPES = [
"categoryA1",
"noticeA2",
"noticeA3",
"specialOffer",
"mixedProductDisplay",
"categoryRec",
"productGrouping",
"customProduct",
"shopTips"
];
const MODULE_STYLE_NO_PIC_TYPES = ["article", "banner", "ComboSuggestionsEdit", "noticeA2", "mixedProductDisplay", "storeNav"];

export function ModuleStyleSettingsField({
data,
onChange,
type = "",
topPaddingMax = 30
}: NestedProps & { type?: string; topPaddingMax?: number}) {
const ms = nested(data, onChange, "moduleStyle");
return (
<Section title="模块样式设置">
{type === "noticeA2"? (
<RangeField {...ms} field="boxPaddingTopBottom" label="模块上下间距" max={40} />
): (
<>
<RangeField {...ms} field="boxPaddingTop" label="模块顶部间距" max={topPaddingMax} />
<RangeField {...ms} field="boxPaddingBottom" label="模块底部间距" max={30} />
</>
)}
{MODULE_STYLE_SIDE_TYPES.includes(type)? (
<RangeField {...ms} field="boxPadding" label="模块左右间距" max={30} />
): null}
{type === "shopTips"? <RangeField {...ms} field="boxMargin" label="模块左右外间距" max={30} />: null}
{type === "banner"? <RangeField {...ms} field="bannerMarginTop" label="模块顶部内间距" max={30} />: null}
<ColorField
{...ms}
field="backgroundColor"
label="模块背景颜色"
resetValue={defaultModuleStyle.backgroundColor}
/>
{!MODULE_STYLE_NO_PIC_TYPES.includes(type)? (
<>
<PicSelectField {...ms} field="backgroundPic" label="模块背景图片" />
<PicFillTypeField {...ms} field="backgroundPicFillType" />
</>
): null}
</Section>
);
}

// ---------------- 内容区样式（contentStyle/Edit.vue） ----------------

const CONTENT_STYLE_INNER_PADDING_TYPES = ["imageTextComponent", "categoryA1", "mixedProductDisplay", "productGrouping"];
const CONTENT_STYLE_SINGLE_RADIUS_TYPES = [
    "imageTextComponent",
    "article",
    "noticeA2",
    "noticeA3",
    "specialOffer",
    "mixedProductDisplay",
    "countdown",
    "customProduct"
];
const CONTENT_STYLE_NO_GRADIENT_TYPES = ["imageTextComponent", "noticeA2", "noticeA3", "customProduct"];
const CONTENT_STYLE_BG_COLOR_TYPES = ["imageTextComponent", "noticeA2", "noticeA3", "customProduct"];
const CONTENT_STYLE_NO_PIC_TYPES = [
    "imageTextComponent",
    "article",
    "noticeA2",
    "noticeA3",
    "specialOffer",
    "countdown",
    "productGrouping",
    "customProduct"
];
const CONTENT_STYLE_NO_SHADOW_TYPES = ["imageTextComponent", "article", "productGrouping"];

export function ContentStyleSettingsField({
    data,
    onChange,
    type = "",
    showPaddingTop = false,
    paddingTopMax = 40
}: NestedProps & { type?: string; showPaddingTop?: boolean; paddingTopMax?: number }) {
    const { t } = useI18n();
    const cs = nested(data, onChange, "contentStyle");
    const sub = cs.data;
    const gradientOptions = [
        { value: "upDown", label: "上下" },
        { value: "leftRight", label: "左右" },
        { value: "diagonal", label: "斜向" },
        ...(type === "slideLargeImage" ? [{ value: "purity", label: "纯色" }] : [])
    ];
    return (
        <Section title="内容区样式设置">
            {type === "noticeA2" || type === "noticeA3" ? (
                <RangeField {...cs} field="paddingTopBottom" label="内容区上下间距" max={40} />
            ) : null}
            {type === "categoryA2" || showPaddingTop ? (
                <RangeField {...cs} field="paddingTop" label="内容区上间距" max={paddingTopMax} />
            ) : null}
            {type === "categoryA2" ? <RangeField {...cs} field="paddingBottom" label="内容区下间距" max={40} /> : null}
            {type === "categoryA2" || type === "noticeA2" || type === "noticeA3" ? (
                <RangeField {...cs} field="paddingLeftRight" label="内容区左右间距" max={20} />
            ) : null}
            {CONTENT_STYLE_INNER_PADDING_TYPES.includes(type) ? (
                <RangeField {...cs} field="padding" label="内容区内部间距" max={40} />
            ) : null}
            {!CONTENT_STYLE_SINGLE_RADIUS_TYPES.includes(type) ? (
                <>
                    <RangeField {...cs} field="boxRadiusTop" label="内容区上部圆角" max={40} />
                    <RangeField {...cs} field="boxRadiusBottom" label="内容区下部圆角" max={40} />
                </>
            ) : (
                <RangeField {...cs} field="boxRadius" label="内容区圆角半径" max={40} />
            )}
            {!CONTENT_STYLE_NO_GRADIENT_TYPES.includes(type) ? (
                <>
                    <SettingRow label="背景渐变方向">
                        <SegmentedRadio
                            value={sub.gradientType ?? "upDown"}
                            options={gradientOptions}
                            onChange={(v) => cs.onChange({ gradientType: v })}
                        />
                    </SettingRow>
                    <SettingRow label="背景渐变颜色">
                        {/* 双色对外壳走共享 components/ColorField 的 ColorPairField；
                            重置需一次补丁同时复位两色，故传 onReset 合并（行为与原手写外壳一致） */}
                        <ColorPairField
                            value={String(sub.gradientColorA ?? "")}
                            secondValue={String(sub.gradientColorB ?? "")}
                            onChange={(v) => cs.onChange({ gradientColorA: v })}
                            onSecondChange={(v) => cs.onChange({ gradientColorB: v })}
                            onReset={() =>
                                cs.onChange({
                                    gradientColorA: defaultContentStyle.gradientColorA,
                                    gradientColorB: defaultContentStyle.gradientColorB
                                })
                            }
                        />
                    </SettingRow>
                </>
            ) : null}
            {CONTENT_STYLE_BG_COLOR_TYPES.includes(type) ? (
                <ColorField {...cs} field="backgroundColor" label="内容区背景颜色" resetValue={defaultContentStyle.backgroundColor} />
            ) : null}
            {!CONTENT_STYLE_NO_PIC_TYPES.includes(type) ? (
                <>
                    <PicSelectField {...cs} field="backgroundPic" label="内容区背景图片" />
                    <PicFillTypeField {...cs} field="backgroundPicFillType" label="背景图片填充" />
                </>
            ) : null}
            {!CONTENT_STYLE_NO_SHADOW_TYPES.includes(type) ? (
                <SettingRow label="内容区投影">
                    <SegmentedRadio
                        value={Number(sub.boxShadow ?? 0)}
                        options={[
                            { value: 1, label: "显示" },
                            { value: 0, label: "不显示" }
                        ]}
                        onChange={(v) => cs.onChange({ boxShadow: v })}
                    />
                </SettingRow>
            ) : null}
        </Section>
    );
}

/** 扩展设置页签内容（原版 ModuleStyleEdit + ContentStyleEdit 组合） */
export function ExtensionStyleSettings({
    data,
    onChange,
    type = "",
    topPaddingMax,
    showPaddingTop,
    paddingTopMax
}: NestedProps & { type?: string; topPaddingMax?: number; showPaddingTop?: boolean; paddingTopMax?: number }) {
    return (
        <>
            <ModuleStyleSettingsField data={data} onChange={onChange} type={type} topPaddingMax={topPaddingMax} />
            <ContentStyleSettingsField
                data={data}
                onChange={onChange}
                type={type}
                showPaddingTop={showPaddingTop}
                paddingTopMax={paddingTopMax}
            />
        </>
    );
}

// ---------------- 缓动效果（animation/Edit.vue） ----------------

export function AnimationSettingsField({ data, onChange, type = "categoryA1"}: NestedProps & { type?: string}) {
const an = nested(data, onChange, "animation");
const sub = an.data;
const animType = String(sub.type?? "scale");
const options = [
{ value: "scale", label: "放大"},
...(type!== "categoryA1"? [{ value: "flip", label: "翻转"}]: []),
{ value: "slideLeft", label: "左入"},
{ value: "slideRight", label: "右入"},
{ value: "slideTop", label: "上滑"},
{ value: "close", label: "关闭"}
];
return (
<Section title="图片缓动效果">
<SettingRow label="缓动效果">
<SegmentedRadio value={animType} options={options} onChange={(v) => an.onChange({ type: v})} />
</SettingRow>
{animType!== "close"? (
<>
<RangeField {...an} field="duration" label="缓动效果速度" max={3} step={0.1} />
<RangeField {...an} field="delay" label="缓动效果时长" max={2} step={0.1} />
</>
): null}
{animType!== "flip" && animType!== "close"? (
<RangeField {...an} field="range" label="缓动效果幅度" max={2} step={0.1} />
): null}
</Section>
);
}

// ---------------- 小标题（commonSubTitle/Edit.vue） ----------------

export function SubTitleSettingsField({
data,
onChange,
field = "subTitle",
title,
type = ""
}: NestedProps & { field?: string; title: string; type?: string}) {
const st = nested(data, onChange, field);
const sub = st.data;
const show = Number(sub.showTitle?? 1) === 1;
return (
<Section title={`${title}设置`}>
{type!== "categoryRec"? (
<SettingRow label={`${title}文字`}>
<SegmentedRadio
value={Number(sub.showTitle?? 1)}
options={[
{ value: 1, label: "显示"},
{ value: 0, label: "不显示"}
]}
onChange={(v) => st.onChange({ showTitle: v})}
/>
</SettingRow>
): null}
{show? (
<>
<ColorField {...st} field="titleColor" label={`${title}颜色`} resetValue={defaultSubTitle.titleColor} />
<SettingRow label={`${title}大小`}>
<TemplateOptions
value={Number(sub.titleFontSize?? 12)}
options={[
{ value: 12, label: "小(12号)", aSize: 12},
{ value: 14, label: "中(14号)", aSize: 14},
{ value: 16, label: "大(16号)", aSize: 16}
]}
onChange={(v) => st.onChange({ titleFontSize: v})}
/>
</SettingRow>
<SettingRow label={`${title}粗细`}>
<TemplateOptions
value={Number(sub.titleFontBold?? 400)}
options={[
{ value: 400, label: "常规体", aSize: 14},
{ value: 700, label: "加粗体", aSize: 14, aBold: true}
]}
onChange={(v) => st.onChange({ titleFontBold: v})}
/>
</SettingRow>
</>
): null}
</Section>
);
}
