import GroupListEditor from "../../../shared/GroupListEditor";
import { PicLinkField, PicSelectField, RadioRowField, RangeField, SettingGroup, SettingRow, TextField } from "../../../shared/settingWidgets";
import { SettingsTabs } from "../../../shared/styleEdits";
import { newCard } from "../../../../../../../shared/goods-showcase/model";

type Fields = { data: Record<string, any>; onChange: (patch: Record<string, any>) => void };

function CardFields(props: Fields) {
    return <>
        <PicSelectField {...props} field="picture" label="商品图（透明 PNG）" />
        <TextField {...props} field="title" label="商品标题" />
        <TextField {...props} field="description" label="描述" />
        <SettingRow label="立即查看">
            <PicLinkField value={props.data.target} onChange={target => props.onChange({ target })} />
        </SettingRow>
    </>;
}

export default function Settings(props: Fields) {
    const { data, onChange } = props;
    return <div className="h5-editor-settings-body">
        <SettingsTabs tabs={["基础设置", "主图轮播", "四张小卡"]}>
            <>
                <SettingGroup title="栏目">
                    <TextField {...props} field="heading" label="栏目标题" />
                    <SettingRow label="更多链接">
                        <PicLinkField value={data.moreLink} onChange={moreLink => onChange({ moreLink })} />
                    </SettingRow>
                </SettingGroup>
                <SettingGroup title="省钱卡">
                    <RadioRowField {...props} field="showBanner" label="显示图片"
                        options={[{ value: 1, label: "显示" }, { value: 0, label: "隐藏" }]} />
                    <PicSelectField {...props} field="banner" label="整张横幅（建议 10:1）" />
                    <SettingRow label="横幅链接">
                        <PicLinkField value={data.bannerLink} onChange={bannerLink => onChange({ bannerLink })} />
                    </SettingRow>
                </SettingGroup>
            </>
            <SettingGroup title="左上大卡">
                <RangeField {...props} field="seconds" label="轮播间隔" min={2} max={15} suffix="秒" />
                <GroupListEditor {...props} field="slides" createItem={newCard} addText="添加轮播商品"
                    canRemove={items => items.length > 1}
                    itemTitle={(item, i) => item.title || `轮播商品 ${i + 1}`}
                    renderItem={(_, __, fields) => <CardFields {...fields} />} />
            </SettingGroup>
            <SettingGroup title="小卡商品">
                <GroupListEditor {...props} field="cards" canAdd={false} canRemove={false}
                    itemTitle={(item, i) => ["右上", "右中", "左下", "右下"][i] + (item.title ? " · " + item.title : "")}
                    renderItem={(_, __, fields) => <CardFields {...fields} />} />
            </SettingGroup>
        </SettingsTabs>
    </div>;
}
