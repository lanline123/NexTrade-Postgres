import { PictureSection } from "../../../shared/PictureSection";
import { SettingGroup, RangeField, ColorField, SwitchField, TextField } from "../../../shared/settingWidgets";
import { TemplateIconRadioRowField } from "../../../shared/templateIcon";

type NestedProps = { data: Record<string, any>; onChange: (patch: Record<string, any>) => void };
export function nested(data: Record<string, any>, onChange: (patch: Record<string, any>) => void, key: string): NestedProps {
    const sub = (data?.[key] ?? {}) as Record<string, any>;
    return { data: sub, onChange: (patch: Record<string, any>) => onChange({ [key]: { ...sub, ...patch } }) };
}


export function BannerPictures({ fields, compact = false }: { fields: NestedProps; compact?: boolean }) {
    return <>
        <PictureSection {...fields} title="轮播图片" max={compact ? 10 : 20} initialGrid={false}
            options={{ showText: !compact }} addText="添加轮播图" />
        <SettingGroup title="圆角与指示器">
            <RangeField {...fields} field="picRadius" label="图片圆角" max={compact ? 20 : 50} />
            <TemplateIconRadioRowField {...fields} field="picPageType" label="样式"
                options={[{ value: 1, label: "样式一", icon: "indicator-1" }, { value: 2, label: "样式二", icon: "indicator-2" }]} />
            <ColorField {...fields} field="swiperPageColor" label="选中颜色" resetValue="" />
            {compact && <ColorField {...fields} field="indicatorColor" label="默认颜色" resetValue="" />}
        </SettingGroup>
    </>;
}

export function BannerSearch({ content, style }: { content: NestedProps; style: NestedProps }) {
    return <>
        <SettingGroup title="搜索框">
            <SwitchField {...content} field="showSearch" label="显示搜索框" />
            {Number(content.data.showSearch) === 1 &&
                <TextField {...content} field="searchText" label="默认搜索词" placeholder="请输入搜索框文字" />}
            <TemplateIconRadioRowField {...style} field="effectType" label="滚动效果"
                options={[{ value: "default", label: "正常模式", icon: "effect-default" },
                { value: "ceiling", label: "滚动至顶部固定", icon: "effect-ceiling" }]} />
        </SettingGroup>
        {Number(content.data.showSearch) === 1 && <SettingGroup title="搜索框外观">
            <ColorField {...style} field="searchBackgroundColor" label="背景颜色" resetValue="" />
            <ColorField {...style} field="searchFontColor" label="文本颜色" resetValue="" />
            <RangeField {...style} field="searchHeight" label="搜索框高度" max={40} />
            <RangeField {...style} field="searchRadius" label="搜索框圆角" max={20} />
        </SettingGroup>}
    </>;
}
