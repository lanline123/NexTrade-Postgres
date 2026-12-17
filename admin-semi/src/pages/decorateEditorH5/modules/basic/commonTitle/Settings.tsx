import { TitleSettingsField } from "../../../shared/settingWidgets";

// 贴附标题条直接将标题字段存放在模块根部。
export default function CommonTitleSettings({ data, onChange }: { data: Record<string, any>; onChange: (patch: Record<string, any>) => void }) {
    return (
        <div className="h5-editor-settings-body">
            <TitleSettingsField
                data={{ title: data }}
                enableAlignWeight
                onChange={patch => onChange(patch.title)}
            />
        </div>
    );
}
