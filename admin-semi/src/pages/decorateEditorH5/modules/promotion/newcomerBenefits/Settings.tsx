import { useState } from "react";
import { Popconfirm } from "@douyinfe/semi-ui";
import { ArrowLeft, ArrowRight, Check, ChevronRight, Link2, Package, Palette, Plus, RotateCcw, SlidersHorizontal, Trash2, Type, X } from "lucide-react";
import ProductPickerModal from "../../../../../components/ProductPickerModal";
import LinkPicker, { linkDisplayText } from "../../../../../components/LinkPicker";
import ColorField from "../../../../../components/ColorField";
import { productImage } from "../../../shared/format";
import { SettingsTabs } from "../../../shared/SettingsTabs";
import { colors, type BenefitProduct } from "../../../../../../../shared/newcomer-benefits/model";
import { Field, Panel, reorder, type Fields } from "./controls";
import TicketSettings from "./TicketSettings";
import "./Settings.css";

function Heading(props: Fields) {
    const { data, onChange } = props;
    const [open, setOpen] = useState(false);
    const link = data.moreLink;
    const text = linkDisplayText(link) || link?.title || link?.appLink;
    return <Panel title="标题与跳转" icon={<Type />}>
        <Field {...props} name="title" label="主标题" placeholder="新人专享福利" />
        <Field {...props} name="moreText" label="更多文案" placeholder="留空隐藏入口" />
        <div className="nbi-field">
            <span>跳转链接</span>
            <div className="nbi-link">
                <button type="button" onClick={() => setOpen(true)} title={text || "选择跳转链接"}>
                    <Link2 size={15} /><span>{text || "选择跳转链接"}</span>{!text && <ChevronRight size={15} />}
                </button>
                {text && <button type="button" aria-label="清除链接" onClick={() => onChange({ moreLink: { link: "", title: "" } })}><X size={14} /></button>}
            </div>
        </div>
        {!!data.moreText?.trim() && !text && <p className="nbi-note">设置跳转链接后，商城才会显示更多入口。</p>}
        {open && <LinkPicker visible value={link} onCancel={() => setOpen(false)} onOk={value => {
            onChange({ moreLink: { ...value, title: value.name || value.label || "" } });
            setOpen(false);
        }} />}
    </Panel>;
}

function Products({ data, onChange, active, select }: Fields & { active?: number; select: (id?: number) => void }) {
    const [open, setOpen] = useState(false);
    const [drag, setDrag] = useState<number | null>(null);
    const [over, setOver] = useState<number | null>(null);
    const list: BenefitProduct[] = Array.isArray(data.productList) ? data.productList : [];
    const index = Math.max(0, list.findIndex(item => item.productId === active));
    const current = list[index];
    const save = (productList: BenefitProduct[]) => onChange({ productList });
    const move = (from: number, to: number) => {
        if (from === to || !list[from] || !list[to]) return;
        select(list[from].productId);
        save(reorder(list, from, to));
    };
    const update = (patch: Record<string, any>) => save(list.map((row, i) => i === index ? { ...row, ...patch } : row));
    const remove = () => {
        const next = list.filter((_, i) => i !== index);
        select(next[Math.min(index, next.length - 1)]?.productId);
        save(next);
    };
    return <Panel title="福利商品" icon={<Package />} action={<button type="button" className="nbi-action" onClick={() => setOpen(true)}>
        {list.length ? <SlidersHorizontal size={14} /> : <Plus size={15} />}{list.length ? `管理商品 · ${list.length}/4` : "选择商品"}
    </button>}>
        <div className="nbi-slots" role="group" aria-label="福利商品位置">
            {Array.from({ length: 4 }, (_, i) => {
                const row = list[i];
                const name = row?.shortName || row?.productName;
                return row ? <button type="button" key={row.productId} className="nbi-slot" draggable
                    title={name} aria-label={`编辑第${i + 1}件商品 ${name}`} aria-pressed={index === i}
                    data-over={over === i} onClick={() => select(row.productId)}
                    onDragStart={e => { setDrag(i); e.dataTransfer.setData("text/plain", String(i)); }}
                    onDragOver={e => { if (drag !== null) { e.preventDefault(); setOver(i); } }}
                    onDrop={e => { e.preventDefault(); if (drag !== null) move(drag, i); setOver(null); setDrag(null); }}
                    onDragEnd={() => { setDrag(null); setOver(null); }}>
                    {productImage(row) ? <img draggable={false} src={productImage(row)} alt="" /> : <Package size={22} />}
                    <small>{i + 1}</small>
                </button> : <button key={"empty" + i} type="button" className="nbi-slot nbi-empty" aria-label="添加福利商品" onClick={() => setOpen(true)}><Plus size={20} /></button>;
            })}
        </div>
        {current ? <>
            <div className="nbi-tools">
                <strong title={current.productName}>{current.productName}</strong>
                <button type="button" disabled={!index} aria-label="商品左移" title="左移" onClick={() => move(index, index - 1)}><ArrowLeft /></button>
                <button type="button" disabled={index === list.length - 1} aria-label="商品右移" title="右移" onClick={() => move(index, index + 1)}><ArrowRight /></button>
                <Popconfirm title="移除这件商品？" content={current.productName} onConfirm={remove}>
                    <button type="button" className="nbi-remove" aria-label="移除商品" title="移除商品"><Trash2 /></button>
                </Popconfirm>
            </div>
            <div className="nbi-edit" key={current.productId}>
                <Field data={current} onChange={update} name="shortName" label="商品简称" placeholder={current.productName} />
                <Field data={current} onChange={update} name="offer" label="优惠说明" placeholder="如：用券满减8元" />
            </div>
        </> : <p className="nbi-note">最多选择 4 件商品。画布中的示例不会发布。</p>}
        {open && <ProductPickerModal visible selectedIds={list.map(item => item.productId)} max={4} onCancel={() => setOpen(false)}
            onOk={(ids, rows) => {
                const next = ids.flatMap(id => {
                    const existing = list.find(item => item.productId === id);
                    if (existing) return [existing];
                    const row = rows.find(item => item.productId === id);
                    return row ? [{ productId: id, productName: row.productName || `商品 #${id}`, picUrl: row.picUrl, picThumb: row.picThumb }] : [];
                });
                const added = next.find(item => !list.some(old => old.productId === item.productId));
                select(added?.productId ?? next.find(item => item.productId === current?.productId)?.productId ?? next[0]?.productId);
                save(next);
                setOpen(false);
            }} />}
    </Panel>;
}

