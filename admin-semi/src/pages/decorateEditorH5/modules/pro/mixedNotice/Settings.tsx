import { SettingGroup, ColorField, PicListEditorField } from "../../../shared/settingWidgets";
import { SettingsTabs, ExtensionStyleSettings } from "../../../shared/styleEdits";
import GroupListEditor from "../../../shared/GroupListEditor";

export default function MixedNoticeSettings({ data, onChange }: { data: Record<string, any>; onChange: (patch: Record<string, any>) => void }) {
    const moduleColor = data?.moduleColor ?? {};
    const setColor = (patch: Record<string, any>) => onChange({ moduleColor: { ...moduleColor, ...patch } });
    return (
        <div className="h5-editor-settings-body">
            <SettingsTabs tabs={["内容设置", "扩展设置"]}>
                <GroupListEditor data={data} onChange={onChange} field="noticeGroups" title="公告分组"
                    canAdd={false} canRemove={false}
                    itemTitle={group => group.notices?.[0]?.picTitle}
                    renderItem={(_, __, props) => (
                        <PicListEditorField {...props} field="notices" label="公告图标 · 20 × 20 px" showDesc addText="添加公告" />
                    )} />
                <>
                    <SettingGroup title="颜色设置">
                        <ColorField data={moduleColor} onChange={setColor} field="titleColor" label="大标题颜色" resetValue="" />
                        <ColorField data={moduleColor} onChange={setColor} field="sellingPointColor" label="小标题颜色" resetValue="" />
                    </SettingGroup>
                    <ExtensionStyleSettings data={data} onChange={onChange} type="mixedProductDisplay" />
                </>
            </SettingsTabs>
        </div>
    );
}
