import { useState } from "react";
import { SettingsTabs } from "../../../shared/SettingsTabs";
import { ColorField } from "../../../shared/InspectorFields";
import { PicLinkField, PicSelectField, RadioRowField, SegmentedRadio, SettingGroup, SettingRow, TextField } from "../../../shared/settingWidgets";
import { colors, examples, isEmptyPick, newPick } from "../../../../../../../shared/star-picks/model";

type Fields = { data: Record<string, any>; onChange: (patch: Record<string, any>) => void };

function CardSettings({ data, onChange, featured }: Fields & { featured: boolean }) {
    const [index, select] = useState(featured ? 0 : 2);
    const labels = featured ? ["左侧主推", "右侧主推"] : ["左侧", "中间", "右侧"];
    const cards = examples.map((_, i) => data.cards?.[i] ?? newPick());
    const card = cards[index];
    const sample = examples[index];
    const update = (patch: Record<string, any>) => onChange({
        cards: cards.map((item, i) => i === index ? { ...item, ...patch } : item)
    });
    const badge = card.badge || (isEmptyPick(card) ? sample.badge : "none");
    const fields = { data: { ...card, badge }, onChange: update };
    return <SettingGroup>
        <SegmentedRadio label="商品位置" value={index} onChange={value => select(Number(value))}
            options={labels.map((label, i) => ({ label, value: featured ? i : i + 2 }))} />
        <div key={index}>
            <PicSelectField {...fields} field="picture" label="商品图" />
            <p className="ad-hint">建议使用 4:5 透明背景图。空位仅在装修时显示示例，发布后自动隐藏。</p>
            {featured && <RadioRowField {...fields} field="badge" label="商品徽章"
                options={[{ value: "none", label: "无" }, { value: "new", label: "新品" }, { value: "hot", label: "热销" }]} />}
            <TextField {...fields} field="title" label="商品名称" placeholder={sample.title} />
            <TextField {...fields} field="highlight" label="标红文字" placeholder="输入名称中需要标红的部分" />
            <TextField {...fields} field="sellingPoint" label="商品卖点" placeholder={sample.sellingPoint} />
            <TextField {...fields} field="offer" label="优惠说明" placeholder={sample.offer} />
            <SettingRow label="跳转链接" block>
                <PicLinkField value={card.target} onChange={target => update({ target })} />
            </SettingRow>
        </div>
    </SettingGroup>;
}

export default function Settings(props: Fields) {
    const { data, onChange } = props;
    return <SettingsTabs tabs={["栏目设置", "主推商品", "精选商品"]}>
        <>
            <SettingGroup title="栏目标题">
                <TextField {...props} field="heading" label="标题" placeholder="人气手机" />
                <SettingRow label="更多链接" block>
                    <PicLinkField value={data.moreLink} onChange={moreLink => onChange({ moreLink })} />
                </SettingRow>
                <p className="ad-hint">发布后，只有设置了链接才会显示「更多」。</p>
            </SettingGroup>
            <SettingGroup title="橱窗配色">
                <ColorField {...props} field="gradientStart" label="渐变起点" resetValue={colors.gradientStart} />
                <ColorField {...props} field="gradientEnd" label="渐变终点" resetValue={colors.gradientEnd} />
                <ColorField {...props} field="accent" label="卖点颜色" resetValue={colors.accent} />
            </SettingGroup>
        </>
        <CardSettings key="featured" {...props} featured />
        <CardSettings key="selected" {...props} featured={false} />
    </SettingsTabs>;
}
