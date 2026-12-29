import { useState } from "react";
import { SettingsTabs } from "../../../shared/SettingsTabs";
import { ColorField } from "../../../shared/InspectorFields";
import { PicLinkField, RadioRowField, SettingGroup, SettingRow, TextField } from "../../../shared/settingWidgets";
import ProductInfoSelect from "../../../shared/ProductInfoSelect";
import CouponListEditor from "../../../shared/CouponListEditor";
import { colors, createBenefits } from "../../../../../../../shared/newcomer-benefits/model";

type Fields = { data: Record<string, any>; onChange: (patch: Record<string, any>) => void };

function TicketSettings({ data, onChange }: Fields) {
    const [index, select] = useState(0);
    const tickets = createBenefits().tickets.map((empty, i) => data.tickets?.[i] ?? empty);
    const ticket = tickets[index];
    const excluded = tickets.flatMap((row, i) => i === index ? [] : row.coupons.map((c: { couponId: number }) => Number(c.couponId)));
    const update = (patch: Record<string, any>) => onChange({ tickets: tickets.map((row, i) => i === index ? { ...row, ...patch } : row) });
    return <>
        <SettingGroup title="券包设置">
            <TextField data={data} onChange={onChange} field="buttonText" label="按钮文案" placeholder="一键领取新人券包" />
            <RadioRowField data={{ index }} onChange={patch => select(Number(patch.index))} field="index" label="券面位置"
                options={["首格", "第二格", "第三格", "第四格"].map((label, value) => ({ label, value }))} />
            <TextField data={ticket} onChange={update} field="caption" label="券面说明" placeholder={index ? "如：限定空调" : "如：4档满减券 限定商品"} />
            <p className="ad-hint">{index ? "此格可选一张券。" : "首格可选 1 至 4 张券，按顺序合并显示面额。"}已在其他格使用的券不可重复选择。</p>
        </SettingGroup>
        <CouponListEditor key={index} data={ticket} onChange={update} max={index ? 1 : 4} excluded={excluded} />
        <p className="ad-hint">领券资格以优惠券本身的设置为准。未配券时，示例券和示例金额仅在装修中显示。</p>
    </>;
}

export default function Settings({ data, onChange }: Fields) {
    const list: Record<string, any>[] = Array.isArray(data.productList) ? data.productList : [];
    const labels = { backgroundStart: "背景起始色", backgroundEnd: "背景结束色", accent: "优惠文字色", buttonStart: "按钮起始色", buttonEnd: "按钮结束色" };
    return <SettingsTabs tabs={["商品", "优惠券", "样式"]}>
        <>
            <SettingGroup title="标题栏">
                <TextField data={data} onChange={onChange} field="title" label="主标题" />
                <TextField data={data} onChange={onChange} field="moreText" label="更多文案" />
                <SettingRow label="更多商品链接" block>
                    <PicLinkField value={data.moreLink} onChange={moreLink => onChange({ moreLink })} />
                </SettingRow>
            </SettingGroup>
            <SettingGroup title="新人商品">
                <ProductInfoSelect value={list} maxSelection={4} onChange={rows => onChange({
                    productList: rows.map(({ productId, productName, picUrl, picThumb, picLarge, shortName, offer }) =>
                        ({ productId, productName, picUrl, picThumb, picLarge, shortName, offer }))
                })} />
                <p className="ad-hint">最多展示四件商品，可拖动排序。未选商品时，示例仅在装修中显示。</p>
            </SettingGroup>
            {list.map((item, i) => {
                const update = (patch: Record<string, any>) => onChange({ productList: list.map((row, j) => i === j ? { ...row, ...patch } : row) });
                return <SettingGroup key={item.productId} title={`商品 ${i + 1}`}>
                    <TextField data={item} onChange={update} field="shortName" label="商品简称" placeholder={item.productName} />
                    <TextField data={item} onChange={update} field="offer" label="优惠说明" placeholder="如：用券满减8元" />
                </SettingGroup>;
            })}
        </>
        <TicketSettings data={data} onChange={onChange} />
        <SettingGroup title="福利卡配色">
            {(Object.keys(labels) as (keyof typeof colors)[]).map(field =>
                <ColorField key={field} data={data} onChange={onChange} field={field} label={labels[field]} resetValue={colors[field]} />)}
        </SettingGroup>
    </SettingsTabs>;
}
