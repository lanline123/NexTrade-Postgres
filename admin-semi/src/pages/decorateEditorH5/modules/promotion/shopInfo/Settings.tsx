import { ChoiceGroup } from "../../../shared/ChoiceGroup";
import { SettingGroup, PicSelectField, RadioRowField } from "../../../shared/settingWidgets";
import { SHOP_INFO_BACKGROUNDS } from "./backgrounds";

export default function ShopInfoSettings({ data, onChange }: { data: Record<string, any>; onChange: (patch: Record<string, any>) => void }) {
    const backgroundDefault = data?.backgroundDefault ?? 1;
    return (
        <div className="h5-editor-settings-body">
            <SettingGroup title="展示样式">
                <RadioRowField
                    data={data}
                    onChange={onChange}
                    field="style"
                    label="指示器样式"
                    options={[
                        { value: 1, label: "样式一" },
                        { value: 2, label: "样式二" },
                        { value: 3, label: "样式三" },
                        { value: 4, label: "样式四" }
                    ]}
                />
            </SettingGroup>
            <SettingGroup title="店铺背景">
                <div className="h5-backgrounds">
                    <ChoiceGroup label="店铺背景" tiles compact value={backgroundDefault}
                        options={[...SHOP_INFO_BACKGROUNDS.map((image, i) => ({ image, value: i + 1, label: `背景 ${i + 1}` })),
                        { image: "", value: 0, label: "自定义" }]}
                        onChange={value => onChange({ backgroundDefault: value })}
                        render={option => option.image ? <img src={option.image} alt="" /> : option.label} />
                </div>
                {Number(backgroundDefault) === 0 && <PicSelectField data={data} onChange={onChange} field="customPic" label="自定义背景" />}
            </SettingGroup>
        </div>
    );
}
