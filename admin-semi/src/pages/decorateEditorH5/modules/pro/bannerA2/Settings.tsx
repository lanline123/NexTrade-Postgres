import { SettingGroup, ColorField } from "../../../shared/settingWidgets";
import { SettingsTabs, ModuleStyleSettingsField } from "../../../shared/styleEdits";
import { BannerPictures, BannerSearch, nested } from "../banner/BannerFields";

export default function BannerA2Settings({ data, onChange }: { data: Record<string, any>; onChange: (patch: Record<string, any>) => void }) {
    const style = nested(data, onChange, "bannerStyle");
    const search = nested(data, onChange, "searchContent");
    return <SettingsTabs tabs={["轮播", "搜索", "边距"]}>
        <BannerPictures fields={nested(data, onChange, "bannerContent")} compact />
        <>
            <BannerSearch content={search} style={style} />
            <SettingGroup title="图标与定位">
                <ColorField {...style} field="searchIconColor" label="搜索图标" resetValue="" />
                <ColorField {...style} field="areaTextColor" label="门店与定位" resetValue="" />
                <ColorField {...style} field="areaSwitchColor" label="切换文字" resetValue="" />
            </SettingGroup>
        </>
        <ModuleStyleSettingsField data={data} onChange={onChange} type="banner" />
    </SettingsTabs>;
}
