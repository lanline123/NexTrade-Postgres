import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, MousePointerClick, Plus, Ticket, X } from "lucide-react";
import { Popconfirm } from "@douyinfe/semi-ui";
import CouponListEditor from "../../../shared/CouponListEditor";
import { useCouponInfoMap } from "../../../shared/useCouponInfoMap";
import { benefitContent, benefitIds, createBenefits } from "../../../../../../../shared/newcomer-benefits/model";
import { Field, Panel, reorder, type Fields } from "./controls";

const positions = ["首格", "第二格", "第三格", "第四格"];

export default function TicketSettings({ data, onChange, index, select }: Fields & { index: number; select: (index: number) => void }) {
    const { couponInfoMap, fetchCouponInfo } = useCouponInfoMap();
    const [drag, setDrag] = useState<number | null>(null);
    const [over, setOver] = useState<number | null>(null);
    const [loading, setLoading] = useState(false);
    const selected = benefitIds(data);
    const ids = selected.join(",");
    useEffect(() => {
        let alive = true;
        setLoading(!!ids);
        if (ids) void fetchCouponInfo(ids.split(",").map(Number)).finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, [ids, fetchCouponInfo]);

    const tickets = createBenefits().tickets.map((empty, i) => data.tickets?.[i] ?? empty) as ReturnType<typeof createBenefits>["tickets"];
    const ticket = tickets[index];
    const max = index ? 1 : 4;
    const excluded = tickets.flatMap((row, i) => i === index ? [] : row.coupons.map(c => Number(c.couponId)));
    const update = (patch: Record<string, any>) => onChange({ tickets: tickets.map((row, i) => i === index ? { ...row, ...patch } : row) });
    const card = benefitContent(data, couponInfoMap);
    const move = (from: number, to: number) => update({ coupons: reorder(ticket.coupons, from, to) });

    return <>
        <Panel title="券包布局" icon={<Ticket />} action={<span className="nbi-count">已选 {selected.length} 张</span>}>
            <div className="nbi-tickets" role="group" aria-label="券面位置">
                {tickets.map((row, i) => {
                    const item = card.tickets.find(t => t.index === i);
                    return <button type="button" key={i} aria-label={positions[i]} aria-pressed={index === i} onClick={() => select(i)}
                        title={item ? item.amount + " " + item.caption : positions[i]}>
                        <strong>{item?.amount || (row.coupons.length ? (loading ? "…" : "不可用") : <Plus size={16} />)}</strong>
                        <span>{row.caption || (i ? positions[i] : "多档券")}</span>
                    </button>;
                })}
            </div>
            <p className="nbi-note">首格可组合 4 张券，其余每格 1 张。空位发布后隐藏。</p>
        </Panel>
        <CouponListEditor key={index} data={ticket} onChange={update} max={max} excluded={excluded}>
            {open => <Panel title={index ? positions[index] + "优惠券" : "首格多档券"} icon={<Ticket />} action={
                <button type="button" className="nbi-action" onClick={open}><Plus size={15} />{ticket.coupons.length ? "调整选券" : "选择优惠券"}</button>
            }>
                {!ticket.coupons.length && <button type="button" className="nbi-add" onClick={open}><Plus size={16} />{index ? "添加一张优惠券" : "添加 1 至 4 张优惠券"}</button>}
                {ticket.coupons.map((coupon, i) => {
                    const id = Number(coupon.couponId);
                    const info = couponInfoMap.get(id);
                    const name = info?.couponName || "优惠券 #" + id;
                    const face = !info ? (loading ? "加载中…" : "信息缺失") : !card.ids.includes(id) ? "不可领取" :
                        Number(info.couponType) === 2 ? Number(info.couponDiscount) + "折" : "¥" + Number(info.couponMoney);
                    return <div key={id} className="nbi-tools nbi-coupon" data-over={i === over && i !== drag} draggable={ticket.coupons.length > 1}
                        onDragStart={e => { setDrag(i); e.dataTransfer.setData("text/plain", String(i)); }}
                        onDragOver={e => { if (drag !== null) { e.preventDefault(); setOver(i); } }}
                        onDrop={e => { e.preventDefault(); if (drag !== null && drag !== i) move(drag, i); setDrag(null); setOver(null); }}
                        onDragEnd={() => { setDrag(null); setOver(null); }}>
                        {ticket.coupons.length > 1 && <GripVertical size={14} />}
                        <b>{face}</b><strong title={name}>{name}</strong>
                        {ticket.coupons.length > 1 && <>
                            <button type="button" aria-label={name + "上移"} title="上移" disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp /></button>
                            <button type="button" aria-label={name + "下移"} title="下移" disabled={i === ticket.coupons.length - 1} onClick={() => move(i, i + 1)}><ArrowDown /></button>
                        </>}
                        <Popconfirm title="移除这张优惠券？" content={name} onConfirm={() => update({ coupons: ticket.coupons.filter((_, j) => j !== i) })}>
                            <button type="button" className="nbi-remove" title="移除" aria-label={"移除" + name}><X /></button>
                        </Popconfirm>
                    </div>;
                })}
                <Field data={ticket} onChange={update} name="caption" label="券面说明" placeholder={index ? "如：限定空调" : "如：4档满减券 限定商品"} />
            </Panel>}
        </CouponListEditor>
        <Panel title="领取按钮" icon={<MousePointerClick />}>
            <Field data={data} onChange={onChange} name="buttonText" label="按钮文案" placeholder="一键领取新人券包" />
            <p className="nbi-note">{ids ? "新人资格和限领次数以所选优惠券的规则为准。" : "示例金额不会发布，选券后才会显示领取按钮。"}</p>
        </Panel>
    </>;
}
