import {
    SettingGroup,
    SettingRow,
    RadioRowField,
    IconStyleRadioField,
    RangeField,
    ColorField,
    TextField,
    PicListEditorField,
    PicSelectField,
    PicLinkField,
    SwitchField
} from "../../../shared/settingWidgets";
import { TemplateIconRadioRowField } from "../../../shared/templateIcon";
import { SettingsTabs, ModuleStyleSettingsField } from "../../../shared/styleEdits";

// 菜单/签到默认图标字形：IconPark 映射（./iconStyles.ts，全站唯一一份，与 Preview 共用；
// 不再使用原版 defaultIconImage 的 tigshop 默认图——全站图标换 IconPark 的既定改口径）
import { MENU_ICON_PARK, SIGN_ICON_PARK } from "./iconStyles";

import { BannerPictures, BannerSearch, nested } from "./BannerFields";
type NestedProps = ReturnType<typeof nested>;
function LinkTextField({ data, onChange, field, label }: NestedProps & { field: string; label: string }) {
    // 存量字段为字符串 path（渲染端亦兼容 {link} 对象）：经 PicLinkField 选择后仍只写回 path 字符串，数据形状不变
    const url = typeof data?.[field] === "string" ? data[field] : data?.[field]?.link ?? "";
    return (
        <SettingRow label={label}>
            <PicLinkField value={{ link: url, title: "" }} onChange={(v) => onChange({ [field]: v.link })} />
        </SettingRow>
    );
}

export default function BannerSettings({ data, onChange }: { data: Record<string, any>; onChange: (patch: Record<string, any>) => void }) {
    const bc = nested(data, onChange, "bannerContent");
    const sc = nested(data, onChange, "searchContent");
    const nc = nested(data, onChange, "navContent");
    const bs = nested(data, onChange, "bannerStyle");
    const showSearch = Number(sc.data.showSearch) === 1;
    const showBtn = Number(bs.data.showSearchBtn) === 1;

    return (
        <div className="h5-editor-settings-body">
            <SettingsTabs tabs={["轮播", "搜索", "导航", "边距"]}>
                <>
                    <BannerPictures fields={bc} />
                    <SettingGroup title="弧形背景">
                        <RangeField {...bc} field="height" label="弧度背景高度" max={500} />
                        <RangeField {...bc} field="backgroundRadius" label="弧度背景圆角" max={100} />
                        <RadioRowField
                            {...bc}
                            field="gradientType"
                            label="弧度背景方向"
                            options={[
                                { value: "upDown", label: "上下" },
                                { value: "leftRight", label: "左右" },
                                { value: "diagonal", label: "斜向" }
                            ]}
                        />
                    </SettingGroup>

                    <SettingGroup title="商城标志" variant="spread">
                        <PicSelectField data={data} onChange={onChange} field="logoPic" label="图片设置" />
                        <RangeField data={data} onChange={onChange} field="logoHeight" label="图片高度" max={500} />
                    </SettingGroup>

                </>
                <>
                    <BannerSearch content={sc} style={bs} />
                    {showSearch && <>
                        <SettingGroup title="搜索按钮">
                            <SwitchField {...bs} field="showSearchBtn" label="显示按钮" />
                            {showBtn && <TextField {...bs} field="searchText" label="按钮文本" placeholder="请输入按钮文本" />}
                            <RangeField {...bs} field="searchIconSize" label="图标尺寸" max={35} />
                        </SettingGroup>
                        <SettingGroup title="快捷入口">
                            <IconStyleRadioField
                                {...sc}
                                field="menuIcon"
                                label="菜单图标"
                                options={[
                                    ...MENU_ICON_PARK.map((name, i) => ({ value: i + 1, label: `图标${i + 1}`, iconpark: name })),
                                    { value: "custom", label: "自定义" },
                                    { value: 0, label: "不显示" }
                                ]}
                            />
                            {sc.data.menuIcon === "custom" ? <PicSelectField {...sc} field="menuPic" label="自定义菜单图标" /> : null}
                            {Number(sc.data.menuIcon) !== 0 && sc.data.menuIcon !== undefined ? (
                                <LinkTextField {...sc} field="menuLink" label="菜单跳转链接" />
                            ) : null}
                            <IconStyleRadioField
                                {...sc}
                                field="signIcon"
                                label="签到图标"
                                options={[
                                    ...SIGN_ICON_PARK.map((name, i) => ({ value: i + 1, label: `图标${i + 1}`, iconpark: name })),
                                    { value: "custom", label: "自定义" },
                                    { value: 0, label: "不显示" }
                                ]}
                            />
                            {sc.data.signIcon === "custom" ? <PicSelectField {...sc} field="signPic" label="自定义签到图标" /> : null}
                            {Number(sc.data.signIcon) !== 0 && sc.data.signIcon !== undefined ? (
                                <LinkTextField {...sc} field="signLink" label="签到跳转链接" />
                            ) : null}
                            {/* 多语言图标显示开关（我方新增）：存量数据无 showLang 字段时按默认 1 呈现选中态，
                                    前端同口径（showLang ?? 1 显示）；排布在菜单/签到之后，与搜索行左→右顺序一致 */}
                            <RadioRowField
                                data={{ ...sc.data, showLang: sc.data.showLang ?? 1 }}
                                onChange={sc.onChange}
                                field="showLang"
                                label="多语言图标"
                                options={[
                                    { value: 1, label: "显示" },
                                    { value: 0, label: "不显示" }
                                ]}
                            />

                        </SettingGroup>
                    </>}
                </>
                <>
                    <SettingGroup title="文字导航">
                        <SwitchField {...nc} field="showNav" label="显示导航" />
                        {Number(nc.data.showNav) === 1 && <PicListEditorField {...nc} field="navList" label="" max={20} showText showImage={false} addText="添加文字和链接" />}
                    </SettingGroup>
                    {Number(nc.data.showNav) === 1 && <SettingGroup title="文字与排版">

                        <TextField {...bs} field="navPrefix" label="导航文字前缀" placeholder="请输入导航文字前缀" />
                        <ColorField {...bs} field="navFontColor" label="导航文字颜色" resetValue="" />
                        <ColorField {...bs} field="navBackgroundColor" label="背景颜色" resetValue="" />
                        <ColorField {...bs} field="navPrefixColor" label="文字前缀颜色" resetValue="" />
                        <TemplateIconRadioRowField
                            {...bs}
                            field="textAlignment"
                            label="导航文字对齐"
                            options={[
                                { value: "left", label: "左对齐", icon: "align-left" },
                                { value: "center", label: "居中对齐", icon: "align-center" },
                                { value: "right", label: "右对齐", icon: "align-right" }
                            ]}
                        />
                        <TemplateIconRadioRowField
                            {...bs}
                            field="navFontBold"
                            label="导航文字粗细"
                            options={[
                                { value: 400, label: "常规体", aSize: 14 },
                                { value: 700, label: "加粗体", aSize: 14, aBold: true }
                            ]}
                        />
                        <RangeField {...bs} field="navLabelMargin" label="导航文字间距" max={20} />
                        <RangeField {...bs} field="navFontSize" label="导航文字大小" max={20} />
                    </SettingGroup>}
                </>
                <ModuleStyleSettingsField data={data} onChange={onChange} type="banner" />
            </SettingsTabs>
        </div>
    );
}
