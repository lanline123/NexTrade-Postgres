import GroupListEditor from "../../../shared/GroupListEditor";
import { SettingGroup, SettingRow, TextField, RangeField, ColorField, SwitchField, SinglePicField } from "../../../shared/settingWidgets";
import { SettingsTabs, ExtensionStyleSettings } from "../../../shared/styleEdits";
import { Input } from "@douyinfe/semi-ui";

const MAX_NOTICE_COUNT = 12;

export default function NoticeA3Settings({ data, onChange }: { data: Record<string, any>; onChange: (patch: Record<string, any>) => void }) {
    return (
        <div className="h5-editor-settings-body">
            <SettingsTabs tabs={["公告", "外观", "边距"]}>
                <>
                    <GroupListEditor data={data} onChange={onChange} field="noticeList"
                        title="公告列表" addText="添加公告" emptyItem={{ title: "", prefix: "", link: {} }}
                        canAdd={(data.noticeList?.length ?? 0) < MAX_NOTICE_COUNT} canRemove={list => list.length > 1}
                        renderItem={(item, _, props) => {
                            const link = typeof item.link === "object" && item.link ? item.link : {};
                            const nested = typeof link.link === "object" && link.link ? link.link : {};
                            return <>
                                <TextField {...props} field="title" label="标题" placeholder="请输入公告标题" />
                                <TextField {...props} field="prefix" label="前缀描述" placeholder="请输入前缀" />
                                <SettingRow label="跳转链接">
                                    <Input value={typeof item.link === "string" ? item.link : nested.link ?? link.link ?? ""}
                                        placeholder="/pages/index/index"
                                        onChange={value => props.onChange({
                                            link: typeof item.link === "string" ? value :
                                                { ...link, link: typeof link.link === "string" ? value : { ...nested, link: value } }
                                        })} />
                                </SettingRow>
                            </>;
                        }} />
                    <SettingGroup title="公告头部">
                        <SwitchField data={data} onChange={onChange} field="showHeader" label="公告头部区域" />
                        {Number(data?.showHeader) === 1 ? (
                            <RangeField data={data} onChange={onChange} field="headerImageWidth" label="头部图宽度" max={200} />
                        ) : null}
                    </SettingGroup>
                </>
                <>
                    <SettingGroup title="颜色与边框">
                        <ColorField data={data} onChange={onChange} field="textColor" label="公告文字颜色" resetValue="#666666" />
                        <SinglePicField data={data} onChange={onChange} field="headerImage" label="公告头部图" />
                        <ColorField data={data} onChange={onChange} field="borderColor" label="公告边框色" resetValue="" />
                        <ColorField data={data} onChange={onChange} field="contentBgColor" label="公告内容背景色" resetValue="" />
                        <SwitchField data={data} onChange={onChange} field="showPrefix" label="公告前缀" />
                        <SwitchField data={data} onChange={onChange} field="showBorder" label="公告边框" />
                    </SettingGroup>
                </>
                <ExtensionStyleSettings data={data} onChange={onChange} type="noticeA3" />
            </SettingsTabs>
        </div>
    );
}
