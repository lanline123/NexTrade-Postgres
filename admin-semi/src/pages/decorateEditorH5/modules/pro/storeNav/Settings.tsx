import { useState } from "react";
import { Button, Input, Switch } from "@douyinfe/semi-ui";
import { IconChevronDown, IconChevronUp, IconPlus } from "@douyinfe/semi-icons";
import DeleteIcon from "../../../../../components/DeleteIcon";
import { useI18n } from "../../../../../i18n";
import { ChoiceGroup } from "../../../shared/ChoiceGroup";
import { ColorField, Pixels, Section } from "../../../shared/InspectorFields";
import { RadioRowField, SettingRow } from "../../../shared/settingWidgets";
import { SettingsTabs } from "../../../shared/SettingsTabs";
import { imageFormat } from "../../../shared/format";
import SelectStorePop, { STORE_NAV_MAX_STORE, type StoreNavShopItem } from "./SelectStorePop";
import { storeNavDefaults } from "./index";
import "./Settings.css";

type Data = Record<string, any>;
interface Props {
    data: Data;
    onChange: (patch: Data) => void;
}

function LayoutSample({ products }: { products: boolean }) {
    return (
        <svg aria-hidden="true" viewBox="0 0 104 48" fill="currentColor">
            {[3, ...(!products ? [27] : [])].map(y => (
                <g key={y} transform={`translate(2 ${y})`}>
                    <rect width="18" height="18" rx="4" opacity=".45" />
                    <rect x="24" y="2" width="42" height="5" rx="2.5" />
                    <rect x="24" y="11" width="29" height="4" rx="2" opacity=".4" />
                    {products ? <rect x="78" y="4" width="22" height="10" rx="5" /> :
                        <path d="M94 5l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2" />}
                </g>
            ))}
            {products && [2, 28, 54, 80].map(x => <rect key={x} x={x} y="26" width="22" height="19" rx="3" opacity=".4" />)}
        </svg>
    );
}

function StorePicker({ list, update }: { list: StoreNavShopItem[]; update: (list: StoreNavShopItem[]) => void }) {
    const { t } = useI18n();
    const [open, setOpen] = useState(false);
    const move = (index: number, delta: number) => {
        const next = [...list];
        const target = index + delta;
        [next[index], next[target]] = [next[target], next[index]];
        update(next);
    };
    return (
        <>
            <div className="stn-picker">
                <Button theme="light" aria-label={t("选择门店")} icon={<IconPlus />} onClick={() => setOpen(true)}>{t("选择门店")}</Button>
                <span className="ad-count">{list.length} / {STORE_NAV_MAX_STORE}</span>
            </div>
            {list.map((store, index) => {
                const name = store.shopTitle || t("门店") + store.shopId;
                return (
                    <div className="stn-selection" key={store.shopId}>
                        <span className="stn-avatar">{store.shopLogo ? <img src={imageFormat(store.shopLogo)} alt="" /> : Array.from(name)[0]}</span>
                        <span className="stn-name" title={name}>{name}</span>
                        <Button theme="borderless" type="tertiary" size="small" icon={<IconChevronUp />}
                            aria-label={t("上移") + name} disabled={!index} onClick={() => move(index, -1)} />
                        <Button theme="borderless" type="tertiary" size="small" icon={<IconChevronDown />}
                            aria-label={t("下移") + name} disabled={index === list.length - 1} onClick={() => move(index, 1)} />
                        <Button theme="borderless" type="danger" size="small" icon={<DeleteIcon />}
                            aria-label={t("删除") + name} onClick={() => update(list.filter((_, i) => i !== index))} />
                    </div>
                );
            })}
            {open && <SelectStorePop visible selectedList={list} onCancel={() => setOpen(false)}
                onConfirm={next => { update(next); setOpen(false); }} />}
        </>
    );
}