const schemes: [string, typeof colors][] = [
    ["蜜桃红", colors],
    ["暖杏橙", { backgroundStart: "#fff1d8", backgroundEnd: "#ffe5c3", accent: "#b94e0f", buttonStart: "#ff963f", buttonEnd: "#e45819" }],
    ["晴空蓝", { backgroundStart: "#e5f5ff", backgroundEnd: "#dce6ff", accent: "#265aba", buttonStart: "#4599fc", buttonEnd: "#3454df" }],
    ["薄荷绿", { backgroundStart: "#e2f8f0", backgroundEnd: "#d2f1eb", accent: "#097b68", buttonStart: "#27b794", buttonEnd: "#088477" }]
];
const labels = { backgroundStart: "背景起始色", backgroundEnd: "背景结束色", accent: "优惠文字色", buttonStart: "按钮起始色", buttonEnd: "按钮结束色" };
const keys = Object.keys(colors) as (keyof typeof colors)[];

function Appearance({ data, onChange }: Fields) {
    const matches = (theme: typeof colors) => keys.every(key => (data[key] || colors[key]).toLowerCase() === theme[key]);
    return <>
        <Panel title="主题方案" icon={<SlidersHorizontal />} action={<button type="button" className="nbi-action" disabled={matches(colors)} onClick={() => onChange({ ...colors })}><RotateCcw size={14} />恢复默认</button>}>
            <div className="nbi-schemes">
                {schemes.map(([name, theme]) => <button type="button" key={name} aria-pressed={matches(theme)} onClick={() => onChange({ ...theme })}>
                    <span style={{ background: `linear-gradient(155deg,${theme.backgroundStart},${theme.backgroundEnd})` }}>
                        <i style={{ background: theme.accent }} /><b /><b /><b /><b />
                        <em style={{ background: `linear-gradient(105deg,${theme.buttonStart},${theme.buttonEnd})` }} />
                        {matches(theme) && <Check size={13} />}
                    </span>{name}
                </button>)}
            </div>
        </Panel>
        <Panel title="自定义配色" icon={<Palette />}>
            {keys.map(key => <div className="nbi-color" key={key}>
                <span>{labels[key]}</span>
                <ColorField value={data[key] || colors[key]} label={labels[key]} resetValue={colors[key]} onChange={color => onChange({ [key]: color })} />
            </div>)}
        </Panel>
    </>;
}

export default function Settings(props: Fields) {
    const [product, selectProduct] = useState<number>();
    const [ticket, selectTicket] = useState(0);
    return <div className="nbi">
        <SettingsTabs tabs={["商品", "优惠券", "样式"]}>
            <><Products {...props} active={product} select={selectProduct} /><Heading {...props} /></>
            <TicketSettings {...props} index={ticket} select={selectTicket} />
            <Appearance {...props} />
        </SettingsTabs>
    </div>;
}