export default function StoreNavSettings({ data, onChange }: Props) {
    const { t } = useI18n();
    const values: Data = { ...storeNavDefaults, ...data };
    const fields = { data: values, onChange };
    const nested = (field: "subTitle" | "storeTitleStyle" | "contentStyle" | "moduleStyle"): Props => ({
        data: { ...storeNavDefaults[field], ...data[field] },
        onChange: patch => onChange({ [field]: { ...data[field], ...patch } })
    });
    const content = nested("contentStyle");
    const outer = nested("moduleStyle");
    const products = Number(values.storeStyle) === 2;
    const toggle = (field: string, label: string, props = fields) => (
        <Switch size="small" aria-label={t(label)} checked={Number(props.data[field]) === 1}
            onChange={checked => props.onChange({ [field]: Number(checked) })} />
    );
    const option = (field: string, label: string) => (
        <label><span>{t(label)}</span>{toggle(field, label)}</label>
    );
    const titleSection = (field: "subTitle" | "storeTitleStyle", label: string) => {
        const props = nested(field);
        return (
            <Section title={label} action={toggle("showTitle", label, props)}>
                {Number(props.data.showTitle) === 1 && <>
                    {field === "subTitle" && <SettingRow label="标题文字">
                        <Input value={props.data.titleText ?? ""} maxLength={24} placeholder={t("附近门店")}
                            onChange={titleText => props.onChange({ titleText })} />
                    </SettingRow>}
                    <ColorField {...props} field="titleColor" label="文字颜色" resetValue={storeNavDefaults[field].titleColor} />
                    <Pixels {...props} field="titleFontSize" label="文字大小" min={10} max={24} />
                    <RadioRowField {...props} field="titleFontBold" label="文字粗细"
                        options={[{ value: 400, label: "常规体" }, { value: 700, label: "加粗体" }]} />
                    {field === "subTitle" && <>
                        <Pixels {...fields} field="titlePaddingY" label="上下间距" />
                        <Pixels {...fields} field="titlePaddingX" label="左右间距" />
                    </>}
                </>}
            </Section>
        );
    };

    return (
        <div className="h5-editor-settings-body stn-settings">
            <SettingsTabs tabs={["内容", "标题", "样式"]}>
                <>
                    <Section title="门店布局">
                        <ChoiceGroup label="门店布局" tiles value={values.storeStyle}
                            options={[{ value: 1, label: "门店列表" }, { value: 2, label: "商品卡片" }]}
                            render={item => <LayoutSample products={item.value === 2} />}
                            onChange={storeStyle => onChange({ storeStyle })} />
                    </Section>
                    <Section title="门店来源">
                        <RadioRowField {...fields} field="storeSource" label="展示门店"
                            options={[{ value: 1, label: "自动获取" }, { value: 2, label: "指定门店" }]} />
                        {Number(values.storeSource) === 2 ?
                            <StorePicker list={Array.isArray(values.storeList) ? values.storeList : []} update={storeList => onChange({ storeList })} /> :
                            <>
                                <Pixels {...fields} field="storeNum" label="门店数量" min={1} max={STORE_NAV_MAX_STORE} suffix={t("家")} />
                                <p className="ad-hint">{t("获取定位后，优先展示附近门店。")}</p>
                            </>}
                    </Section>
                    <Section title="门店信息">
                        <div className="stn-options">
                            {option("showRating", "门店评分")}
                            {option("showDistance", "距离")}
                            {products && <>
                                {option("showFollow", "关注按钮")}
                                {option("showMinOrder", "起送价")}
                                {option("showDeliveryFee", "配送费")}
                            </>}
                        </div>
                    </Section>
                    {products && <Section title="商品信息">
                        <div className="stn-options">
                            {option("showProductName", "商品名称")}
                            {option("showProductPrice", "商品价格")}
                        </div>
                        {Number(values.showProductName) === 1 && <RadioRowField {...fields} field="productNameRow" label="名称行数"
                            options={[{ value: 1, label: "一行" }, { value: 2, label: "两行" }]} />}
                        <Pixels {...fields} field="productGap" label="商品间距" />
                    </Section>}
                </>
                <>
                    {!products && titleSection("subTitle", "模块标题")}
                    {titleSection("storeTitleStyle", "门店名称")}
                </>
                <>
                    <Section title="门店卡片">
                        <ColorField {...fields} field="storeBackgroundColor" label="卡片背景" resetValue="#ffffff" />
                        <Pixels {...fields} field="storeRadius" label="卡片圆角" />
                        <Pixels {...fields} field="storeGap" label="门店间距" />
                        <Pixels {...fields} field="storePaddingY" label="上下内边距" />
                        <Pixels {...fields} field="storePaddingX" label="左右内边距" />
                    </Section>
                    <Section title="内容区">
                        <ColorField {...content} field="backgroundColor" label="背景颜色" resetValue={storeNavDefaults.contentStyle.backgroundColor} />
                        <Pixels {...content} field="boxRadius" label="内容区圆角" max={40} />
                        <Pixels {...content} field="paddingTopBottom" label="上下内边距" max={40} />
                        <Pixels {...content} field="paddingLeftRight" label="左右内边距" max={20} />
                        <SettingRow label="内容区投影">{toggle("boxShadow", "内容区投影", content)}</SettingRow>
                    </Section>
                    <Section title="模块外观">
                        <ColorField {...outer} field="backgroundColor" label="背景颜色" />
                        <Pixels {...outer} field="boxPaddingTopBottom" label="上下间距" max={40} />
                        <Pixels {...outer} field="boxPadding" label="左右间距" />
                    </Section>
                </>
            </SettingsTabs>
        </div>
    );
}
